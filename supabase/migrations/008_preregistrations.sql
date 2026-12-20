-- 2026-10-08 事前登録（予約の前に、メールアドレスだけ受け取る）。SNSから来た人の受け皿。
-- 同じアドレスは1回だけ（大文字・小文字は区別しない）。どこから来たか（source）は、SNSのリンクに付ける目印。
-- 案内メールを送ってよいという同意を受けた時刻を残す。読み書きはサーバーだけ（RLSは有効・ポリシーなし）。
create table preregistrations (
  id uuid primary key default gen_random_uuid(),
  email text not null check (char_length(email) between 3 and 254),
  source text check (source is null or char_length(source) <= 40),
  consented_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create unique index preregistrations_email_key on preregistrations (lower(email));

alter table preregistrations enable row level security;
