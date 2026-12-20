-- 2026-10-14 REMORI本体のNFC（底のキノコのフタ）。役割分担（社長）：本のページ＝その旅、REMORI本体＝全体の統括とその人の分析。
-- REMORIのタグには /r/{id} を書く。ログインして最初に「このREMORIを、自分のものに」を押した人のものになる（本と同じ・コードなし）。
-- あわせて、10/14から使っていない books.link_code_hash を消す（コードは link_codes）。
-- 社長がSupabaseのSQL Editorに貼って実行する。2回実行しても壊れない。
begin;

create table if not exists remoris (
  id text primary key,
  label text,
  owner_id uuid references owners(id),
  linked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists remoris_owner_id_idx on remoris (owner_id);
alter table remoris enable row level security;

alter table books drop column if exists link_code_hash;

commit;
