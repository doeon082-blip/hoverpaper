"""Supabase(Postgres) 저장소. 표 모양은 migrations/supabase, 접근은 service role 키(RLS를 통과).

도메인 로직은 base.py에 있고 여기서는 PostgREST 호출로 바꾸기만 한다. 사용자 구분은 SQLite와
똑같이 base.py의 user_id 조건이 하고, RLS는 anon 키로 직접 들어오는 길을 막는 두 번째 잠금이다.
"""

import json
import uuid
from typing import Any

from postgrest import CountMethod, ReturnMethod

from app.repo.base import Repository, check_name

# PostgREST는 한 번에 정해진 행 수까지만 준다(기본 1000). 전체 개수를 같이 받아 이어 읽는다.
PAGE = 1000
# 'in' 목록은 주소에 실리므로 길면 나눠 묻는다.
IN_CHUNK = 100
# 표마다 기본 키. 정렬을 안 정해도 나눠 읽는 순서가 흔들리지 않게 마지막 정렬 기준으로 쓴다.
KEYS: dict[str, tuple[str, ...]] = {
    "papers": ("id",),
    "user_papers": ("user_id", "paper_id"),
    "term_annotations": ("cache_key",),
    "term_aliases": ("alias",),
    "user_term_states": ("user_id", "term", "kind"),
    "reading_progress": ("user_id", "paper_id", "section_idx"),
    "usage_daily": ("user_id", "day"),
    "llm_calls": ("id",),
    "annotations": ("id",),
    "reading_position": ("user_id", "paper_id"),
    "review_log": ("id",),
    "term_occurrences": ("user_id", "term", "paper_id", "section_idx"),
    "paper_concepts": ("paper_id", "concept"),
    "phrases": ("id",),
    "explain_attempts": ("id",),
    "sync_changes": ("seq",),
    "devices": ("id",),
    "pairing_codes": ("code_hash",),
    "app_settings": ("key",),
    "explanation_reports": ("id",),
    "reference_cache": ("key",),
    "search_index": ("user_id", "kind", "ref_id"),
}
# Postgres에서 글자(text)로 두는 JSON 열. 다른 JSON 열은 jsonb라 값 그대로 오간다.
TEXT_JSON = ("geometry",)


