## 스키마 v2

Supabase(Postgres)용이 기준이고, SQLite용은 같은 테이블을 타입만 바꿔서 만들어(uuid→text, jsonb→text, timestamptz→text ISO 문자열, RLS 없음). 두 파일의 테이블·컬럼 이름은 똑같아야 하고, 이걸 확인하는 테스트를 Step 1에 둬.

```sql
-- 논문 원본 정보. paper_key가 공유 캐시의 기준
create table papers (
  id uuid primary key default gen_random_uuid(),
  paper_key text unique not null,        -- 'arxiv:2106.09685v1' 또는 'pdf:<sha256>'
  source_kind text not null check (source_kind in ('arxiv','pdf')),
  source_ref text not null,              -- arXiv ID 또는 원래 파일명
  title text not null,
  authors jsonb not null default '[]',
  license_url text,                      -- arXiv 라이선스. 모르면 null
  sections jsonb,                        -- 저장 허락 안 된 경우 null (아래 규칙)
  section_headings jsonb not null,       -- 목차는 항상 저장
  owner_id uuid,                         -- PDF는 올린 사람. arXiv는 null
  created_at timestamptz not null default now()
);

create table user_papers (
  user_id uuid not null,
  paper_id uuid not null references papers(id) on delete cascade,
  added_at timestamptz not null default now(),
  last_read_at timestamptz,
  primary key (user_id, paper_id)
);

-- 공유 캐시: 같은 논문·섹션·모델·프롬프트 버전이면 다시 안 돌림
create table term_annotations (
  cache_key text primary key,            -- paper_key|idx|model|prompt_version
  paper_id uuid not null references papers(id) on delete cascade,
  section_idx int not null,
  model text not null,
  prompt_version text not null,
  terms jsonb not null,                  -- TermOut[]
  created_at timestamptz not null default now()
);

-- 표기 흔들림 묶기 (LLMs / LLM / large language model)
create table term_aliases (
  alias text primary key,
  canonical text not null
);

create table user_term_states (
  user_id uuid not null,
  term text not null,                    -- canonical
  kind text not null check (kind in ('term','english')),
  state text not null check (state in ('known','fuzzy','unknown')),
  next_review_at timestamptz,            -- 복습 로드맵용. 1단계는 null
  review_count int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, term, kind)
);

create table reading_progress (
  user_id uuid not null,
  paper_id uuid not null references papers(id) on delete cascade,
  section_idx int not null,
  read_at timestamptz not null default now(),
  primary key (user_id, paper_id, section_idx)
);

create table usage_daily (
  user_id uuid not null,
  day date not null,
  llm_calls int not null default 0,
  primary key (user_id, day)
);

create table llm_calls (
  id bigint generated always as identity primary key,
  user_id uuid,
  cache_key text,
  provider text not null,
  model text not null,
  prompt_version text not null,
  latency_ms int,
  input_chars int,
  output_chars int,
  json_ok boolean not null,
  evidence_ok_ratio real,
  error text,
  created_at timestamptz not null default now()
);

-- RLS: 전부 켜고 정책은 만들지 않음 → anon/authenticated 키로는 아무것도 못 읽음.
-- 백엔드만 service role로 접근하고, 사용자 구분은 repo 함수의 user_id로 함.
alter table papers enable row level security;
alter table user_papers enable row level security;
alter table term_annotations enable row level security;
alter table term_aliases enable row level security;
alter table user_term_states enable row level security;
alter table reading_progress enable row level security;
alter table usage_daily enable row level security;
alter table llm_calls enable row level security;
```

추가 테이블 (동기화·필기·공부 기능). 동기화되는 테이블은 전부 `id`(기기에서 만든 UUIDv7), `updated_at`(논리 시계 문자열), `device_id`, `deleted_at` 네 컬럼을 가져.

```sql
create table annotations (               -- 형광펜·펜·메모
  id text primary key, user_id text not null, paper_id text not null,
  page int not null, kind text not null check (kind in ('highlight','ink','note')),
  color text, quote text,                -- 형광펜 아래 글자 (용어 자동 저장에 씀)
  geometry text not null,                -- JSON: 사각형들 또는 획 점(x,y,압력), 페이지 대비 0~1
  source text not null default 'app',    -- 'app' | 'import'
  updated_at text not null, device_id text not null, deleted_at text
);
create table reading_position (
  user_id text, paper_id text, page int, section_idx int, scroll real,
  updated_at text not null, device_id text not null, primary key (user_id, paper_id)
);
create table review_log (                -- 추가만 함
  id text primary key, user_id text, term text, kind text, grade text check (grade in ('again','hard','good')),
  reviewed_at text not null, device_id text not null
);
create table term_occurrences (user_id text, term text, paper_id text, section_idx int, primary key (user_id, term, paper_id, section_idx));
create table paper_concepts (paper_id text, concept text, weight real, primary key (paper_id, concept));
create table phrases (id text primary key, user_id text, phrase text, meaning text, example text, paper_id text, updated_at text, device_id text, deleted_at text);
create table explain_attempts (id text primary key, user_id text, paper_id text, section_idx int, answer text, feedback text, created_at text);
create table sync_changes (seq integer primary key autoincrement, table_name text, row_id text, user_id text, updated_at text);  -- pull 커서
```

- `user_term_states`에는 `source`(‘button’|’pen’), `updated_at`, `device_id`를 더해. 버튼이 펜보다 우선하는 규칙에 씀.
- `term_annotations`의 캐시 키에 `level`을 더해.
- 로컬 모드에서는 올린 PDF 원본을 `data/papers/<sha256>.pdf`로 보관해. 원본 보기에 필요해서. 클라우드 모드에서만 파싱 뒤 삭제.

본문 저장 규칙 (`sections` 컬럼)

- 로컬 모드: 항상 저장. 내 컴퓨터 안에서만 쓰니까.
- 클라우드 모드 arXiv: license\_url이 CC 계열이면 저장, 아니면 null로 두고 읽을 때마다 arXiv에서 다시 가져옴(3초 간격 지킴).
- 클라우드 모드 PDF: 올린 사람만 볼 수 있게 owner\_id를 채우고 저장. 다른 사람이 같은 해시의 PDF를 올려도 본문은 각자 올린 것만 보이고, 해설 캐시만 공유.
- 올린 PDF 파일은 파싱 끝나면 지움. `data/uploads`는 임시 폴더.

사용자 격리 테스트(Step 1 필수): 사용자 A로 만든 논문·용어 상태를 사용자 B로 조회하면 비어 있어야 함. SQLite·Supabase 두 구현 모두.
