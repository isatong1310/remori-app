-- 2026-10-03 フィギュア版（1体＝1つの思い出）から、持ち主 → 本 → ページ の構造へ組み替える。
-- Supabase の SQL Editor に貼り付けて1回だけ実行する。
-- 既存の思い出はテスト用なので消す（Storage に残ったファイルは害がないので放置でよい）。
-- この SQL の古い版（端末の合鍵で見分ける版）を流したあとでも、そのまま流してよい。

delete from memories;
drop table if exists figures cascade;
drop table if exists pages cascade;
drop table if exists books cascade;
drop table if exists owner_devices cascade;
drop table if exists owners cascade;
alter table memories drop column if exists figure_id;
alter table memories drop column if exists page_id;
alter table memories drop column if exists owner_id;

-- 持ち主。アカウント（Supabase Auth、メールのワンタイムコード）1つにつき1行。
create table owners (
  id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- 本（セット）。出荷前に作り、商品の底のシールのコードを入れたアカウントのものになる。
create table books (
  id text primary key,
  label text,                                            -- 管理用メモ（例: "試作-01"）
  set_kind text not null default 'travel' check (set_kind in ('travel')),
  owner_id uuid references owners(id),                   -- null = まだ誰のものでもない
  link_code_hash text not null unique,                   -- 底のシールに書くコードのハッシュ（1回つないだら使えない）
  linked_at timestamptz,
  created_at timestamptz not null default now()
);

-- ページ。NFCには /p/{id} のURLを書き込む。1ページ = 1つの旅。
create table pages (
  id text primary key,                                   -- 推測されにくい12文字のランダム英数字
  book_id text not null references books(id) on delete cascade,
  position integer not null,
  created_at timestamptz not null default now(),
  unique (book_id, position)
);

alter table memories add column page_id text not null unique references pages(id);
alter table memories add column owner_id uuid not null references owners(id);

create index on books (owner_id);
create index on memories (owner_id, end_date);

alter table owners enable row level security;
alter table books enable row level security;
alter table pages enable row level security;