def _clean(value: Any) -> Any:
    """Postgres는 text·jsonb에 NUL 글자를 담지 못한다(깨진 PDF에서 뽑은 글에 섞일 수 있다)."""
    if isinstance(value, str):
        return value.replace("\x00", "")
    if isinstance(value, dict):
        return {_clean(key): _clean(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_clean(item) for item in value]
    return value


def _is_uuid(value: str) -> bool:
    try:
        uuid.UUID(value)
    except ValueError:
        return False
    return True


def _narrow(table: str, where: dict[str, Any]) -> dict[str, Any] | None:
    """보낼 조건. 맞는 행이 있을 수 없으면 None.

    논문 ID는 주소에서 그대로 온다. Postgres는 uuid 열을 이상한 값으로 찾으면 빈 결과가 아니라
    오류를 내므로 여기서 거른다(search_index.paper_id는 글자 열이다). 빈 목록도 묻지 않는다.
    """
    narrowed: dict[str, Any] = {}
    for column, value in where.items():
        is_paper = (column == "paper_id" and table != "search_index") or (
            table == "papers" and column == "id"
        )
        if isinstance(value, list):
            value = [item for item in value if not is_paper or _is_uuid(item)]
            if not value:
                return None
        elif is_paper and value is not None and not _is_uuid(value):
            return None
        narrowed[column] = value
    return narrowed


class SupabaseRepository(Repository):
    def __init__(self, client: Any) -> None:
        self._client = client

    @classmethod
    def connect(cls, url: str, service_role_key: str) -> SupabaseRepository:
        from supabase import create_client  # 클라우드 모드에서만 불러온다.

        return cls(create_client(url, service_role_key))

    def _table(self, table: str) -> Any:
        if table not in KEYS:
            raise ValueError(f"잘못된 표 이름: {table!r}")
        return self._client.table(table)

    @staticmethod
    def _where(query: Any, where: dict[str, Any]) -> Any:
        for column, value in where.items():
            name = check_name(column)
            if value is None:
                query = query.is_(name, None)
            elif isinstance(value, list):
                query = query.in_(name, _clean(value))
            else:
                query = query.eq(name, _clean(value))
        return query

    @staticmethod
    def _encode(row: dict[str, Any]) -> dict[str, Any]:
        return {
            check_name(column): json.dumps(_clean(value), ensure_ascii=False)
            if column in TEXT_JSON and value is not None
            else _clean(value)
            for column, value in row.items()
        }

    @staticmethod
    def _decode(row: dict[str, Any]) -> dict[str, Any]:
        for column in TEXT_JSON:
            if isinstance(row.get(column), str):
                row[column] = json.loads(row[column])
        return row

    def select(
        self,
        table: str,
        where: dict[str, Any],
        *,
        order: str | None = None,
        limit: int | None = None,
        after: tuple[str, Any] | None = None,
    ) -> list[dict[str, Any]]:
        narrowed = _narrow(table, where)
        if narrowed is None:
            return []
        where = narrowed
        for column, value in where.items():
            if isinstance(value, list) and len(value) > IN_CHUNK:
                chunks = [
                    row
                    for start in range(0, len(value), IN_CHUNK)
                    for row in self.select(
                        table,
                        {**where, column: value[start : start + IN_CHUNK]},
                        order=order,
                        after=after,
                    )
                ]
                if order:
                    chunks.sort(key=lambda r: (r[order] is None, r[order]))
                return chunks[:limit]

        def build() -> Any:
            # 질의 객체는 조건을 더할 때마다 자신이 바뀌므로 쪽마다 새로 만든다.
            query = self._where(self._table(table).select("*", count=CountMethod.exact), where)
            if after is not None:
                query = query.gt(check_name(after[0]), after[1])
            first = (check_name(order),) if order else ()
            for column in (*first, *(c for c in KEYS[table] if c != order)):
                query = query.order(column)
            return query

        rows: list[dict[str, Any]] = []
        while limit is None or len(rows) < limit:
            size = PAGE if limit is None else min(PAGE, limit - len(rows))
            response = build().range(len(rows), len(rows) + size - 1).execute()
            rows.extend(response.data)
            if not response.data or len(rows) >= (response.count or 0):
                break
        return [self._decode(row) for row in rows]

    def insert(self, table: str, row: dict[str, Any]) -> None:
        self._table(table).insert(self._encode(row), returning=ReturnMethod.minimal).execute()

    def upsert(self, table: str, row: dict[str, Any], conflict: tuple[str, ...]) -> None:
        self._table(table).upsert(
            self._encode(row),
            on_conflict=",".join(conflict),
            ignore_duplicates=all(column in conflict for column in row),
            returning=ReturnMethod.minimal,
        ).execute()

    def update(self, table: str, where: dict[str, Any], values: dict[str, Any]) -> None:
        narrowed = _narrow(table, where)
        if narrowed is None:
            return
        query = self._table(table).update(self._encode(values), returning=ReturnMethod.minimal)
        self._where(query, narrowed).execute()

    def delete(self, table: str, where: dict[str, Any]) -> None:
        if not where:  # 조건 없는 삭제는 Supabase도 거절한다.
            raise ValueError("조건 없이 지울 수 없어요.")
        narrowed = _narrow(table, where)
        if narrowed is None:
            return
        query = self._table(table).delete(returning=ReturnMethod.minimal)
        self._where(query, narrowed).execute()

    def search(self, user_id: str, query: str, limit: int) -> list[dict[str, Any]]:
        # PostgREST는 *를 %로 바꾸므로 한 글자 자리(_)로 넓혀 찾고, 아래에서 정확히 거른다.
        query = _clean(query)
        escaped = query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        response = (
            self._table("search_index")
            .select("kind,ref_id,paper_id,text")
            .eq("user_id", user_id)
            .ilike("text", f"%{escaped.replace('*', '_')}%")
            .limit(limit)
            .execute()
        )
        needle = query.casefold()
        return [row for row in response.data if needle in row["text"].casefold()]
