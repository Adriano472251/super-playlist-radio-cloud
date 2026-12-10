drop policy if exists "station members read playlists" on public.playlists;
drop policy if exists "station admins create playlists" on public.playlists;
drop policy if exists "station admins update playlists" on public.playlists;
drop policy if exists "station admins delete playlists" on public.playlists;
create policy pdcloud_playlists_read_station on public.playlists for select to authenticated using (
  exists(select 1 from public.stations s where s.id=playlists.station_id and s.owner_id=(select auth.uid()))
  or exists(select 1 from public.station_members sm where sm.station_id=playlists.station_id and sm.user_id=(select auth.uid()))
);
create policy pdcloud_playlists_insert_station on public.playlists for insert to authenticated with check (
  exists(select 1 from public.stations s where s.id=playlists.station_id and s.owner_id=(select auth.uid()))
  or exists(select 1 from public.station_members sm where sm.station_id=playlists.station_id and sm.user_id=(select auth.uid()) and sm.role in ('owner','admin'))
);
create policy pdcloud_playlists_update_station on public.playlists for update to authenticated
using (exists(select 1 from public.stations s where s.id=playlists.station_id and s.owner_id=(select auth.uid())) or exists(select 1 from public.station_members sm where sm.station_id=playlists.station_id and sm.user_id=(select auth.uid()) and sm.role in ('owner','admin')))
with check (exists(select 1 from public.stations s where s.id=playlists.station_id and s.owner_id=(select auth.uid())) or exists(select 1 from public.station_members sm where sm.station_id=playlists.station_id and sm.user_id=(select auth.uid()) and sm.role in ('owner','admin')));
create policy pdcloud_playlists_delete_station on public.playlists for delete to authenticated using (
  exists(select 1 from public.stations s where s.id=playlists.station_id and s.owner_id=(select auth.uid()))
  or exists(select 1 from public.station_members sm where sm.station_id=playlists.station_id and sm.user_id=(select auth.uid()) and sm.role in ('owner','admin'))
);
drop policy if exists "station members read playlist items" on public.playlist_items;
drop policy if exists "station admins add playlist items" on public.playlist_items;
drop policy if exists "station admins update playlist items" on public.playlist_items;
drop policy if exists "station admins delete playlist items" on public.playlist_items;
create policy pdcloud_playlist_items_read_station on public.playlist_items for select to authenticated using (
  exists(select 1 from public.playlists p join public.stations s on s.id=p.station_id where p.id=playlist_items.playlist_id and s.owner_id=(select auth.uid()))
  or exists(select 1 from public.playlists p join public.station_members sm on sm.station_id=p.station_id where p.id=playlist_items.playlist_id and sm.user_id=(select auth.uid()))
);
create policy pdcloud_playlist_items_insert_station on public.playlist_items for insert to authenticated with check (
  exists(select 1 from public.playlists p join public.stations s on s.id=p.station_id where p.id=playlist_items.playlist_id and s.owner_id=(select auth.uid()))
  or exists(select 1 from public.playlists p join public.station_members sm on sm.station_id=p.station_id where p.id=playlist_items.playlist_id and sm.user_id=(select auth.uid()) and sm.role in ('owner','admin'))
);
create policy pdcloud_playlist_items_update_station on public.playlist_items for update to authenticated
using (exists(select 1 from public.playlists p join public.stations s on s.id=p.station_id where p.id=playlist_items.playlist_id and s.owner_id=(select auth.uid())) or exists(select 1 from public.playlists p join public.station_members sm on sm.station_id=p.station_id where p.id=playlist_items.playlist_id and sm.user_id=(select auth.uid()) and sm.role in ('owner','admin')))
with check (exists(select 1 from public.playlists p join public.stations s on s.id=p.station_id where p.id=playlist_items.playlist_id and s.owner_id=(select auth.uid())) or exists(select 1 from public.playlists p join public.station_members sm on sm.station_id=p.station_id where p.id=playlist_items.playlist_id and sm.user_id=(select auth.uid()) and sm.role in ('owner','admin')));
create policy pdcloud_playlist_items_delete_station on public.playlist_items for delete to authenticated using (
  exists(select 1 from public.playlists p join public.stations s on s.id=p.station_id where p.id=playlist_items.playlist_id and s.owner_id=(select auth.uid()))
  or exists(select 1 from public.playlists p join public.station_members sm on sm.station_id=p.station_id where p.id=playlist_items.playlist_id and sm.user_id=(select auth.uid()) and sm.role in ('owner','admin'))
);
drop policy if exists pdcloud_station_owner_read on public.stations;
create policy pdcloud_station_owner_read on public.stations for select to authenticated using(owner_id=(select auth.uid()));
drop policy if exists "station members read cloud audio" on storage.objects;
drop policy if exists "station admins upload cloud audio" on storage.objects;
drop policy if exists "station admins update cloud audio" on storage.objects;
drop policy if exists "station admins delete cloud audio" on storage.objects;
create policy pdcloud_cloud_audio_read on storage.objects for select to authenticated using(bucket_id='cloud-audio' and (
  exists(select 1 from public.stations s where s.id::text=(storage.foldername(name))[1] and s.owner_id=(select auth.uid()))
  or exists(select 1 from public.station_members sm where sm.station_id::text=(storage.foldername(name))[1] and sm.user_id=(select auth.uid()))
));
create policy pdcloud_cloud_audio_upload on storage.objects for insert to authenticated with check(bucket_id='cloud-audio' and (
  exists(select 1 from public.stations s where s.id::text=(storage.foldername(name))[1] and s.owner_id=(select auth.uid()))
  or exists(select 1 from public.station_members sm where sm.station_id::text=(storage.foldername(name))[1] and sm.user_id=(select auth.uid()) and sm.role in ('owner','admin'))
));
create policy pdcloud_cloud_audio_update on storage.objects for update to authenticated
using(bucket_id='cloud-audio' and (exists(select 1 from public.stations s where s.id::text=(storage.foldername(name))[1] and s.owner_id=(select auth.uid())) or exists(select 1 from public.station_members sm where sm.station_id::text=(storage.foldername(name))[1] and sm.user_id=(select auth.uid()) and sm.role in ('owner','admin'))))
with check(bucket_id='cloud-audio' and (exists(select 1 from public.stations s where s.id::text=(storage.foldername(name))[1] and s.owner_id=(select auth.uid())) or exists(select 1 from public.station_members sm where sm.station_id::text=(storage.foldername(name))[1] and sm.user_id=(select auth.uid()) and sm.role in ('owner','admin'))));
create policy pdcloud_cloud_audio_delete on storage.objects for delete to authenticated using(bucket_id='cloud-audio' and (
  exists(select 1 from public.stations s where s.id::text=(storage.foldername(name))[1] and s.owner_id=(select auth.uid()))
  or exists(select 1 from public.station_members sm where sm.station_id::text=(storage.foldername(name))[1] and sm.user_id=(select auth.uid()) and sm.role in ('owner','admin'))
));
