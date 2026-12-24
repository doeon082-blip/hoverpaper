"""로컬 모드 저장소. SQLite 파일 하나에 모든 테이블을 둔다."""

import json
import sqlite3
import threading
from pathlib import Path
from typing import Any

from app.repo.base import Repository, check_name

MIGRATIONS_DIR = Path(__file__).resolve().parents[2] / "migrations" / "sqlite"
# 파이썬 값(list, dict)을 JSON 글자로 저장하는 열.
JSON_COLUMNS = {
    "authors",
    "sections",
    "section_headings",
    "reference_items",
    "terms",
    "phrases",
    "geometry",
}


def _name(identifier: str) -> str:
    return f'"{check_name(identifier)}"'


def migrate(connection: sqlite3.Connection) -> None:
    """아직 적용하지 않은 마이그레이션만 순서대로 실행한다(두 번 돌려도 같은 결과)."""
    connection.execute("create table if not exists schema_migrations (name text primary key)")
    applied = {row[0] for row in connection.execute("select name from schema_migrations")}
    for path in sorted(MIGRATIONS_DIR.glob("*.sql")):
        if path.name in applied:
            continue
        connection.executescript(path.read_text(encoding="utf-8"))
        connection.execute("insert into schema_migrations (name) values (?)", (path.name,))
    connection.commit()


class SqliteRepository(Repository):
    """스레드 하나씩 쓰도록 잠금을 건 SQLite 구현(FastAPI 스레드 풀에서 함께 쓴다)."""

    def __init__(self, path: Path | str) -> None:
        if path != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._db = sqlite3.connect(path, check_same_thread=False, isolation_level=None, timeout=10)
        self._db.row_factory = sqlite3.Row
        with self._lock:
            self._db.execute("pragma foreign_keys = on")
            self._db.execute("pragma journal_mode = wal")
            migrate(self._db)

    def close(self) -> None:
        self._db.close()

    def backup_to(self, target: Path) -> None:
        """쓰는 도중에도 일관된 복사본을 만든다(SQLite 백업 API). 끝난 뒤에 이름을 바꾼다."""
        partial = target.with_suffix(".partial")
        with self._lock:
            destination = sqlite3.connect(partial)
            try:
                self._db.backup(destination)
            finally:
                destination.close()
        partial.replace(target)

    @property
    def connection(self) -> sqlite3.Connection:
        """백업(M4)처럼 SQLite 기능이 직접 필요할 때만 쓴다."""
        return self._db

    @staticmethod
    def _encode(column: str, value: Any) -> Any:
        if column in JSON_COLUMNS and value is not None:
            return json.dumps(value, ensure_ascii=False)
        return int(value) if isinstance(value, bool) else value

    @staticmethod
    def _decode(row: sqlite3.Row) -> dict[str, Any]:
        out = dict(row)
        for column in JSON_COLUMNS & out.keys():
            if out[column] is not None:
                out[column] = json.loads(out[column])
        return out

    def _where(self, where: dict[str, Any]) -> tuple[str, list[Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        for column, value in where.items():
            if value is None:
                clauses.append(f"{_name(column)} is null")
            elif isinstance(value, list):
                marks = ", ".join("?" for _ in value)
                clauses.append(f"{_name(column)} in ({marks})" if value else "0")
                params.extend(self._encode(column, item) for item in value)
            else:
                clauses.append(f"{_name(column)} = ?")
                params.append(self._encode(column, value))
        return (" where " + " and ".join(clauses) if clauses else ""), params

    def select(
        self,
        table: str,
        where: dict[str, Any],
        *,
        order: str | None = None,
        limit: int | None = None,
        after: tuple[str, Any] | None = None,
    ) -> list[dict[str, Any]]:
        clause, params = self._where(where)
        if after is not None:
            clause += (" and " if clause else " where ") + f"{_name(after[0])} > ?"
            params.append(after[1])
        sql = f"select * from {_name(table)}{clause}"
        sql += f" order by {_name(order)}, rowid" if order else " order by rowid"
        if limit is not None:
            sql += " limit ?"
            params.append(limit)
        with self._lock:
            return [self._decode(row) for row in self._db.execute(sql, params)]

    def _insert_sql(self, table: str, row: dict[str, Any]) -> tuple[str, list[Any]]:
        columns = ", ".join(_name(c) for c in row)
        marks = ", ".join("?" for _ in row)
        values = [self._encode(c, v) for c, v in row.items()]
        return f"insert into {_name(table)} ({columns}) values ({marks})", values

    def insert(self, table: str, row: dict[str, Any]) -> None:
        sql, values = self._insert_sql(table, row)
        with self._lock:
            self._db.execute(sql, values)

    def upsert(self, table: str, row: dict[str, Any], conflict: tuple[str, ...]) -> None:
        sql, values = self._insert_sql(table, row)
        updates = [c for c in row if c not in conflict]
        target = ", ".join(_name(c) for c in conflict)
        if updates:
            assignments = ", ".join(f"{_name(c)} = excluded.{_name(c)}" for c in updates)
            sql += f" on conflict ({target}) do update set {assignments}"
        else:
            sql += f" on conflict ({target}) do nothing"
        with self._lock:
            self._db.execute(sql, values)

    def update(self, table: str, where: dict[str, Any], values: dict[str, Any]) -> None:
        clause, params = self._where(where)
        assignments = ", ".join(f"{_name(c)} = ?" for c in values)
        encoded = [self._encode(c, v) for c, v in values.items()]
        with self._lock:
            self._db.execute(f"update {_name(table)} set {assignments}{clause}", encoded + params)

    def delete(self, table: str, where: dict[str, Any]) -> None:
        clause, params = self._where(where)
        with self._lock:
            self._db.execute(f"delete from {_name(table)}{clause}", params)

    def search(self, user_id: str, query: str, limit: int) -> list[dict[str, Any]]:
        columns = "kind, ref_id, paper_id, text"
        if len(query) >= 3:
            # FTS5 trigram: 따옴표로 감싸 질의 문법(AND, * 등)으로 해석되지 않게 한다.
            sql = (
                f"select {columns} from search_index "
                "where search_index match ? and user_id = ? limit ?"
            )
            params: tuple[Any, ...] = ('"' + query.replace('"', '""') + '"', user_id, limit)
        else:
            # trigram은 3글자 미만을 못 찾으므로 like로 대신한다.
            escaped = query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            sql = (
                f"select {columns} from search_index "
                "where text like ? escape '\\' and user_id = ? limit ?"
            )
            params = (f"%{escaped}%", user_id, limit)
        with self._lock:
            return [dict(row) for row in self._db.execute(sql, params)]
