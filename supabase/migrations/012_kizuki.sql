-- 2026-10-22 気づきと変化の仕組み（REMORIの底で話す「たとえ話」と、次の出来事に持っていく問い）。docs/inner-design/kizuki.md
-- 本番に出すのは社長のOKのあと。社長がSupabaseのSQL Editorに貼って実行する。2回実行しても壊れない。
-- 記憶ノート（owner_notes）はAIが作り直すたびに上書きされるので、本人が選んだこと・答えたことは、ここに別に残す。
-- 読み書きはサーバーだけ（RLSは有効・ポリシーなし）。アカウントを消すと、持ち主ごと消える（owners の on delete cascade）。
begin;

-- たとえ話1回ぶん。結んだ出来事（いまは旅）1つにつき1回まで（about_memory_id がひとつだけ）。
create table if not exists kizuki_talks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references owners(id) on delete cascade,
  about_memory_id uuid references memories(id) on delete set null, -- 話のきっかけの出来事
  seed jsonb not null,                                         -- 決まった計算で選んだ材料（形・材料の行・前の問い）
  phase text not null default 'invite'
    check (phase in ('invite', 'metaphor', 'bridge', 'both', 'choice', 'done', 'declined')),
  state jsonb not null default '{}'::jsonb,                    -- 段ごとに本人が話した回数・本人の大事な一言・見せた問い
  messages jsonb not null default '[]'::jsonb,                 -- 会話（Claude APIのメッセージ形式）
  outcome jsonb,                                               -- 終わったとき：選んだ問いと、持っていったか
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ended_at timestamptz
);
create unique index if not exists kizuki_talks_about_key on kizuki_talks (about_memory_id) where about_memory_id is not null;
create index if not exists kizuki_talks_owner_idx on kizuki_talks (owner_id, created_at);
alter table kizuki_talks enable row level security;

-- 次の出来事に持っていく問い。次の振り返りでREMORIが聞き、本人の答え（どちら寄りか）を残す。
create table if not exists carried_questions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references owners(id) on delete cascade,
  talk_id uuid references kizuki_talks(id) on delete set null,
  shape text not null,                                          -- たとえ話の形（kizuki/shapes.ts）
  question text not null check (char_length(question) between 4 and 120),
  sides jsonb not null,                                         -- 問いの2つの言葉 ["A","B"]（本人が書きかえた問いでは REMORIの案のまま）
  own_words boolean not null default false,                     -- 本人が自分の言葉に書きかえた問いか
  pair_order text check (pair_order in ('same', 'reversed')),  -- 2つの言葉が、形の「重なりやすい2つ」と同じ順か逆か（変化をくらべるため。分からなければ空）
  created_at timestamptz not null default now(),
  asked_memory_id uuid references memories(id) on delete set null, -- 聞いた振り返り（その旅の台本を作ったときに決める）
  answer text,                                                  -- 本人の答えの一文（本人の発言そのまま。本の中の言葉なので、REMORIの底では見せない）
  leaning text check (leaning in ('a', 'b', 'both', 'neither', 'unclear')),
  answered_at timestamptz
);
create index if not exists carried_questions_owner_idx on carried_questions (owner_id, created_at);
-- 同じたとえ話の問いは1つだけ（問いの保存を送り直しても増えない）。talk_id が空の行は、いくつあってもよい
create unique index if not exists carried_questions_talk_key on carried_questions (talk_id);
alter table carried_questions enable row level security;

-- 変化の候補（kizuki/changes.ts）への本人の答え。「違う」と答えた候補は、次のたとえ話の材料から外す。「合ってる」はホームで「確かめた変化」に
create table if not exists kizuki_reactions (
  owner_id uuid not null references owners(id) on delete cascade,
  key text not null check (char_length(key) <= 200),
  text text not null check (char_length(text) <= 300),
  reaction text not null check (reaction in ('yes', 'partly', 'no')),
  created_at timestamptz not null default now(),
  primary key (owner_id, key)
);
alter table kizuki_reactions enable row level security;

-- 本人の名前（REMORIが本人を呼ぶ名前）。いちばん最初の設定で、REMORIが「きみの名前を教えて」と聞く（10/22 社長「一番最初の段階で名前を聞けばいいと思う」）。
-- 見た目で1〜12文字（APIで確かめる。絵文字の合成を考えてDBは40文字まで）。空なら名前で呼ばない
alter table owners add column if not exists self_name text check (self_name is null or char_length(self_name) between 1 and 40);

commit;
