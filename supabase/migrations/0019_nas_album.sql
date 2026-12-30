-- 使用者不要手機行事曆：整個拿掉，之前給出去的網址跟著失效
drop function public.calendar_feed(text);
drop function public.calendar_link(uuid);
drop table private.calendar_links;

-- 共用相簿也可以放在綠聯 NAS（UGREENlink 的分享連結）
alter table public.trips drop constraint trips_album_check;
alter table public.trips add constraint trips_album_check
  check (album ~ '^https://(photos\.app\.goo\.gl|photos\.google\.com|(www\.|share\.)?icloud\.com|(www\.)?ug\.link)/[!-~]+$' and length(album) <= 400);
