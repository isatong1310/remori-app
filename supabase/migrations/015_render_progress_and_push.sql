-- 015：動画を作っている間の進み具合（依頼1031_07）と、できたときの通知（依頼1031_09）
-- 社長 10/31「旅行の動画を作ってる時にどんくらいで終わるのか」「終わったら通知をするとか言ったらもっと楽だと思う、ユーザーは」

-- 書き出しの進み具合（0〜1）。係が書き出しの途中で更新する。null＝まだ分からない
alter table render_jobs add column if not exists progress real
  check (progress is null or (progress >= 0 and progress <= 1));
-- できたことを持ち主に知らせた時刻。null＝まだ知らせていない（同じ動画で2回知らせない）
alter table render_jobs add column if not exists notified_at timestamptz;

-- 通知の宛先（Expo の通知の宛先）。持ち主ごとに端末の数だけ。アカウントを消すと一緒に消える
create table if not exists push_tokens (
  token text primary key,
  owner_id uuid not null references owners(id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_owner on push_tokens(owner_id);
alter table push_tokens enable row level security;
