-- Community gallery database and Storage setup.
-- Review before running: this makes gallery entries readable and allows anyone
-- with the public frontend key to add entries and upload images.

create table if not exists public.gallery_items (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 500),
  image_path text not null unique,
  created_at timestamptz not null default now()
);

alter table public.gallery_items enable row level security;
grant select, insert on public.gallery_items to anon, authenticated;

do $gallery_policies$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'gallery_items'
      and policyname = 'gallery_public_read'
  ) then
    create policy gallery_public_read
      on public.gallery_items for select
      to anon, authenticated
      using (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'gallery_items'
      and policyname = 'gallery_public_insert'
  ) then
    create policy gallery_public_insert
      on public.gallery_items for insert
      to anon, authenticated
      with check (
        char_length(btrim(name)) between 1 and 80
        and char_length(description) <= 500
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'gallery_public_read'
  ) then
    create policy gallery_public_read
      on storage.objects for select
      to anon, authenticated
      using (bucket_id = 'gallery');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'gallery_public_upload'
  ) then
    create policy gallery_public_upload
      on storage.objects for insert
      to anon, authenticated
      with check (bucket_id = 'gallery');
  end if;
end;
$gallery_policies$;

-- This creates the bucket if needed and sets it public with the page's 5 MiB
-- limit and accepted image types. Public means anyone can view its images.
insert into storage.buckets
  (id, name, public, file_size_limit, allowed_mime_types)
values
  ('gallery', 'gallery', true, 5242880,
   array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
