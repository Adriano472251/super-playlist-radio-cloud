create table if not exists public.pdcloud_shared_music (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  genre text not null check (genre in ('Gospel','Sertanejo','Funk','Pagode','Samba','Forró','Arrocha','Axé','Pop Nacional','Pop Internacional','Rock Nacional','Rock Internacional','MPB','Gaúcha/Regional','Eletrônica','Dance','Hip-Hop/Rap','Reggae','Brega','Flashback')),
  storage_path text not null unique,
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  uploaded_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists pdcloud_shared_music_genre_idx on public.pdcloud_shared_music (genre,title);
create table if not exists public.pdcloud_station_music (
  station_id uuid not null references public.stations(id) on delete cascade,
  music_id uuid not null references public.pdcloud_shared_music(id) on delete cascade,
  added_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (station_id,music_id)
);
create index if not exists pdcloud_station_music_music_idx on public.pdcloud_station_music (music_id);
alter table public.pdcloud_shared_music enable row level security;
alter table public.pdcloud_station_music enable row level security;
drop policy if exists pdcloud_shared_music_read on public.pdcloud_shared_music;
create policy pdcloud_shared_music_read on public.pdcloud_shared_music for select to authenticated using (true);
drop policy if exists pdcloud_shared_music_upload on public.pdcloud_shared_music;
create policy pdcloud_shared_music_upload on public.pdcloud_shared_music for insert to authenticated with check (uploaded_by=(select auth.uid()));
drop policy if exists pdcloud_shared_music_update_own on public.pdcloud_shared_music;
create policy pdcloud_shared_music_update_own on public.pdcloud_shared_music for update to authenticated using (uploaded_by=(select auth.uid())) with check (uploaded_by=(select auth.uid()));
drop policy if exists pdcloud_shared_music_delete_own on public.pdcloud_shared_music;
create policy pdcloud_shared_music_delete_own on public.pdcloud_shared_music for delete to authenticated using (uploaded_by=(select auth.uid()));
drop policy if exists pdcloud_station_music_read on public.pdcloud_station_music;
create policy pdcloud_station_music_read on public.pdcloud_station_music for select to authenticated using (
  exists(select 1 from public.stations s where s.id=station_id and s.owner_id=(select auth.uid()))
  or exists(select 1 from public.station_members sm where sm.station_id=station_id and sm.user_id=(select auth.uid()))
);
drop policy if exists pdcloud_station_music_add on public.pdcloud_station_music;
create policy pdcloud_station_music_add on public.pdcloud_station_music for insert to authenticated with check (
  added_by=(select auth.uid()) and (
    exists(select 1 from public.stations s where s.id=station_id and s.owner_id=(select auth.uid()))
    or exists(select 1 from public.station_members sm where sm.station_id=station_id and sm.user_id=(select auth.uid()))
  )
);
drop policy if exists pdcloud_station_music_remove on public.pdcloud_station_music;
create policy pdcloud_station_music_remove on public.pdcloud_station_music for delete to authenticated using (
  exists(select 1 from public.stations s where s.id=station_id and s.owner_id=(select auth.uid()))
  or exists(select 1 from public.station_members sm where sm.station_id=station_id and sm.user_id=(select auth.uid()))
);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('shared-music','shared-music',false,104857600,array['audio/mpeg','audio/wav','audio/ogg','audio/mp4','audio/aac','audio/flac','audio/x-flac'])
on conflict(id) do nothing;
drop policy if exists pdcloud_shared_music_storage_read on storage.objects;
create policy pdcloud_shared_music_storage_read on storage.objects for select to authenticated using(bucket_id='shared-music');
drop policy if exists pdcloud_shared_music_storage_upload on storage.objects;
create policy pdcloud_shared_music_storage_upload on storage.objects for insert to authenticated with check(bucket_id='shared-music' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists pdcloud_shared_music_storage_delete_own on storage.objects;
create policy pdcloud_shared_music_storage_delete_own on storage.objects for delete to authenticated using(bucket_id='shared-music' and (storage.foldername(name))[1]=(select auth.uid())::text);
