-- MEMOREAT MVP schema
-- Supabase の SQL Editor に貼り付けて実行する。
-- ログインは Supabase Auth（メールのワンタイムコード）。DBへのアクセスはすべてサーバー側（service role key）から行う。
-- RLS を有効にしてポリシーを作らないことで、ブラウザ（anon key）からの直接アクセスを遮断する。

-- 持ち主。アカウント（Supabase Auth、メールのワンタイムコード）1つにつき1行。
create table owners (
  id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- 本（セット）。出荷前に作り、REMORIの底のシールのコードを入れたアカウントのものになる。
create table books (
  id text primary key,
  label text,                                            -- 管理用メモ（例: "試作-01"）
  set_kind text not null default 'travel' check (set_kind in ('travel')),
  owner_id uuid references owners(id),                   -- null = まだ誰のものでもない
  needs_code boolean not null default true,              -- true = REMORIつきのセットの本。false = 2冊目（本だけ）で、タッチした持ち主の本になる
  title text check (title is null or (char_length(title) between 1 and 12 and title = btrim(title))), -- 表紙に出る本の名前。null＝「思い出の本」（014、10/31 社長）
  linked_at timestamptz,
  created_at timestamptz not null default now()
);

-- REMORIの底のシールのコード（2026-10-13〜）。どの本にも使える1回きりの合言葉で、梱包でREMORIと本の組み合わせを合わせなくてよい。
create table link_codes (
  code_hash text primary key,                            -- コード（小文字・記号なし）のsha256。コードそのものは残さない
  label text,                                            -- 管理用メモ（例: "試作-01"）
  used_at timestamptz,                                   -- null = まだ使っていない
  used_by uuid references owners(id),
  used_for_book text references books(id) on delete set null,
  created_at timestamptz not null default now()
);

-- コードの入力の記録。まちがいが1時間に10回続いたら少し待ってもらう（総当たり対策）。
create table link_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  ok boolean not null,
  created_at timestamptz not null default now()
);

-- REMORI本体（2026-10-14〜）。底のキノコのフタのNFCに /r/{id} を書く。タッチすると、その人の全体（本棚・行った場所・REMORIが覚えていること）が開く。
-- ログインして最初に「このREMORIを、自分のものに」を押した人のものになる。
create table remoris (
  id text primary key,
  label text,                                            -- 管理用メモ（例: "試作-01"）
  owner_id uuid references owners(id),                   -- null = まだ誰のものでもない
  linked_at timestamptz,
  created_at timestamptz not null default now()
);

-- ページ。NFCには /p/{id} のURLを書き込む。1ページ = 1つの旅。
-- 買い足しページは出荷時どの本にも属さず（book_id・position が空）、持ち主がタッチすると空きのある本に加わる。
create table pages (
  id text primary key,                                   -- 推測されにくい12文字のランダム英数字
  book_id text references books(id) on delete cascade,
  position integer check (position between 1 and 6),     -- 1冊は最大6ページ
  created_at timestamptz not null default now(),
  unique (book_id, position),
  check ((book_id is null) = (position is null))
);

