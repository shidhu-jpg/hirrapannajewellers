-- Hira Panna Jewellers, Motihari: complete database setup.
-- Run once in Supabase -> SQL Editor. Safe to re-run: every statement is idempotent.
-- Use a project of its own: table names here are generic and would clash with another shop's data.

-- ---------------------------------------------------------------- tables
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table if not exists public.settings (
  id               integer primary key default 1 check (id = 1),
  shop_name        text not null default 'Hira Panna Jewellers',
  shop_name_hi     text not null default 'हीरा पन्ना ज्वेलर्स',
  phone            text,
  whatsapp         text check (whatsapp is null or whatsapp ~ '^[0-9]{10,15}$'),
  email            text,
  address          text,
  landmark         text,
  hours            text,
  maps_url         text,
  instagram_url    text,
  facebook_url     text,
  announcement     text,
  about            text,
  rate_24k         numeric(10,2) check (rate_24k > 0),      -- rupees per gram
  rate_22k         numeric(10,2) check (rate_22k > 0),
  rate_18k         numeric(10,2) check (rate_18k > 0),
  rate_14k         numeric(10,2) check (rate_14k > 0),
  rate_silver      numeric(10,2) check (rate_silver > 0),
  rates_updated_at timestamptz,
  gst_percent      numeric(4,2) not null default 3 check (gst_percent between 0 and 30),
  show_prices      boolean not null default true
);

create table if not exists public.categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(name) between 1 and 60),
  name_hi    text check (length(name_hi) <= 60),
  image      jsonb,                                         -- {"url": "...", "path": "..."}
  sort_order integer not null default 0,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  id             uuid primary key default gen_random_uuid(),
  category_id    uuid references public.categories (id) on delete set null,
  name           text not null check (length(name) between 1 and 120),
  code           text check (length(code) <= 40),
  description    text check (length(description) <= 2000),
  metal          text not null default 'Gold' check (metal in ('Gold','Silver','Diamond','Platinum','Other')),
  purity         text check (purity in ('24K','22K','18K','14K','Silver')),
  weight_g       numeric(9,3) check (weight_g > 0),
  making_percent numeric(5,2) not null default 0 check (making_percent between 0 and 100),
  stone_charge   numeric(12,2) not null default 0 check (stone_charge >= 0),
  fixed_price    numeric(12,2) check (fixed_price > 0),     -- overrides the weight x rate estimate
  images         jsonb not null default '[]'::jsonb check (jsonb_typeof(images) = 'array'),
  is_featured    boolean not null default false,
  is_new         boolean not null default false,
  is_bridal      boolean not null default false,
  is_hallmarked  boolean not null default false,
  in_stock       boolean not null default true,
  is_active      boolean not null default true,
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists products_category_idx on public.products (category_id);

create table if not exists public.offers (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (length(title) between 1 and 100),
  detail     text check (length(detail) <= 500),
  image      jsonb,
  starts_on  date,
  ends_on    date,
  is_active  boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

create table if not exists public.gallery (
  id         uuid primary key default gen_random_uuid(),
  image      jsonb not null,
  caption    text check (length(caption) <= 140),
  is_active  boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.enquiries (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) between 2 and 80),
  phone      text not null check (phone ~ '^[0-9+ -]{10,16}$'),
  message    text check (length(message) <= 1000),
  kind       text not null default 'general' check (kind in ('general','product','visit','custom')),
  visit_date date,
  items      text check (length(items) <= 1000),
  status     text not null default 'new' check (status in ('new','contacted','closed')),
  created_at timestamptz not null default now()
);
create index if not exists enquiries_created_idx on public.enquiries (created_at desc);

-- ---------------------------------------------------------------- functions
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists products_touch on public.products;
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

-- Basic spam brake on the public form: 5 enquiries per phone per hour, 60 per hour overall.
create or replace function public.limit_enquiries() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.enquiries
      where phone = new.phone and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from public.enquiries
         where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Too many enquiries. Please call the shop instead.';
  end if;
  return new;
end $$;

drop trigger if exists enquiries_limit on public.enquiries;
create trigger enquiries_limit before insert on public.enquiries
  for each row execute function public.limit_enquiries();

