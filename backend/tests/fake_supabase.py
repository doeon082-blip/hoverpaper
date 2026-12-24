"""테스트용 가짜 Supabase 클라이언트(네트워크 없음).

마이그레이션 SQL을 읽어 표·열·타입·기본 키·not null·check·외래 키를 지키고, PostgREST처럼 한 번에
1000행까지만 주며, 질의 객체는 실제처럼 부를 때마다 자신이 바뀐다. 실제 DB에서 날 오류를
테스트에서 잡기 위해서다.
"""

import copy
import json
import re
import uuid
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from pathlib import Path
from types import SimpleNamespace
from typing import Any

MAX_ROWS = 1000
_NOW, _UUID, _NONE = object(), object(), object()


class FakeApiError(Exception):
    pass


@dataclass
class Column:
    type: str
    not_null: bool = False
    default: Any = _NONE
    identity: bool = False
    allowed: set[str] | None = None
    references: tuple[str, str] | None = None


@dataclass
class Table:
    columns: dict[str, Column] = field(default_factory=dict)
    primary: tuple[str, ...] = ()
    uniques: list[tuple[str, ...]] = field(default_factory=list)


def _split(body: str) -> list[str]:
    parts, depth, part = [], 0, ""
    for char in body:
        depth += {"(": 1, ")": -1}.get(char, 0)
        if char == "," and depth == 0:
            parts.append(part.strip())
            part = ""
        else:
            part += char
    return [*parts, part.strip()]


def _default(text: str, kind: str) -> Any:
    if text == "now()":
        return _NOW
    if text == "gen_random_uuid()":
        return _UUID
    if text.startswith("'"):
        value = text.strip("'")
        return json.loads(value) if kind == "jsonb" else value
    return int(text)


def _column(item: str) -> Column:
    words = item.split()
    kind, rest = words[1].lower(), " ".join(words[2:])
    column = Column(type=kind)
    lowered = rest.lower()
    column.identity = "generated always as identity" in lowered
    column.not_null = "not null" in lowered or "primary key" in lowered
    if found := re.search(r"default\s+('[^']*'|\w+\(\)|\d+)", rest, re.IGNORECASE):
        column.default = _default(found.group(1), kind)
    if found := re.search(r"check\s*\(\s*\w+\s+in\s*\(([^)]*)\)", rest, re.IGNORECASE):
        column.allowed = {v.strip().strip("'") for v in found.group(1).split(",")}
    if found := re.search(r"references\s+(\w+)\s*\(\s*(\w+)\s*\)", rest, re.IGNORECASE):
        column.references = (found.group(1), found.group(2))
    return column


def parse_schema(folder: Path) -> tuple[dict[str, Table], list[tuple[str, tuple[str, ...]]]]:
    """표 정의와, NULL도 같은 값으로 치는 unique 인덱스(coalesce)."""
    sql = "\n".join(p.read_text(encoding="utf-8") for p in sorted(folder.glob("*.sql")))
    sql = re.sub(r"--[^\n]*", "", sql)
    tables: dict[str, Table] = {}
    for match in re.finditer(r"create table (?:if not exists )?(\w+)\s*\(", sql, re.IGNORECASE):
        depth, end = 1, match.end()
        while depth:
            depth += {"(": 1, ")": -1}.get(sql[end], 0)
            end += 1
        table = Table()
        for item in _split(sql[match.end() : end - 1]):
            if found := re.match(r"(primary key|unique)\s*\(([^)]*)\)", item, re.IGNORECASE):
                key = tuple(c.strip() for c in found.group(2).split(","))
                if found.group(1).lower() == "unique":
                    table.uniques.append(key)
                else:
                    table.primary = key
                    for name in key:
                        table.columns[name].not_null = True
                continue
            name = item.split()[0]
            table.columns[name] = _column(item)
            if re.search(r"primary key", item, re.IGNORECASE):
                table.primary = (name,)
            elif re.search(r"\bunique\b", item, re.IGNORECASE):
                table.uniques.append((name,))
        tables[match.group(1)] = table
    indexes = [
        (name, tuple(w for w in re.findall(r"[a-z_]+", expr) if w in tables[name].columns))
        for name, expr in re.findall(
            r"create unique index (?:if not exists )?\w+ on (\w+)\s*\((.*?)\);", sql, re.DOTALL
        )
    ]
    return tables, indexes


