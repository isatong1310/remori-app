-- 2026-10-13 底のシールのコードを、どの本にも使える1回きりの合言葉にする。
-- これまではコードが1冊の本に結びついていて、梱包でREMORI（コード）と本（ページ）の組み合わせをまちがえると、その人は本をつなげなかった。
-- これからは、まだ使っていないコードなら、どの本（REMORIつきのセットの本）にも使える。
-- 社長がSupabaseのSQL Editorに貼って実行する。2回実行しても壊れない。
-- books.link_code_hash は、新しいコードが動くまでの間、古いコードが使うので残す（次のデータベース変更で消す）。
begin;

create table if not exists link_codes (
  code_hash text primary key,
  label text,
  used_at timestamptz,
  used_by uuid references owners(id),
  used_for_book text references books(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table link_codes enable row level security;

create table if not exists link_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  ok boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists link_attempts_user_id_created_at_idx on link_attempts (user_id, created_at);
alter table link_attempts enable row level security;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'books' and column_name = 'needs_code'
  ) then
    alter table books add column needs_code boolean not null default true;
    update books set needs_code = (link_code_hash is not null);
  end if;
end $$;

insert into link_codes (code_hash, label, used_at, used_by, used_for_book, created_at)
  select link_code_hash, label, linked_at, owner_id, case when owner_id is null then null else id end, created_at
  from books where link_code_hash is not null
  on conflict (code_hash) do nothing;

create or replace function link_book_with_code(p_book text, p_owner uuid, p_hash text) returns boolean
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

commit;
