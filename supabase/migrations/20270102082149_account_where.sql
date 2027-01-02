-- Supabase 對外的連線會拒絕沒有 WHERE 的 UPDATE，所以登入和換密碼原本都會失敗。
-- private.account 只有一筆（only_one 永遠是 true），加上條件不影響結果
create or replace function private.check_password(password text) returns text language plpgsql set search_path = '' as $$
declare a private.account;
begin
  select * into a from private.account for update;
  if a.locked_until > now() then return 'locked'; end if;
  if a.password_hash = extensions.crypt(check_password.password, a.password_hash) then
    update private.account set fails = 0, locked_until = null where only_one;
    return null;
  end if;
  update private.account set
    fails = case when a.fails + 1 >= 10 then 0 else a.fails + 1 end,
    locked_until = case when a.fails + 1 >= 10 then now() + interval '15 minutes' end
    where only_one;
  return 'wrong';
end $$;

create or replace function public.change_password(token text, old_password text, new_password text) returns json language plpgsql security definer set search_path = '' as $$
declare problem text;
begin
  perform private.need(change_password.token, 'session');
  if length(new_password) < 8 then return json_build_object('error', 'short'); end if;
  problem := private.check_password(old_password);
  if problem is not null then return json_build_object('error', problem); end if;
  update private.account set password_hash = extensions.crypt(new_password, extensions.gen_salt('bf', 10)) where only_one;
  delete from private.tokens t where t.kind = 'session' and t.hash <> private.hash(change_password.token);
  return json_build_object('ok', true);
end $$;
