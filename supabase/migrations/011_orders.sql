-- 2026-10-17 予約（前払い）の注文（docs/reservation.md）。Stripeの決済が済んだ知らせ（webhook）を受けて、サーバーが1行入れる。
-- 同じ決済の知らせが2回来ても1行だけ（stripe_session_id が重複しない）。カードの番号は持たない（Stripeだけが持つ）。
-- notified_at：支払いを受けたら送る通知（特定商取引法13条）のメールを送った時刻。状態（status）とメールの送った印は分けて持つ（10/17 Codexの見直し②）。
-- 予約の記録は税金の法律で決められた期間保管する（個人情報の扱い）。読み書きはサーバーだけ（RLSは有効・ポリシーなし）。
create table orders (
  id uuid primary key default gen_random_uuid(),
  stripe_session_id text not null unique,
  stripe_payment_intent text,
  email text not null check (char_length(email) between 3 and 254),
  name text not null check (char_length(name) between 1 and 200),
  postal_code text not null check (char_length(postal_code) between 1 and 20),
  address text not null check (char_length(address) between 1 and 500),
  phone text check (phone is null or char_length(phone) <= 40),
  product text not null check (char_length(product) <= 40),
  price_yen integer not null check (price_yen > 0),
  quantity integer not null default 1 check (quantity > 0),
  status text not null default 'paid' check (status in ('paid', 'canceled', 'shipped')),
  paid_at timestamptz not null,
  -- 買った時点の約束（あとで設定を変えても、通知とキャンセルのきまりは買った時のもの）
  ship_by text not null check (char_length(ship_by) <= 40),
  policy_version text not null check (char_length(policy_version) <= 40),
  -- 13条の通知を文字のメールで受け取る同意（同意の言葉の版は reservation-terms.ts の NOTICE_CONSENT）
  notice_consent_at timestamptz not null,
  -- 通知を送ろうとした時刻と、送れた時刻（23時間をこえて送れていなければ、自動では送らず社長が確かめる）
  notice_attempted_at timestamptz,
  notified_at timestamptz,
  cancel_notified_at timestamptz,
  ship_notified_at timestamptz,
  refund_status text check (refund_status is null or refund_status in ('refunded', 'failed')),
  shipped_at timestamptz,
  tracking_number text check (tracking_number is null or char_length(tracking_number) <= 40),
  canceled_at timestamptz,
  -- 受付を閉じたあとに届いた支払い（閉じる前に開いた決済画面から）。最初に注文を記録したときに決め、社長に知らせた時刻を残す（10/21 Codexの見直し）
  paid_while_closed boolean not null default false,
  -- 社長に知らせようとした時刻と、知らせた時刻（23時間をこえて知らせた印がなければ、自動では送らず一覧で確かめる・通知と同じ）
  closed_alert_attempted_at timestamptz,
  closed_alerted_at timestamptz,
  created_at timestamptz not null default now()
);

create index orders_status_idx on orders (product, status);
create index orders_payment_intent_idx on orders (stripe_payment_intent);

alter table orders enable row level security;
