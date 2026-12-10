create or replace function public.pdcloud_enforce_media_limits()
returns trigger language plpgsql set search_path='' as $$
declare v_station_id uuid; v_count integer; v_limit integer;
begin
  if tg_table_name='pdcloud_station_music' then
    perform pg_advisory_xact_lock(hashtextextended(new.station_id::text,0));
    select count(*) into v_count from public.pdcloud_station_music where station_id=new.station_id;
    if v_count>=1000 then raise exception 'Esta emissora já atingiu o limite de 1.000 músicas selecionadas.'; end if;
    return new;
  end if;
  if new.media_type not in ('jingle','commercial') then return new; end if;
  select station_id into v_station_id from public.playlists where id=new.playlist_id;
  v_limit:=case when new.media_type='jingle' then 30 else 100 end;
  perform pg_advisory_xact_lock(hashtextextended(v_station_id::text||':'||new.media_type,0));
  select count(*) into v_count from public.playlist_items pi join public.playlists p on p.id=pi.playlist_id where p.station_id=v_station_id and pi.media_type=new.media_type;
  if v_count>=v_limit then raise exception 'Limite da emissora para % atingido: % arquivos.',new.media_type,v_limit; end if;
  return new;
end; $$;
drop trigger if exists pdcloud_station_music_limit on public.pdcloud_station_music;
create trigger pdcloud_station_music_limit before insert on public.pdcloud_station_music for each row execute function public.pdcloud_enforce_media_limits();
drop trigger if exists pdcloud_private_media_limit on public.playlist_items;
create trigger pdcloud_private_media_limit before insert on public.playlist_items for each row execute function public.pdcloud_enforce_media_limits();