def _has_nul(value: Any) -> bool:
    if isinstance(value, str):
        return "\x00" in value
    if isinstance(value, dict):
        return any(_has_nul(k) or _has_nul(v) for k, v in value.items())
    return isinstance(value, list) and any(_has_nul(v) for v in value)


def _cast(kind: str, value: Any) -> Any:
    """Postgres가 그 타입으로 받아 돌려주는 모양. 못 받는 값은 ValueError."""
    if kind == "text":
        return value if isinstance(value, str) else json.dumps(value)
    if kind in ("int", "bigint"):
        bits = 31 if kind == "int" else 63
        if type(value) is not int or not -(2**bits) <= value < 2**bits:
            raise ValueError(value)
    elif kind == "real":
        if type(value) not in (int, float):
            raise ValueError(value)
    elif kind == "boolean":
        if value not in (True, False):
            raise ValueError(value)
        return bool(value)
    elif kind == "timestamptz":
        at = datetime.fromisoformat(value)
        return (at if at.tzinfo else at.replace(tzinfo=UTC)).astimezone(UTC).isoformat()
    elif kind == "date":
        return date.fromisoformat(value).isoformat()
    elif kind == "uuid":
        uuid.UUID(value)
    return value


def _like(pattern: str) -> re.Pattern[str]:
    """PostgREST의 ilike: *는 %와 같고, 역슬래시로 %와 _를 글자 그대로 만든다."""
    pattern, out, i = pattern.replace("*", "%"), "", 0
    while i < len(pattern):
        char = pattern[i]
        if char == "\\" and i + 1 < len(pattern):
            out += re.escape(pattern[i + 1])
            i += 2
            continue
        out += {"%": ".*", "_": "."}.get(char, re.escape(char))
        i += 1
    return re.compile(out, re.IGNORECASE | re.DOTALL)