-- ---------------------------------------------------------------- access rules
alter table public.admins     enable row level security;
alter table public.settings   enable row level security;
alter table public.categories enable row level security;
alter table public.products   enable row level security;
alter table public.offers     enable row level security;
alter table public.gallery    enable row level security;
alter table public.enquiries  enable row level security;

drop policy if exists "own admin row" on public.admins;
create policy "own admin row" on public.admins for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "read settings" on public.settings;
create policy "read settings" on public.settings for select using (true);
drop policy if exists "admin settings" on public.settings;
create policy "admin settings" on public.settings for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

do $$
declare t text;
begin
  foreach t in array array['categories','products','offers','gallery'] loop
    execute format('drop policy if exists "read active" on public.%I', t);
    execute format('create policy "read active" on public.%I for select using (is_active or (select public.is_admin()))', t);
    execute format('drop policy if exists "admin write" on public.%I', t);
    execute format('create policy "admin write" on public.%I for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t);
  end loop;
end $$;

-- Visitors can send an enquiry but can never read one.
drop policy if exists "anyone can enquire" on public.enquiries;
create policy "anyone can enquire" on public.enquiries for insert to anon, authenticated with check (status = 'new');
drop policy if exists "admin enquiries" on public.enquiries;
create policy "admin enquiries" on public.enquiries for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

grant usage on schema public to anon, authenticated;
grant select on public.settings, public.categories, public.products, public.offers, public.gallery to anon, authenticated;
grant insert, update, delete on public.settings, public.categories, public.products, public.offers, public.gallery to authenticated;
revoke all on public.enquiries from anon;
grant insert (name, phone, message, kind, visit_date, items) on public.enquiries to anon;
grant select, insert, update, delete on public.enquiries to authenticated;
revoke all on public.admins from anon;
grant select on public.admins to authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------------------------------------------------------------- photo storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-images', 'shop-images', true, 5242880, array['image/webp','image/jpeg','image/png'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "shop images admin read" on storage.objects;
create policy "shop images admin read" on storage.objects for select to authenticated
  using (bucket_id = 'shop-images' and (select public.is_admin()));
drop policy if exists "shop images admin insert" on storage.objects;
create policy "shop images admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'shop-images' and (select public.is_admin()));
drop policy if exists "shop images admin update" on storage.objects;
create policy "shop images admin update" on storage.objects for update to authenticated
  using (bucket_id = 'shop-images' and (select public.is_admin()));
drop policy if exists "shop images admin delete" on storage.objects;
create policy "shop images admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'shop-images' and (select public.is_admin()));

-- ---------------------------------------------------------------- starting content
-- Shop details are from the Google Maps listing and the shop's own signboards.
-- Rates stay empty until the owner enters them. No products: the owner uploads real pieces.
insert into public.settings (id, phone, whatsapp, address, landmark, hours, maps_url)
values (1, '+91 97080 47000', '919708047000',
  'Tal, Netajee Subhash Colony, Balua, Motihari, Bihar 845401', 'Beside Pandey College',
  '9 AM to 8 PM', 'https://maps.app.goo.gl/UCnwdRSdHo9WEgc4A')
on conflict (id) do nothing;

insert into public.categories (name, name_hi, image, sort_order)
select v.name, v.name_hi, jsonb_build_object('url', v.url), v.sort_order
from (values
  ('Necklaces', 'हार',    'images/lt-s5.webp', 10),
  ('Earrings',  'झुमके',   'images/lt-e3.webp', 20),
  ('Rings',     'अंगूठी',   'images/lt-r5.webp', 30),
  ('Bangles',   'चूड़ी कंगन', 'images/lt-b5.webp', 40),
  ('Chains',    'चेन',     'images/lt-c2.webp', 50),
  ('Bridal',    'दुल्हन सेट', 'images/hero.webp', 60)
) as v(name, name_hi, url, sort_order)
where not exists (select 1 from public.categories);

-- ---------------------------------------------------------------- make the owner an admin
-- 1. Authentication -> Users -> Add user (email + password).
-- 2. Authentication -> Sign In / Providers -> turn OFF "Allow new users to sign up".
-- 3. Put that email below and run just this statement:
--
-- insert into public.admins (user_id) select id from auth.users where email = 'OWNER_EMAIL' on conflict do nothing;
