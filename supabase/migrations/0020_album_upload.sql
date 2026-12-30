-- 綠聯的分享連結只能看，家人要加照片得用另一條「邀請朋友上傳」的連結
alter table public.trips add column upload text check (upload ~ '^https://(www\.)?ug\.link/[!-~]+$' and length(upload) <= 400);

-- 和 0014 一樣，在原本的內容上換字；找不到要換的地方就停下來
create function private.patch_function(p_name regprocedure, p_from text, p_to text) returns void
language plpgsql set search_path = '' as $$
declare v text := pg_catalog.pg_get_functiondef(p_name);
begin
  if (length(v) - length(replace(v, p_from, ''))) / length(p_from) <> 1 then raise exception 'cannot patch %', p_name; end if;
  execute replace(v, p_from, p_to);
end $$;

select private.patch_function('public.get_trip(uuid)', $$'album', coalesce(t.album, ''),$$, $$'album', coalesce(t.album, ''), 'upload', coalesce(t.upload, ''),$$);
select private.patch_function('private.restore_backup(date,uuid)', 'album = excluded.album,', 'album = excluded.album, upload = excluded.upload,');
select private.patch_function('private.edit_trip(uuid,jsonb)', $$'country', 'album']$$, $$'country', 'album', 'upload']$$);
select private.patch_function('private.edit_trip(uuid,jsonb)', $$'album', coalesce(v.album, ''));$$, $$'album', coalesce(v.album, ''), 'upload', coalesce(v.upload, ''));$$);
select private.patch_function('private.edit_trip(uuid,jsonb)', $$'album', coalesce(v.album, '')), v_patch);$$, $$'album', coalesce(v.album, ''), 'upload', coalesce(v.upload, '')), v_patch);$$);
select private.patch_function('private.edit_trip(uuid,jsonb)', $$  if v_patch ? 'tz' then
    v.tz$$, $$  if v_patch ? 'upload' then v.upload := nullif(btrim(v_patch ->> 'upload'), ''); end if;
  if v_patch ? 'tz' then
    v.tz$$);
select private.patch_function('private.edit_trip(uuid,jsonb)', 'album = v.album where', 'album = v.album, upload = v.upload where');

drop function private.patch_function(regprocedure, text, text);
