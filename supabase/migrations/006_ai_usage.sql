-- 2026-10-06 AIの使用量と費用の記録。振り返り1回あたりのAI費を実測して、原価と価格の判断に使う。
create table ai_usage (
  id bigint generated always as identity primary key,
  memory_id uuid references memories (id) on delete set null,
  owner_id uuid references owners (id) on delete set null,
  kind text not null,               -- chat / prep / trip_card / owner_note
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cache_read_tokens integer not null default 0,
  cache_write_5m_tokens integer not null default 0,
  cache_write_1h_tokens integer not null default 0,
  cost_usd numeric(10, 6) not null,
  created_at timestamptz not null default now()
);
create index ai_usage_memory_idx on ai_usage (memory_id);
alter table ai_usage enable row level security;
