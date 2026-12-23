-- Supabase(Postgres)용. 테이블·컬럼 이름은 sqlite/0001_init.sql과 똑같아야 한다(테스트로 확인).
create table if not exists papers (
  id uuid primary key default gen_random_uuid(),
  paper_key text not null,
  source_kind text not null check (source_kind in ('arxiv','pdf')),
  source_ref text not null,
  title text not null,
  authors jsonb not null default '[]',
  license_url text,
  sections jsonb,
  section_headings jsonb not null,
  reference_items jsonb not null default '[]',
  owner_id uuid,
  created_at timestamptz not null default now()
);
create unique index if not exists papers_key_owner on papers (paper_key, coalesce(owner_id::text, ''));

create table if not exists user_papers (
  user_id uuid not null,
  paper_id uuid not null references papers(id) on delete cascade,
  added_at timestamptz not null default now(),
  last_read_at timestamptz,
  primary key (user_id, paper_id)
);

create table if not exists term_annotations (
  cache_key text primary key,
  paper_id uuid not null references papers(id) on delete cascade,
  section_idx int not null,
  model text not null,
  prompt_version text not null,
  level text not null,
  terms jsonb not null,
  phrases jsonb not null default '[]',
  question text,
  created_at timestamptz not null default now(),
  reported_at timestamptz
);

create table if not exists term_aliases (
  alias text primary key,
  canonical text not null
);

create table if not exists user_term_states (
  id text not null,
  user_id uuid not null,
  term text not null,
  kind text not null check (kind in ('term','english')),
  state text not null check (state in ('known','fuzzy','unknown')),
  source text not null default 'button' check (source in ('button','pen')),
  next_review_at timestamptz,
  review_count int not null default 0,
  updated_at text not null,
  device_id text not null,
  deleted_at text,
  primary key (user_id, term, kind)
);

create table if not exists reading_progress (
  id text not null,
  user_id uuid not null,
  paper_id uuid not null references papers(id) on delete cascade,
  section_idx int not null,
  read_at timestamptz not null default now(),
  updated_at text not null,
  device_id text not null,
  deleted_at text,
  primary key (user_id, paper_id, section_idx)
);

create table if not exists usage_daily (
  user_id uuid not null,
  day date not null,
  llm_calls int not null default 0,
  primary key (user_id, day)
);

create table if not exists llm_calls (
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

create table if not exists annotations (
  id text primary key,
  user_id uuid not null,
  paper_id uuid not null,
  page int not null,
  kind text not null check (kind in ('highlight','ink','note')),
  color text,
  quote text,
  geometry text not null,
  source text not null default 'app',
  updated_at text not null,
  device_id text not null,
  deleted_at text
);
create index if not exists annotations_paper on annotations (user_id, paper_id);

create table if not exists reading_position (
  id text not null,
  user_id uuid not null,
  paper_id uuid not null,
  page int,
  section_idx int,
  scroll real,
  updated_at text not null,
  device_id text not null,
  deleted_at text,
  primary key (user_id, paper_id)
);

create table if not exists review_log (
  id text primary key,
  user_id uuid not null,
  term text not null,
  kind text not null,
  grade text not null check (grade in ('again','hard','good')),
  answer text,
  reviewed_at text not null,
  updated_at text not null,
  device_id text not null,
  deleted_at text
);
create index if not exists review_log_term on review_log (user_id, term, kind);

create table if not exists term_occurrences (
  user_id uuid not null,
  term text not null,
  paper_id uuid not null,
  section_idx int not null,
  primary key (user_id, term, paper_id, section_idx)
);

create table if not exists paper_concepts (
  paper_id uuid not null,
  concept text not null,
  weight real not null,
  primary key (paper_id, concept)
);

create table if not exists phrases (
  id text primary key,
  user_id uuid not null,
  phrase text not null,
  meaning text,
  example text,
  paper_id uuid,
  updated_at text not null,
  device_id text not null,
  deleted_at text
);

create table if not exists explain_attempts (
  id text primary key,
  user_id uuid not null,
  paper_id uuid not null,
  section_idx int not null,
  answer text not null,
  feedback text not null,
  created_at timestamptz not null default now()
);

create table if not exists sync_changes (
  seq bigint generated always as identity primary key,
  table_name text not null,
  row_id text not null,
  user_id uuid not null,
  updated_at text not null
);
create index if not exists sync_changes_user on sync_changes (user_id, seq);

create table if not exists devices (
  id text primary key,
  user_id uuid not null,
  name text not null,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz
);

create table if not exists pairing_codes (
  code_hash text primary key,
  expires_at timestamptz not null,
  used_at timestamptz,
  failed_count int not null default 0,
  locked_until timestamptz
);

create table if not exists app_settings (
  key text primary key,
  value text not null
);

create table if not exists explanation_reports (
  id text primary key,
  user_id uuid not null,
  cache_key text not null,
  term text not null,
  reason text,
  created_at timestamptz not null default now()
);

create table if not exists reference_cache (
  key text primary key,
  title text,
  abstract text,
  fetched_at timestamptz not null default now()
);

create table if not exists search_index (
  kind text not null,
  ref_id text not null,
  paper_id text,
  user_id uuid not null,
  text text not null
);

-- RLS: 전부 켜고 정책은 만들지 않는다. anon/authenticated 키로는 아무것도 못 읽는다.
-- 백엔드만 service role로 접근하고, 사용자 구분은 repo 함수의 user_id로 한다(RLS는 두 번째 잠금).
alter table papers enable row level security;
alter table user_papers enable row level security;
alter table term_annotations enable row level security;
alter table term_aliases enable row level security;
alter table user_term_states enable row level security;
alter table reading_progress enable row level security;
alter table usage_daily enable row level security;
alter table llm_calls enable row level security;
alter table annotations enable row level security;
alter table reading_position enable row level security;
alter table review_log enable row level security;
alter table term_occurrences enable row level security;
alter table paper_concepts enable row level security;
alter table phrases enable row level security;
alter table explain_attempts enable row level security;
alter table sync_changes enable row level security;
alter table devices enable row level security;
alter table pairing_codes enable row level security;
alter table app_settings enable row level security;
alter table explanation_reports enable row level security;
alter table reference_cache enable row level security;
alter table search_index enable row level security;