class FakeSupabase:
    def __init__(
        self, migrations: Path, *, max_rows: int = MAX_ROWS, strict_users: bool = False
    ) -> None:
        # 로컬 모드 테스트의 사용자 ID는 'local-user'라, 사용자 열의 uuid 검사는 고를 수 있게 한다.
        self.strict_users = strict_users
        self.schema, self.indexes = parse_schema(migrations)
        self.rows: dict[str, list[dict[str, Any]]] = {name: [] for name in self.schema}
        self.sequence = 0
        self.max_rows = max_rows
        self.requests = 0

    def table(self, name: str) -> _Query:
        if name not in self.schema:
            raise FakeApiError(f"relation {name} does not exist")
        return _Query(self, name)

    def dump(self) -> str:
        return json.dumps(self.rows, ensure_ascii=False)

    # ---- 제약 ----
    def _value(self, table: str, name: str, value: Any) -> Any:
        column = self.schema[table].columns.get(name)
        if column is None:
            raise FakeApiError(f"column {table}.{name} does not exist")
        value = json.loads(json.dumps(value))  # HTTP로 오가며 JSON이 된다.
        if value is None:
            return None
        if _has_nul(value):
            raise FakeApiError(f"unsupported Unicode escape sequence (NUL): {table}.{name}")
        kind = column.type
        if kind == "uuid" and name in ("user_id", "owner_id") and not self.strict_users:
            kind = "text"
        try:
            value = _cast(kind, value)
        except (ValueError, TypeError) as error:
            raise FakeApiError(f"invalid input for {kind}: {table}.{name}={value!r}") from error
        if column.allowed and value not in column.allowed:
            raise FakeApiError(f"check constraint: {table}.{name}={value!r}")
        return value

    def _check(self, table: str, row: dict[str, Any]) -> None:
        for name, column in self.schema[table].columns.items():
            if column.not_null and row.get(name) is None and not column.identity:
                raise FakeApiError(f"null value in column {table}.{name}")
            if column.references and row.get(name) is not None:
                target, key = column.references
                if not any(r[key] == row[name] for r in self.rows[target]):
                    raise FakeApiError(f"foreign key: {table}.{name}={row[name]!r}")

    def _conflicts(self, table: str, row: dict[str, Any]) -> list[dict[str, Any]]:
        keys = [(self.schema[table].primary, False)]
        keys += [(u, False) for u in self.schema[table].uniques]
        keys += [(columns, True) for name, columns in self.indexes if name == table]
        found = []
        for other in self.rows[table]:
            for columns, nulls_equal in keys:
                if columns and all(
                    other.get(c) == row.get(c) and (nulls_equal or row.get(c) is not None)
                    for c in columns
                ):
                    found.append(other)
                    break
        return found

    def _new_row(self, table: str, values: dict[str, Any]) -> dict[str, Any]:
        row: dict[str, Any] = {}
        for name, column in self.schema[table].columns.items():
            if name in values:
                if column.identity:
                    raise FakeApiError(f"cannot insert into identity column {table}.{name}")
                row[name] = self._value(table, name, values[name])
            elif column.default is _NOW:
                row[name] = datetime.now(UTC).isoformat()
            elif column.default is _UUID:
                row[name] = str(uuid.uuid4())
            elif column.default is not _NONE:
                row[name] = copy.deepcopy(column.default)
            else:
                row[name] = None
        for name in values:
            if name not in self.schema[table].columns:
                raise FakeApiError(f"column {table}.{name} does not exist")
        return row

    def _store(self, table: str, row: dict[str, Any]) -> None:
        for name, column in self.schema[table].columns.items():
            if column.identity:
                self.sequence += 1
                row[name] = self.sequence
        self.rows[table].append(row)


