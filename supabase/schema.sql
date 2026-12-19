-- ============================================================================
-- SINERGIS Tegal — Skema Supabase (PostgreSQL) + Row Level Security
--
-- Peran:   visitor = anon (tanpa login) · user = akun terdaftar · admin = BAPPERIDA
-- Desain:  kolom kunci (id, status, pemilik, dsb.) untuk RLS & filter, sedangkan
--          rekaman lengkap aplikasi disimpan di kolom `data` (JSONB) sehingga
--          perubahan field di aplikasi tidak memerlukan migrasi skema.
-- Foto:    foto/lampiran memakai Link Google Drive / URL gambar (base64 ditolak trigger).
-- ============================================================================

create schema if not exists private;
grant usage on schema private to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Profil & peran
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  role text not null default 'user' check (role in ('user', 'admin')),
  opd_unit text not null default '',
  is_blocked boolean not null default false,
  created_at timestamptz not null default now()
);

-- Email dipisah agar tidak terbaca publik (profil publik hanya nama & peran).
create table if not exists public.profile_contacts (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default ''
);

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin' and not p.is_blocked
  );
$$;
revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to anon, authenticated;

-- Pendaftar baru selalu berperan 'user'. Admin hanya dapat ditetapkan lewat SQL.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name, role)
  values (new.id, coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(new.email, '@', 1)), 'user')
  on conflict (id) do nothing;
  insert into public.profile_contacts (id, email) values (new.id, coalesce(new.email, ''))
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function private.handle_new_user() from public;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- Data aplikasi
-- ---------------------------------------------------------------------------
create table if not exists public.categories (
  id text primary key,
  position integer not null default 0,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.clusters (
  id text primary key,
  position integer not null default 0,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.spatial_objects (
  id text primary key,
  name text not null default '',
  type text not null default 'point' check (type in ('point', 'line', 'polygon', 'circle')),
  category_id text,
  verification_status text not null default 'pending'
    check (verification_status in ('verified', 'pending', 'rejected')),
  user_id text,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_spatial_objects_status on public.spatial_objects (verification_status);
create index if not exists idx_spatial_objects_user on public.spatial_objects (user_id);
create index if not exists idx_spatial_objects_category on public.spatial_objects (category_id);
create index if not exists idx_spatial_objects_updated on public.spatial_objects (updated_at desc);

create table if not exists public.development_plans (
  id text primary key,
  status text not null default 'usulan_warga',
  moderation_status text not null default 'pending',
  visibility text not null default 'public',
  is_citizen_origin boolean not null default false,
  tracking_code text,
  supports integer not null default 0,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_dev_plans_status on public.development_plans (status);
create index if not exists idx_dev_plans_tracking on public.development_plans (tracking_code);
create index if not exists idx_dev_plans_updated on public.development_plans (updated_at desc);
create index if not exists idx_dev_plans_pending_created on public.development_plans (created_at desc) where moderation_status = 'pending';

-- Nomor HP & email penginput usulan dipisah agar hanya dapat dibaca Admin BAPPERIDA.
create table if not exists public.development_plan_contacts (
  plan_id text primary key references public.development_plans (id) on delete cascade,
  pengusul_hp text not null default '',
  submitted_by_email text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.activities (
  id text primary key,
  user_id text,
  time timestamptz not null default now(),
  data jsonb not null
);
create index if not exists idx_activities_time on public.activities (time desc);

-- Koleksi lain: thematic_topics, ssk_data, cctv_cameras, ipb_indicators,
-- ipb_params, dev_plan_priority_weights
create table if not exists public.app_collections (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Trigger pengaman (dijalankan sebagai definer agar tidak bergantung RLS)
-- ---------------------------------------------------------------------------
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.touch_updated_at() from public;

drop trigger if exists categories_touch_updated_at on public.categories;
create trigger categories_touch_updated_at
  before update on public.categories
  for each row execute function private.touch_updated_at();

drop trigger if exists clusters_touch_updated_at on public.clusters;
create trigger clusters_touch_updated_at
  before update on public.clusters
  for each row execute function private.touch_updated_at();

drop trigger if exists collections_touch_updated_at on public.app_collections;
create trigger collections_touch_updated_at
  before update on public.app_collections
  for each row execute function private.touch_updated_at();

create or replace function private.spatial_objects_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.data::text ~* 'data:image/' then
    raise exception 'Foto harus berupa link Google Drive atau URL gambar (bukan unggahan base64).';
  end if;
  if octet_length(new.data::text) > 32768 then
    raise exception 'Ukuran data objek melebihi batas 32 KB.';
  end if;

  if not private.is_admin()
     and coalesce(current_setting('role', true), 'none') in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.verification_status := 'pending';
      new.user_id := (select auth.uid())::text;
    else
      new.verification_status := old.verification_status;
      new.user_id := old.user_id;
    end if;
    new.data := new.data || jsonb_build_object(
      'verification_status', new.verification_status,
      'user_id', new.user_id
    );
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.spatial_objects_guard() from public;

drop trigger if exists spatial_objects_guard on public.spatial_objects;
create trigger spatial_objects_guard
  before insert or update on public.spatial_objects
  for each row execute function private.spatial_objects_guard();

create or replace function private.dev_plans_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_year text;
  v_prefix text;
  v_channel text;
  v_next integer;
  v_recent_pending integer;
  v_total_pending integer;
  v_hp text;
  v_email text;
  v_has_contact boolean;
begin
  if new.data::text ~* 'data:image/' then
    raise exception 'Foto harus berupa link Google Drive atau URL gambar (bukan unggahan base64).';
  end if;
  if octet_length(new.data::text) > 32768 then
    raise exception 'Ukuran data rencana/usulan melebihi batas 32 KB.';
  end if;
  if length(coalesce(new.data ->> 'deskripsi', '')) > 2000 then
    raise exception 'Uraian deskripsi maksimal 2.000 karakter.';
  end if;

  v_has_contact := (new.data ? 'pengusul_hp') or (new.data ? 'submitted_by_email');
  v_hp := trim(coalesce(new.data ->> 'pengusul_hp', ''));
  v_email := trim(coalesce(new.data ->> 'submitted_by_email', ''));
  if length(v_hp) > 30 then
    raise exception 'Nomor HP / WhatsApp pengusul maksimal 30 karakter.';
  end if;
  if v_hp <> '' and length(regexp_replace(v_hp, '[^0-9]', '', 'g')) < 8 then
    raise exception 'Nomor HP / WhatsApp pengusul minimal 8 digit angka.';
  end if;

  v_channel := case
    when coalesce(new.data ->> 'proposal_channel', 'warga') = 'reses_pokir' then 'reses_pokir'
    else 'warga'
  end;

  if tg_op = 'INSERT'
     and not private.is_admin()
     and coalesce(current_setting('role', true), 'none') in ('anon', 'authenticated') then
    if v_channel = 'reses_pokir' then
      if coalesce(current_setting('role', true), 'none') <> 'authenticated'
         or (select auth.uid()) is null
         or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then
        raise exception 'Usulan Reses / Pokir DPRD mewajibkan login akun terlebih dahulu.';
      end if;
      if length(trim(coalesce(new.data ->> 'dewan_nama', ''))) < 2 then
        raise exception 'Nama Anggota Dewan pengampu Reses / Pokir wajib diisi.';
      end if;
      if length(coalesce(new.data ->> 'dewan_nama', '')) > 160 then
        raise exception 'Nama Anggota Dewan maksimal 160 karakter.';
      end if;
      if length(regexp_replace(v_hp, '[^0-9]', '', 'g')) < 8 then
        raise exception 'Nomor HP / WhatsApp pengusul wajib diisi untuk Reses / Pokir DPRD (minimal 8 digit).';
      end if;
    end if;

    select count(*) into v_recent_pending
      from public.development_plans
     where moderation_status = 'pending'
       and created_at > now() - interval '1 hour';
    if v_recent_pending >= 30 then
      raise exception 'Batas pengiriman usulan sementara tercapai (maks 30/jam). Silakan coba lagi nanti.';
    end if;

    select count(*) into v_total_pending
      from public.development_plans
     where moderation_status = 'pending';
    if v_total_pending >= 200 then
      raise exception 'Antrean moderasi usulan sedang penuh (maks 200). Silakan coba lagi nanti.';
    end if;

    -- Usulan warga & Reses/Pokir selalu masuk antrean moderasi.
    new.status := 'usulan_warga';
    new.moderation_status := 'pending';
    new.visibility := 'public';
    new.is_citizen_origin := true;
    new.supports := 1;
    new.data := new.data || jsonb_build_object(
      'status', 'usulan_warga',
      'moderation_status', 'pending',
      'visibility', 'public',
      'is_citizen_origin', true,
      'supports', 1,
      'proposal_channel', v_channel
    );
    if (select auth.uid()) is not null then
      new.data := new.data || jsonb_build_object('submitted_by_user_id', (select auth.uid())::text);
      if v_email = '' then
        select coalesce(pc.email, '') into v_email
          from public.profile_contacts pc
         where pc.id = (select auth.uid());
        if v_email <> '' then
          v_has_contact := true;
        end if;
      end if;
    end if;
  end if;

  -- Kode lacak unik: PKR-YYYY-NNN untuk Reses/Pokir, USL-YYYY-NNN untuk Usulan Warga.
  v_prefix := case when v_channel = 'reses_pokir' then 'PKR' else 'USL' end;
  if new.is_citizen_origin and (
    coalesce(new.tracking_code, '') = ''
    or left(new.tracking_code, 4) <> v_prefix || '-'
    or exists (
      select 1 from public.development_plans d
      where d.tracking_code = new.tracking_code and d.id <> new.id
    )
  ) then
    v_year := coalesce(
      substring(new.tracking_code from '^' || v_prefix || '-(\d{4})-'),
      to_char(now(), 'YYYY')
    );
    select coalesce(max(substring(d.tracking_code from '-(\d+)$')::integer), 0) + 1
      into v_next
      from public.development_plans d
     where d.tracking_code like v_prefix || '-' || v_year || '-%';
    new.tracking_code := v_prefix || '-' || v_year || '-' || lpad(v_next::text, 3, '0');
    new.data := new.data || jsonb_build_object('tracking_code', new.tracking_code);
  end if;

  -- Simpan kontak pengusul di GUC lokal transaksi & hapus dari data JSONB publik.
  perform set_config('sinergi.has_pending_contact', case when v_has_contact then '1' else '0' end, true);
  perform set_config('sinergi.pending_plan_hp', coalesce(v_hp, ''), true);
  perform set_config('sinergi.pending_plan_email', coalesce(v_email, ''), true);
  new.data := new.data - 'pengusul_hp' - 'submitted_by_email';

  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.dev_plans_guard() from public;

drop trigger if exists dev_plans_guard on public.development_plans;
create trigger dev_plans_guard
  before insert or update on public.development_plans
  for each row execute function private.dev_plans_guard();

create or replace function private.dev_plans_save_contact()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hp text;
  v_email text;
begin
  if coalesce(current_setting('sinergi.has_pending_contact', true), '0') = '1' then
    v_hp := trim(coalesce(current_setting('sinergi.pending_plan_hp', true), ''));
    v_email := trim(coalesce(current_setting('sinergi.pending_plan_email', true), ''));
    if v_hp <> '' or v_email <> '' then
      insert into public.development_plan_contacts (plan_id, pengusul_hp, submitted_by_email, updated_at)
      values (new.id, v_hp, v_email, now())
      on conflict (plan_id) do update
        set pengusul_hp = excluded.pengusul_hp,
            submitted_by_email = case
              when excluded.submitted_by_email <> '' then excluded.submitted_by_email
              else public.development_plan_contacts.submitted_by_email
            end,
            updated_at = now();
    elsif private.is_admin() then
      delete from public.development_plan_contacts where plan_id = new.id;
    end if;
    perform set_config('sinergi.has_pending_contact', '0', true);
  end if;
  return null;
end;
$$;
revoke all on function private.dev_plans_save_contact() from public;

drop trigger if exists dev_plans_save_contact on public.development_plans;
create trigger dev_plans_save_contact
  after insert or update on public.development_plans
  for each row execute function private.dev_plans_save_contact();

create or replace function private.activities_before_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if octet_length(new.data::text) > 8192 then
    raise exception 'Ukuran log aktivitas melebihi batas 8 KB.';
  end if;
  return new;
end;
$$;
revoke all on function private.activities_before_guard() from public;

drop trigger if exists activities_before_guard on public.activities;
create trigger activities_before_guard
  before insert or update on public.activities
  for each row execute function private.activities_before_guard();

create or replace function private.activities_after_prune()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.activities) > 1000 then
    delete from public.activities
     where id in (
       select id from public.activities
        order by time desc, id desc
       offset 1000
     );
  end if;
  return null;
end;
$$;
revoke all on function private.activities_after_prune() from public;

drop trigger if exists activities_after_prune on public.activities;
create trigger activities_after_prune
  after insert on public.activities
  for each statement execute function private.activities_after_prune();

-- ---------------------------------------------------------------------------
-- RPC publik & monitor hemat egress
-- ---------------------------------------------------------------------------
create or replace function public.support_plan(p_id text, p_delta integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_supports integer;
begin
  if p_delta not in (-1, 1) then
    raise exception 'delta tidak valid';
  end if;
  update public.development_plans
     set supports = greatest(0, supports + p_delta),
         data = jsonb_set(data, '{supports}', to_jsonb(greatest(0, supports + p_delta))),
         updated_at = now()
   where id = p_id and moderation_status = 'approved' and visibility = 'public'
  returning supports into v_supports;
  return v_supports;
end;
$$;
revoke all on function public.support_plan(text, integer) from public;
grant execute on function public.support_plan(text, integer) to anon, authenticated;

create or replace function public.add_plan_feedback(p_id text, p_feedback jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry jsonb;
  v_raw_photo text;
  v_photo_url text := '';
  v_existing jsonb;
begin
  if coalesce(trim(p_feedback ->> 'message'), '') = '' then
    raise exception 'pesan wajib diisi';
  end if;

  v_raw_photo := trim(coalesce(p_feedback ->> 'photo_url', ''));
  if v_raw_photo ~* 'data:image/' then
    raise exception 'Foto lampiran harus berupa link Google Drive atau URL gambar (bukan base64).';
  end if;
  if v_raw_photo ~* '^https?://' and length(v_raw_photo) <= 500 then
    v_photo_url := v_raw_photo;
  end if;

  select data -> 'feedbacks' into v_existing
    from public.development_plans
   where id = p_id and moderation_status = 'approved' and visibility = 'public';

  if jsonb_array_length(coalesce(v_existing, '[]'::jsonb)) >= 200 then
    raise exception 'Jumlah masukan untuk usulan ini telah mencapai batas maksimal (200).';
  end if;

  v_entry := jsonb_build_object(
    'id', coalesce(nullif(p_feedback ->> 'id', ''), gen_random_uuid()::text),
    'author', left(coalesce(nullif(trim(p_feedback ->> 'author'), ''), 'Warga'), 80),
    'category', left(coalesce(nullif(p_feedback ->> 'category', ''), 'Saran'), 40),
    'message', left(trim(p_feedback ->> 'message'), 2000),
    'photo_url', v_photo_url,
    'status', 'pending',
    'created_at', to_char(now(), 'YYYY-MM-DD')
  );
  update public.development_plans
     set data = jsonb_set(data, '{feedbacks}', coalesce(data -> 'feedbacks', '[]'::jsonb) || v_entry),
         updated_at = now()
   where id = p_id and moderation_status = 'approved' and visibility = 'public';
end;
$$;
revoke all on function public.add_plan_feedback(text, jsonb) from public;
grant execute on function public.add_plan_feedback(text, jsonb) to anon, authenticated;

create or replace function public.get_sync_meta()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_is_admin boolean := private.is_admin();
  v_uid text := (select auth.uid())::text;
  v_cat jsonb;
  v_clu jsonb;
  v_col jsonb;
  v_prof jsonb;
  v_so jsonb;
  v_dp jsonb;
begin
  select jsonb_build_object('count', count(*), 'max_updated_at', max(updated_at)) into v_cat from public.categories;
  select jsonb_build_object('count', count(*), 'max_updated_at', max(updated_at)) into v_clu from public.clusters;
  select jsonb_build_object('count', count(*), 'max_updated_at', max(updated_at)) into v_col from public.app_collections;
  select jsonb_build_object('count', count(*), 'max_created_at', max(created_at)) into v_prof from public.profiles;

  select jsonb_build_object('count', count(*), 'max_updated_at', max(updated_at))
    into v_so
    from public.spatial_objects
   where v_is_admin
      or verification_status = 'verified'
      or (v_uid is not null and user_id = v_uid);

  select jsonb_build_object('count', count(*), 'max_updated_at', max(updated_at))
    into v_dp
    from public.development_plans
   where v_is_admin
      or (moderation_status = 'approved' and visibility = 'public');

  return jsonb_build_object(
    'server_time', now(),
    'is_admin', v_is_admin,
    'categories', v_cat,
    'clusters', v_clu,
    'app_collections', v_col,
    'profiles', v_prof,
    'spatial_objects', v_so,
    'development_plans', v_dp
  );
end;
$$;
revoke all on function public.get_sync_meta() from public;
grant execute on function public.get_sync_meta() to anon, authenticated;

create or replace function public.get_db_storage_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tables jsonb;
  v_public_bytes bigint;
begin
  if not private.is_admin() then
    raise exception 'Akses ditolak: khusus Admin.';
  end if;

  select
    coalesce(sum(pg_catalog.pg_total_relation_size(relid)), 0),
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'table_name', relname,
          'row_count', n_live_tup,
          'total_bytes', pg_catalog.pg_total_relation_size(relid)
        )
        order by pg_catalog.pg_total_relation_size(relid) desc
      ),
      '[]'::jsonb
    )
    into v_public_bytes, v_tables
    from pg_catalog.pg_stat_user_tables
   where schemaname = 'public';

  return jsonb_build_object(
    'limit_bytes', 524288000,
    'db_total_bytes', pg_catalog.pg_database_size(pg_catalog.current_database()),
    'public_tables_bytes', v_public_bytes,
    'tables', v_tables
  );
end;
$$;
revoke all on function public.get_db_storage_stats() from public;
grant execute on function public.get_db_storage_stats() to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.profile_contacts enable row level security;
alter table public.categories enable row level security;
alter table public.clusters enable row level security;
alter table public.spatial_objects enable row level security;
alter table public.development_plans enable row level security;
alter table public.development_plan_contacts enable row level security;
alter table public.activities enable row level security;
alter table public.app_collections enable row level security;

-- profiles
drop policy if exists "profiles read all" on public.profiles;
create policy "profiles read all" on public.profiles for select to anon, authenticated using (true);
drop policy if exists "profiles admin update" on public.profiles;
create policy "profiles admin update" on public.profiles for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

drop policy if exists "contacts read own or admin" on public.profile_contacts;
create policy "contacts read own or admin" on public.profile_contacts for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

-- categories
drop policy if exists "categories read" on public.categories;
create policy "categories read" on public.categories for select to anon, authenticated using (true);
drop policy if exists "categories insert authenticated" on public.categories;
create policy "categories insert authenticated" on public.categories for insert to authenticated with check (true);
drop policy if exists "categories admin update" on public.categories;
create policy "categories admin update" on public.categories for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "categories admin delete" on public.categories;
create policy "categories admin delete" on public.categories for delete to authenticated
  using ((select private.is_admin()));

-- clusters
drop policy if exists "clusters read" on public.clusters;
create policy "clusters read" on public.clusters for select to anon, authenticated using (true);
drop policy if exists "clusters admin write" on public.clusters;
create policy "clusters admin write" on public.clusters for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- spatial_objects
drop policy if exists "spatial read" on public.spatial_objects;
create policy "spatial read" on public.spatial_objects for select to anon, authenticated
  using (
    verification_status = 'verified'
    or user_id = (select auth.uid())::text
    or (select private.is_admin())
  );
drop policy if exists "spatial insert" on public.spatial_objects;
create policy "spatial insert" on public.spatial_objects for insert to authenticated
  with check (user_id = (select auth.uid())::text or (select private.is_admin()));
drop policy if exists "spatial update" on public.spatial_objects;
create policy "spatial update" on public.spatial_objects for update to authenticated
  using (user_id = (select auth.uid())::text or (select private.is_admin()))
  with check (user_id = (select auth.uid())::text or (select private.is_admin()));
drop policy if exists "spatial delete" on public.spatial_objects;
create policy "spatial delete" on public.spatial_objects for delete to authenticated
  using (user_id = (select auth.uid())::text or (select private.is_admin()));

-- development_plans
drop policy if exists "plans read public approved" on public.development_plans;
create policy "plans read public approved" on public.development_plans for select to anon, authenticated
  using ((moderation_status = 'approved' and visibility = 'public') or (select private.is_admin()));
drop policy if exists "plans insert citizen" on public.development_plans;
create policy "plans insert citizen" on public.development_plans for insert to anon, authenticated
  with check (true); -- dipaksa menjadi usulan 'pending' oleh trigger dev_plans_guard
drop policy if exists "plans admin update" on public.development_plans;
create policy "plans admin update" on public.development_plans for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists "plans admin delete" on public.development_plans;
create policy "plans admin delete" on public.development_plans for delete to authenticated
  using ((select private.is_admin()));

-- development_plan_contacts (privat khusus Admin BAPPERIDA)
drop policy if exists "plan contacts admin all" on public.development_plan_contacts;
create policy "plan contacts admin all" on public.development_plan_contacts
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- activities
drop policy if exists "activities admin read" on public.activities;
create policy "activities admin read" on public.activities for select to authenticated
  using ((select private.is_admin()));
drop policy if exists "activities insert own" on public.activities;
create policy "activities insert own" on public.activities for insert to authenticated
  with check (user_id = (select auth.uid())::text or (select private.is_admin()));

-- app_collections
drop policy if exists "collections read" on public.app_collections;
create policy "collections read" on public.app_collections for select to anon, authenticated using (true);
drop policy if exists "collections admin write" on public.app_collections;
create policy "collections admin write" on public.app_collections for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- Hak akses Data API (RLS tetap membatasi baris)
-- ---------------------------------------------------------------------------
grant select on public.profiles, public.categories, public.clusters,
  public.spatial_objects, public.development_plans, public.app_collections to anon;
grant insert on public.development_plans to anon;

grant select on public.profile_contacts, public.activities to authenticated;
grant select, insert, update, delete on public.profiles, public.categories, public.clusters,
  public.spatial_objects, public.development_plans, public.development_plan_contacts, public.app_collections to authenticated;
grant insert on public.activities to authenticated;
