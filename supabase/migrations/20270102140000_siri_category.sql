-- Siri 聽到的行程沒有適合的分類時，可以加一類。只能加，不能改或刪別的設定
-- base 是預設的設定，從來沒改過設定時才會用到
create function public.add_category(token text, category jsonb, base jsonb) returns json language plpgsql security definer set search_path = '' as $$
declare list jsonb;
begin
  perform private.need(add_category.token, 'siri');
  if coalesce(category ->> 'id', '') !~ '^[a-z0-9]{1,16}$' or length(btrim(coalesce(category ->> 'name', ''))) not between 1 and 8 then
    raise sqlstate 'PT400' using message = 'bad category';
  end if;
  insert into private.prefs (data) values (base) on conflict (only_one) do nothing;
  select p.data -> 'categories' into list from private.prefs p for update;
  -- 同時說了兩次，或已經滿了，就不再加
  if jsonb_array_length(list) < 12 and not exists (select 1 from jsonb_array_elements(list) c where c ->> 'id' = category ->> 'id' or c ->> 'name' = btrim(category ->> 'name')) then
    update private.prefs p set data = jsonb_set(p.data, '{categories}',
      list || jsonb_build_object('id', category ->> 'id', 'name', btrim(category ->> 'name'), 'color', category ->> 'color')) where p.only_one
      returning p.data -> 'categories' into list;
  end if;
  return list;
end $$;
revoke execute on function public.add_category(text, jsonb, jsonb) from public, authenticated;
grant execute on function public.add_category(text, jsonb, jsonb) to anon;