class _Query:
    def __init__(self, db: FakeSupabase, table: str) -> None:
        self.db, self.name = db, table
        self.action = ""
        self.payload: dict[str, Any] = {}
        self.columns = "*"
        self.with_count = False
        self.filters: list[tuple[str, str, Any]] = []
        self.orders: list[tuple[str, bool]] = []
        self.window: tuple[int, int] | None = None
        self.on_conflict = ""
        self.ignore = False

    def select(self, columns: str = "*", *, count: Any = None) -> _Query:
        self.action, self.columns, self.with_count = "select", columns, count is not None
        return self

    def insert(self, row: dict[str, Any], *, returning: Any = None) -> _Query:
        self.action, self.payload = "insert", row
        return self

    def upsert(
        self,
        row: dict[str, Any],
        *,
        on_conflict: str = "",
        ignore_duplicates: bool = False,
        returning: Any = None,
    ) -> _Query:
        self.action, self.payload = "upsert", row
        self.on_conflict, self.ignore = on_conflict, ignore_duplicates
        return self

    def update(self, values: dict[str, Any], *, returning: Any = None) -> _Query:
        self.action, self.payload = "update", values
        return self

    def delete(self, *, returning: Any = None) -> _Query:
        self.action = "delete"
        return self

    def _filter(self, operator: str, column: str, value: Any) -> _Query:
        if column not in self.db.schema[self.name].columns:
            raise FakeApiError(f"column {self.name}.{column} does not exist")
        self.filters.append((operator, column, value))
        return self

    def eq(self, column: str, value: Any) -> _Query:
        if value is None:
            raise FakeApiError("NULL은 is_로 찾아야 해요(eq.None).")
        return self._filter("eq", column, self.db._value(self.name, column, value))

    def is_(self, column: str, value: Any) -> _Query:
        assert value is None, "is_는 NULL 찾기에만 써요."
        return self._filter("is", column, None)

    def in_(self, column: str, values: list[Any]) -> _Query:
        return self._filter("in", column, [self.db._value(self.name, column, v) for v in values])

    def gt(self, column: str, value: Any) -> _Query:
        return self._filter("gt", column, self.db._value(self.name, column, value))

    def ilike(self, column: str, pattern: str) -> _Query:
        return self._filter("ilike", column, _like(pattern))

    def order(self, column: str, *, desc: bool = False) -> _Query:
        if column not in self.db.schema[self.name].columns:
            raise FakeApiError(f"column {self.name}.{column} does not exist")
        self.orders.append((column, desc))
        return self

    def range(self, start: int, end: int) -> _Query:
        if self.window is not None:
            raise FakeApiError("한 질의에 range를 두 번 불렀어요. 쪽마다 새 질의를 만드세요.")
        self.window = (start, end - start + 1)
        return self

    def limit(self, size: int) -> _Query:
        return self.range(0, size - 1)

    def _matches(self, row: dict[str, Any]) -> bool:
        for operator, column, value in self.filters:
            current = row.get(column)
            if operator == "eq" and current != value:
                return False
            if operator == "is" and current is not None:
                return False
            if operator == "in" and current not in value:
                return False
            if operator == "gt" and (current is None or not current > value):
                return False
            if operator == "ilike" and (current is None or not value.fullmatch(current)):
                return False
        return True

    def execute(self) -> SimpleNamespace:
        self.db.requests += 1
        rows = self.db.rows[self.name]
        if self.action == "select":
            found = [r for r in rows if self._matches(r)]
            for column, desc in reversed(self.orders):
                found.sort(key=lambda r: (r[column] is None, r[column]), reverse=desc)
            start, size = self.window or (0, self.db.max_rows)
            page = found[start : start + min(size, self.db.max_rows)]
            names = None if self.columns == "*" else self.columns.split(",")
            data = [copy.deepcopy(r if names is None else {n: r[n] for n in names}) for r in page]
            return SimpleNamespace(data=data, count=len(found) if self.with_count else None)
        if self.action == "insert":
            row = self.db._new_row(self.name, self.payload)
            self.db._check(self.name, row)
            if self.db._conflicts(self.name, row):
                raise FakeApiError(f"duplicate key in {self.name}")
            self.db._store(self.name, row)
        elif self.action == "upsert":
            self._upsert()
        elif self.action in ("update", "delete"):
            if not self.filters:
                raise FakeApiError(f"{self.action} requires a WHERE clause")
            if self.action == "delete":
                self.db.rows[self.name] = [r for r in rows if not self._matches(r)]
            else:
                for row in [r for r in rows if self._matches(r)]:
                    changed = {**row}
                    for name, value in self.payload.items():
                        changed[name] = self.db._value(self.name, name, value)
                    self.db._check(self.name, changed)
                    row.update(changed)
        return SimpleNamespace(data=[], count=None)

    def _upsert(self) -> None:
        schema = self.db.schema[self.name]
        target = set(self.on_conflict.split(",")) if self.on_conflict else set(schema.primary)
        keys = [schema.primary, *schema.uniques]
        if not any(target == set(key) for key in keys):
            raise FakeApiError(f"no unique constraint matching ON CONFLICT ({self.on_conflict})")
        row = self.db._new_row(self.name, self.payload)
        self.db._check(self.name, row)  # Postgres도 충돌 확인 전에 not null을 본다.
        found = [r for r in self.db.rows[self.name] if all(r.get(c) == row.get(c) for c in target)]
        if not found:
            if self.db._conflicts(self.name, row):
                raise FakeApiError(f"duplicate key in {self.name}")
            self.db._store(self.name, row)
        elif not self.ignore:
            for name in self.payload:
                found[0][name] = row[name]
