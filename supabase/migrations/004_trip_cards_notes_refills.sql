-- 2026-10-05 旅が積もるほど深まる振り返りのための記録と、買い足しページ・2冊目の本。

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

-- 買い足しページ：出荷時はどの本にも属さない（book_id・position が空）。持ち主がタッチすると、空きのある本に加わる。
alter table pages alter column book_id drop not null;
alter table pages alter column position drop not null;
alter table pages add constraint pages_book_position_together check ((book_id is null) = (position is null));

-- 2冊目の本（本だけの商品）：REMORIのコードがないので link_code_hash は空。ログインした持ち主がタッチすると、その人の本になる。
alter table books alter column link_code_hash drop not null;

alter table trip_cards enable row level security;
alter table owner_notes enable row level security;