-- 1ページ = 1つの思い出（旅行）。owner_id は「一つ前の旅」を探すために持ち主を直接持つ。
create table memories (
  id uuid primary key default gen_random_uuid(),
  page_id text not null unique references pages(id),
  owner_id uuid not null references owners(id),
  title text,
  start_date date,
  end_date date,
  mode text check (mode in ('short', 'long')),            -- 期間から判定（短期=気づき・変化／長期=自己理解）
  companions text check (companions in ('solo', 'friends', 'partner', 'family', 'other')),
  companions_note text,
  place_name text,
  place_lat double precision,
  place_lng double precision,
  session_plan jsonb,                                    -- 振り返りごとの台本（src/lib/server/cooking/session-plan.ts）
  status text not null default 'registered'
    check (status in ('registered', 'collecting', 'cooking', 'simmering', 'served')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 食材（写真・動画）。実ファイルは Storage の private バケット "media" に置く。
create table media (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null references memories(id) on delete cascade,
  kind text not null check (kind in ('photo', 'video')),
  storage_path text not null,
  taken_at timestamptz,
  duration_sec real,
  posted_to_sns boolean not null default false,          -- SNSに投稿したもの／していないもののギャップを見る
  ai_note text,                                           -- 下ごしらえでAIが付けたメモ（場面の説明・重複判定など）
  sort_order integer,
  created_at timestamptz not null default now()
);

-- 調理（対話）のログ。content は Claude API のメッセージ形式をそのまま保存する。
create table conversation_messages (
  id bigint generated always as identity primary key,
  memory_id uuid not null references memories(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content jsonb not null,
  created_at timestamptz not null default now()
);

-- 盛り付け：AIの仮説と本人の反応。
create table insights (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null references memories(id) on delete cascade,
  hypothesis text not null,
  reaction text check (reaction in ('yes', 'partly', 'no')),
  user_words text,
  created_at timestamptz not null default now()
);

-- 献立：どの場面を、どの順番で、どんな言葉を添えて使うか（動画テンプレートへの入力）。
create table recipes (
  memory_id uuid primary key references memories(id) on delete cascade,
  plan jsonb not null,
  created_at timestamptz not null default now()
);

-- 煮込み（動画書き出し）の注文票。調理係（ローカルPC → 後でAWS Lambda）がここから取り出す。
create table render_jobs (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null references memories(id) on delete cascade,
  status text not null default 'queued'
    check (status in ('queued', 'rendering', 'done', 'failed')),
  output_path text,
  error text,
  progress real check (progress is null or (progress >= 0 and progress <= 1)), -- 書き出しの進み具合（0〜1）（015、1031_07）
  notified_at timestamptz,                                -- できたことを知らせた時刻（015、1031_09）
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 通知の宛先（Expo）。持ち主ごとに端末の数だけ（015、10/31 社長「終わったら通知をする」）
create table push_tokens (
  token text primary key,
  owner_id uuid not null references owners(id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index push_tokens_owner on push_tokens(owner_id);

-- 旅の記録カード：振り返りが終わった旅を、決まった項目で整理したもの（旅どうしを比べるため）。
create table trip_cards (
  memory_id uuid primary key references memories(id) on delete cascade,
  card jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 記憶ノート：持ち主ごとに1つ。本人が確かめた傾向だけを、根拠になった旅と一緒にためる。
create table owner_notes (
  owner_id uuid primary key references owners(id) on delete cascade,
  note jsonb not null,
  updated_at timestamptz not null default now()
);

-- 再訪：あとからタッチしたときの「今振り返ると？」への答え。
create table revisits (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null references memories(id) on delete cascade,
  answer text,
  created_at timestamptz not null default now()
);

create index on books (owner_id);
create index on remoris (owner_id);
create index on link_attempts (user_id, created_at);
create index on memories (owner_id, end_date);
create index on media (memory_id);
create index on conversation_messages (memory_id, id);
create index on insights (memory_id);
create index on render_jobs (status, created_at);
create index on revisits (memory_id);

alter table owners enable row level security;
alter table books enable row level security;
alter table remoris enable row level security;
alter table link_codes enable row level security;
alter table link_attempts enable row level security;
alter table pages enable row level security;
alter table memories enable row level security;
alter table media enable row level security;
alter table conversation_messages enable row level security;
alter table insights enable row level security;
alter table recipes enable row level security;
alter table render_jobs enable row level security;
alter table push_tokens enable row level security;
alter table revisits enable row level security;
alter table trip_cards enable row level security;
alter table owner_notes enable row level security;

-- まだ使っていないコードを1つ使って、まだ誰のものでもない本をつなぐ。両方が同時に起きるか、どちらも起きないか。
create function link_book_with_code(p_book text, p_owner uuid, p_hash text) returns boolean
language plpgsql
set search_path = public
as $$
begin
  perform 1 from books where id = p_book and owner_id is null and needs_code for update;
  if not found then
    return false;
  end if;
  update link_codes set used_at = now(), used_by = p_owner, used_for_book = p_book
    where code_hash = p_hash and used_at is null;
  if not found then
    return false;
  end if;
  update books set owner_id = p_owner, linked_at = now() where id = p_book;
  return true;
end;
$$;
revoke execute on function link_book_with_code(text, uuid, text) from public, anon, authenticated;
grant execute on function link_book_with_code(text, uuid, text) to service_role;

-- 写真・動画用の非公開バケット。読み書きはサーバーが発行する署名付きURL経由のみ。
insert into storage.buckets (id, name, public) values ('media', 'media', false);
insert into storage.buckets (id, name, public) values ('dishes', 'dishes', false);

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

-- 007
alter table owners add column remori_name text check (remori_name is null or char_length(remori_name) between 1 and 40);

-- 008 事前登録（予約の前に、メールアドレスだけ受け取る）
create table preregistrations (
  id uuid primary key default gen_random_uuid(),
  email text not null check (char_length(email) between 3 and 254),
  source text check (source is null or char_length(source) <= 40),
  consented_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create unique index preregistrations_email_key on preregistrations (lower(email));
alter table preregistrations enable row level security;

-- 2026-10-22 気づきと変化の仕組み（REMORIの底の「たとえ話」と、次の出来事に持っていく問い）。migrations/012_kizuki.sql・docs/inner-design/kizuki.md
create table kizuki_talks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references owners(id) on delete cascade,
  about_memory_id uuid references memories(id) on delete set null,
  seed jsonb not null,
  phase text not null default 'invite'
    check (phase in ('invite', 'metaphor', 'bridge', 'both', 'choice', 'done', 'declined')),
  state jsonb not null default '{}'::jsonb,
  messages jsonb not null default '[]'::jsonb,
  outcome jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ended_at timestamptz
);
create unique index kizuki_talks_about_key on kizuki_talks (about_memory_id) where about_memory_id is not null;
create index kizuki_talks_owner_idx on kizuki_talks (owner_id, created_at);
alter table kizuki_talks enable row level security;

create table carried_questions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references owners(id) on delete cascade,
  talk_id uuid references kizuki_talks(id) on delete set null,
  shape text not null,
  question text not null check (char_length(question) between 4 and 120),
  sides jsonb not null,
  own_words boolean not null default false,
  pair_order text check (pair_order in ('same', 'reversed')),
  created_at timestamptz not null default now(),
  asked_memory_id uuid references memories(id) on delete set null,
  answer text,
  leaning text check (leaning in ('a', 'b', 'both', 'neither', 'unclear')),
  answered_at timestamptz
);
create index carried_questions_owner_idx on carried_questions (owner_id, created_at);
create unique index carried_questions_talk_key on carried_questions (talk_id);
alter table carried_questions enable row level security;

-- 変化の候補（kizuki/changes.ts）への本人の答え。「違う」と答えた候補は、次のたとえ話の材料から外す。「合ってる」はホームで「確かめた変化」に
create table kizuki_reactions (
  owner_id uuid not null references owners(id) on delete cascade,
  key text not null check (char_length(key) <= 200),
  text text not null check (char_length(text) <= 300),
  reaction text not null check (reaction in ('yes', 'partly', 'no')),
  created_at timestamptz not null default now(),
  primary key (owner_id, key)
);
alter table kizuki_reactions enable row level security;

alter table owners add column self_name text check (self_name is null or char_length(self_name) between 1 and 40);
