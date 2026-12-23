-- 논문 원본 정보. paper_key가 공유 캐시의 기준.
create table if not exists papers (
  id text primary key,
  paper_key text not null,
  source_kind text not null check (source_kind in ('arxiv','pdf')),
  source_ref text not null,
  title text not null,
  authors text not null default '[]',
  license_url text,
  sections text,
  section_headings text not null,
  reference_items text not null default '[]',
  owner_id text,
  created_at text not null
);
create unique index if not exists papers_key_owner on papers (paper_key, coalesce(owner_id, ''));

create table if not exists user_papers (
  user_id text not null,
  paper_id text not null references papers(id) on delete cascade,
  added_at text not null,
  last_read_at text,
  primary key (user_id, paper_id)
);

-- 공유 캐시: 같은 논문·섹션·모델·프롬프트 버전·난이도면 다시 돌리지 않는다.
create table if not exists term_annotations (
  cache_key text primary key,
  paper_id text not null references papers(id) on delete cascade,
  section_idx integer not null,
  model text not null,
  prompt_version text not null,
  level text not null,
  terms text not null,
  phrases text not null default '[]',
  question text,
  created_at text not null,
  reported_at text
);

create table if not exists term_aliases (
  alias text primary key,
  canonical text not null
);

create table if not exists user_term_states (
  id text not null,
  user_id text not null,
  term text not null,
  kind text not null check (kind in ('term','english')),
  state text not null check (state in ('known','fuzzy','unknown')),
  source text not null default 'button' check (source in ('button','pen')),
  next_review_at text,
  review_count integer not null default 0,
  updated_at text not null,
  device_id text not null,
  deleted_at text,
  primary key (user_id, term, kind)
);

create table if not exists reading_progress (
  id text not null,
  user_id text not null,
  paper_id text not null references papers(id) on delete cascade,
  section_idx integer not null,
  read_at text not null,
  updated_at text not null,
  device_id text not null,
  deleted_at text,
  primary key (user_id, paper_id, section_idx)
);

create table if not exists usage_daily (
  user_id text not null,
  day text not null,
  llm_calls integer not null default 0,
  primary key (user_id, day)
);

create table if not exists llm_calls (
  id integer primary key autoincrement,
  user_id text,
  cache_key text,
  provider text not null,
  model text not null,
  prompt_version text not null,
  latency_ms integer,
  input_chars integer,
  output_chars integer,
  json_ok integer not null,
  evidence_ok_ratio real,
  error text,
  created_at text not null
);

create table if not exists annotations (
  id text primary key,
  user_id text not null,
  paper_id text not null,
  page integer not null,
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
  user_id text not null,
  paper_id text not null,
  page integer,
  section_idx integer,
  scroll real,
  updated_at text not null,
  device_id text not null,
  deleted_at text,
  primary key (user_id, paper_id)
);

create table if not exists review_log (
  id text primary key,
  user_id text not null,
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
  user_id text not null,
  term text not null,
  paper_id text not null,
  section_idx integer not null,
  primary key (user_id, term, paper_id, section_idx)
);

create table if not exists paper_concepts (
  paper_id text not null,
  concept text not null,
  weight real not null,
  primary key (paper_id, concept)
);

create table if not exists phrases (
  id text primary key,
  user_id text not null,
  phrase text not null,
  meaning text,
  example text,
  paper_id text,
  updated_at text not null,
  device_id text not null,
  deleted_at text
);

create table if not exists explain_attempts (
  id text primary key,
  user_id text not null,
  paper_id text not null,
  section_idx integer not null,
  answer text not null,
  feedback text not null,
  created_at text not null
);

-- pull 커서. 어떤 행이 언제 바뀌었는지만 적는다.
create table if not exists sync_changes (
  seq integer primary key autoincrement,
  table_name text not null,
  row_id text not null,
  user_id text not null,
  updated_at text not null
);
create index if not exists sync_changes_user on sync_changes (user_id, seq);

create table if not exists devices (
  id text primary key,
  user_id text not null,
  name text not null,
  token_hash text not null unique,
  created_at text not null,
  last_seen_at text,
  revoked_at text
);

create table if not exists pairing_codes (
  code_hash text primary key,
  expires_at text not null,
  used_at text,
  failed_count integer not null default 0,
  locked_until text
);

create table if not exists app_settings (
  key text primary key,
  value text not null
);

create table if not exists explanation_reports (
  id text primary key,
  user_id text not null,
  cache_key text not null,
  term text not null,
  reason text,
  created_at text not null
);

create table if not exists reference_cache (
  key text primary key,
  title text,
  abstract text,
  fetched_at text not null
);

-- 내 기록 전체 검색(M10). trigram: 영어 부분 일치와 한국어 조사 붙은 낱말도 찾는다.
create virtual table if not exists search_index using fts5(
  kind unindexed, ref_id unindexed, paper_id unindexed, user_id unindexed, text,
  tokenize = 'trigram'
);
