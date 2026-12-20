-- 2段階ログイン（パスワード＋メールのコード、Google・Appleのあとにパスワード）。依頼1026_03・PR #77（Codex）。社長 10/26「二段階認証としてコードを使った方がいい」
-- サーバーを新しくする前に、SupabaseのSQL Editorで1回だけ実行する。これがないと新しいサーバーではログインが止まる（503）。
-- 元に戻すとき：drop trigger if exists remori_password_guard on auth.users;（サーバーも前の版に戻すこと）

begin;
create schema if not exists remori_auth;
revoke all on schema remori_auth from public, anon, authenticated;
create table if not exists remori_auth.limits (
  key text primary key, count integer not null, expires timestamptz not null
);
create table if not exists remori_auth.consumed (
  nonce uuid primary key, expires timestamptz not null
);
alter table remori_auth.limits enable row level security;
alter table remori_auth.consumed enable row level security;
revoke all on all tables in schema remori_auth from public, anon, authenticated;

create or replace function remori_auth.guard_password() returns trigger
language plpgsql security definer set search_path = '' as $$
declare final_meta jsonb;
begin
  if new.encrypted_password is not distinct from old.encrypted_password
     and new.email is not distinct from old.email then return null; end if;
  select raw_app_meta_data into final_meta from auth.users where id = new.id;
  if not found then return null; end if;
  if nullif(final_meta->>'remori_password_version', '') is null
     or final_meta->>'remori_password_version' is not distinct from old.raw_app_meta_data->>'remori_password_version'
     or final_meta->>'remori_previous_password_version' is distinct from coalesce(old.raw_app_meta_data->>'remori_password_version', 'none') then
    raise exception 'Use the REMORI password recovery flow' using errcode = '42501';
  end if;
  return null;
end $$;
revoke all on function remori_auth.guard_password() from public, anon, authenticated;
drop trigger if exists remori_password_guard on auth.users;
create constraint trigger remori_password_guard after update on auth.users
  deferrable initially deferred for each row execute function remori_auth.guard_password();

create or replace function public.remori_auth_ready() returns boolean
language sql security definer set search_path = '' as $$
  select exists(select 1 from pg_catalog.pg_trigger
    where tgrelid = 'auth.users'::regclass and tgname = 'remori_password_guard'
      and tgenabled = 'O' and tgdeferrable and tginitdeferred
      and tgfoid = 'remori_auth.guard_password()'::regprocedure);
$$;
create or replace function public.remori_auth_state(p_uid uuid, p_sid uuid) returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object(
    'ready', public.remori_auth_ready(),
    'active', u.deleted_at is null and (u.banned_until is null or u.banned_until <= now()) and exists(select 1 from auth.sessions s where s.id = p_sid and s.user_id = p_uid and (s.not_after is null or s.not_after > now())),
    'email', u.email,
    'version', u.raw_app_meta_data->>'remori_password_version',
    'hasAssets', exists(select 1 from public.books b where b.owner_id = p_uid)
       or exists(select 1 from public.remoris r where r.owner_id = p_uid)
  ) from auth.users u where u.id = p_uid;
$$;
create or replace function public.remori_auth_limit(p_key text, p_limit integer, p_seconds integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare used integer;
begin
  if length(p_key) <> 64 or p_limit < 1 or p_limit > 100 or p_seconds < 1 or p_seconds > 3600 then return false; end if;
  delete from remori_auth.limits where expires < now() - interval '1 hour';
  insert into remori_auth.limits as l (key, count, expires) values (p_key, 1, now() + make_interval(secs => p_seconds))
  on conflict (key) do update set
    count = case when l.expires <= now() then 1 else least(l.count + 1, 101) end,
    expires = case when l.expires <= now() then now() + make_interval(secs => p_seconds) else l.expires end
  returning count into used;
  return used <= p_limit;
end $$;
create or replace function public.remori_auth_consume(p_nonce uuid, p_expires timestamptz) returns boolean
language plpgsql security definer set search_path = '' as $$
declare rows integer;
begin
  if p_expires <= now() or p_expires > now() + interval '11 minutes' then return false; end if;
  delete from remori_auth.consumed where expires < now() - interval '1 hour';
  insert into remori_auth.consumed values (p_nonce, p_expires) on conflict do nothing;
  get diagnostics rows = row_count;
  return rows = 1;
end $$;
revoke all on function public.remori_auth_ready(), public.remori_auth_state(uuid,uuid), public.remori_auth_limit(text,integer,integer), public.remori_auth_consume(uuid,timestamptz) from public, anon, authenticated;
grant execute on function public.remori_auth_ready(), public.remori_auth_state(uuid,uuid), public.remori_auth_limit(text,integer,integer), public.remori_auth_consume(uuid,timestamptz) to service_role;
commit;
