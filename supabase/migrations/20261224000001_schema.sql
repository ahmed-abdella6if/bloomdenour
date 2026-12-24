-- Bloom de Nour: tables, views, security
-- Visitors never touch tables directly. They only call the functions granted in
-- the next migration. Admins reach tables through Row Level Security.

create schema if not exists private;
revoke all on schema private from public;

create type public.product_category as enum ('full_size', 'travel_size');
create type public.order_status as enum ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled');
create type public.coupon_type as enum ('percent', 'fixed');
create type public.coupon_scope as enum ('any', 'products_only', 'bundles_only');

-- ---------------------------------------------------------------- admins
create table public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create function private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.admin_users where user_id = (select auth.uid())) $$;

create function private.touch() returns trigger
language plpgsql set search_path = ''
as $$ begin new.updated_at = now(); return new; end $$;

-- ---------------------------------------------------------------- store
create table public.store_settings (
  id int primary key default 1 check (id = 1),
  store_name text not null,
  tagline text not null default '',
  logo_url text,
  seo_description text not null default '',
  announcement text not null default '',
  email text not null default '',
  phone text not null default '',
  whatsapp text not null default '',
  address text not null default '',
  instagram_url text not null default '',
  facebook_url text not null default '',
  tiktok_url text not null default '',
  currency text not null default 'EGP',
  -- null means the fee is agreed with the customer when the order is confirmed
  shipping_fee numeric(10,2) check (shipping_fee >= 0),
  free_shipping_min numeric(10,2) check (free_shipping_min > 0),
  checkout_note text not null default '',
  low_stock_threshold int not null default 5 check (low_stock_threshold >= 0),
  orders_open boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.home_sections (
  key text primary key,
  title text not null default '',
  subtitle text not null default '',
  is_enabled boolean not null default true,
  sort int not null default 0,
  content jsonb not null default '{}'
);

create table public.banners (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null default '',
  image_url text,
  link_label text not null default '',
  link_url text not null default '',
  is_active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create table public.testimonials (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  quote text not null,
  is_published boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table public.social_posts (
  id uuid primary key default gen_random_uuid(),
  image_url text not null,
  link_url text not null default '',
  caption text not null default '',
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- catalog
create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug <> ''),
  name text not null check (name <> ''),
  description text not null default '',
  category public.product_category not null,
  size_ml int check (size_ml > 0),
  price numeric(10,2) not null check (price > 0),
  sale_price numeric(10,2) check (sale_price > 0),
  sale_active boolean not null default false,
  sale_starts_at timestamptz,
  sale_ends_at timestamptz,
  stock int not null default 0 check (stock >= 0),
  is_active boolean not null default true,
  is_featured boolean not null default false,
  is_new boolean not null default false,
  is_best_seller boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (category <> 'travel_size' or size_ml = 30),
  check (sale_price is null or sale_price < price),
  check (not sale_active or sale_price is not null),
  check (sale_ends_at is null or sale_starts_at is null or sale_ends_at > sale_starts_at)
);
create trigger touch before update on public.products for each row execute function private.touch();

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  url text not null,
  sort int not null default 0
);
create index on public.product_images (product_id, sort);

create table public.bundles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug <> ''),
  name text not null check (name <> ''),
  description text not null default '',
  image_url text,
  price numeric(10,2) not null check (price > 0),
  -- null means limited only by the stock of the perfumes inside
  stock int check (stock >= 0),
  is_active boolean not null default true,
  is_featured boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create trigger touch before update on public.bundles for each row execute function private.touch();

create table public.bundle_items (
  bundle_id uuid not null references public.bundles (id) on delete cascade,
  -- a perfume cannot be deleted while a bundle still contains it
  product_id uuid not null references public.products (id) on delete restrict,
  quantity int not null check (quantity between 1 and 99),
  sort int not null default 0,
  primary key (bundle_id, product_id)
);
create index on public.bundle_items (product_id);

-- ---------------------------------------------------------------- coupons
create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(code) and code ~ '^[A-Z0-9_-]{2,40}$'),
  type public.coupon_type not null,
  value numeric(10,2) not null check (value > 0),
  min_order numeric(10,2) not null default 0 check (min_order >= 0),
  max_discount numeric(10,2) check (max_discount > 0),
  starts_at timestamptz,
  expires_at timestamptz,
  usage_limit int check (usage_limit > 0),
  per_customer_limit int check (per_customer_limit > 0),
  used_count int not null default 0 check (used_count >= 0),
  is_active boolean not null default true,
  scope public.coupon_scope not null default 'any',
  categories public.product_category[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (type <> 'percent' or value <= 100)
);
create trigger touch before update on public.coupons for each row execute function private.touch();

create table public.coupon_products (
  coupon_id uuid references public.coupons (id) on delete cascade,
  product_id uuid references public.products (id) on delete restrict,
  primary key (coupon_id, product_id)
);
create index on public.coupon_products (product_id);
create table public.coupon_bundles (
  coupon_id uuid references public.coupons (id) on delete cascade,
  bundle_id uuid references public.bundles (id) on delete restrict,
  primary key (coupon_id, bundle_id)
);
create index on public.coupon_bundles (bundle_id);

-- ---------------------------------------------------------------- orders
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique,
  name text not null,
  whatsapp text not null default '',
  city text not null default '',
  address text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create sequence public.order_number_seq start 1001;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default 'BDN-' || nextval('public.order_number_seq'),
  idempotency_key uuid not null unique,
  customer_id uuid not null references public.customers (id) on delete restrict,
  status public.order_status not null default 'pending',
  customer_name text not null,
  phone text not null,
  whatsapp text not null default '',
  city text not null,
  address text not null,
  notes text not null default '',
  original_subtotal numeric(12,2) not null,
  product_discount numeric(12,2) not null default 0,
  bundle_discount numeric(12,2) not null default 0,
  subtotal numeric(12,2) not null,
  coupon_id uuid references public.coupons (id) on delete set null,
  coupon_code text,
  coupon_discount numeric(12,2) not null default 0,
  shipping_fee numeric(10,2),
  total numeric(12,2) not null check (total >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.orders (created_at desc);
create index on public.orders (customer_id);
create index on public.orders (status);
create index on public.orders (coupon_id);
create trigger touch before update on public.orders for each row execute function private.touch();

-- Names, sizes and prices are copied here so later catalog edits never change an old order.
create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  kind text not null check (kind in ('product', 'bundle')),
  product_id uuid references public.products (id) on delete set null,
  bundle_id uuid references public.bundles (id) on delete set null,
  name text not null,
  image_url text,
  category public.product_category,
  size_ml int,
  unit_original_price numeric(10,2) not null,
  unit_price numeric(10,2) not null,
  quantity int not null check (quantity > 0),
  line_total numeric(12,2) not null,
  sort int not null default 0
);
create index on public.order_items (order_id);
create index on public.order_items (product_id);
create index on public.order_items (bundle_id);

create table public.order_item_components (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.order_items (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  name text not null,
  category public.product_category not null,
  size_ml int,
  unit_price numeric(10,2) not null,
  quantity int not null check (quantity > 0) -- per single bundle
);
create index on public.order_item_components (order_item_id);
create index on public.order_item_components (product_id);

create table public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  status public.order_status not null,
  created_at timestamptz not null default now()
);
create index on public.order_status_history (order_id);

create table public.order_notes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  body text not null check (body <> ''),
  created_at timestamptz not null default now()
);
create index on public.order_notes (order_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  order_number text not null,
  customer_name text not null,
  total numeric(12,2) not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (created_at desc);
create index on public.notifications (order_id);

-- ---------------------------------------------------------------- views
-- security_invoker: whoever reads the view is still subject to table security.
create view public.product_details with (security_invoker = true) as
select p.*,
  s.on_sale,
  case when s.on_sale then p.sale_price else p.price end as current_price,
  case when s.on_sale then round((p.price - p.sale_price) / p.price * 100)::int else 0 end as discount_percent,
  coalesce((select jsonb_agg(i.url order by i.sort) from public.product_images i where i.product_id = p.id), '[]') as images
from public.products p
cross join lateral (select p.sale_active and p.sale_price is not null
  and (p.sale_starts_at is null or p.sale_starts_at <= now())
  and (p.sale_ends_at is null or p.sale_ends_at > now()) as on_sale) s;

create view public.bundle_details with (security_invoker = true) as
select b.*,
  coalesce(x.items, '[]') as items,
  coalesce(x.original_total, 0) as original_total,
  l.is_live,
  case when not l.is_live or x.items is null or x.has_inactive then 0
    else least(coalesce(b.stock, x.max_sets), x.max_sets) end as available
from public.bundles b
cross join lateral (select b.is_active
  and (b.starts_at is null or b.starts_at <= now())
  and (b.ends_at is null or b.ends_at > now()) as is_live) l
cross join lateral (
  select jsonb_agg(jsonb_build_object(
      'product_id', p.id, 'slug', p.slug, 'name', p.name, 'category', p.category, 'size_ml', p.size_ml,
      'price', p.price, 'image', p.images ->> 0, 'quantity', bi.quantity, 'is_active', p.is_active
    ) order by bi.sort) as items,
    sum(p.price * bi.quantity) as original_total,
    min(p.stock / bi.quantity) as max_sets,
    bool_or(not p.is_active) as has_inactive
  from public.bundle_items bi join public.product_details p on p.id = bi.product_id
  where bi.bundle_id = b.id) x;

create view public.coupon_details with (security_invoker = true) as
select c.*,
  array(select product_id from public.coupon_products where coupon_id = c.id) as product_ids,
  array(select bundle_id from public.coupon_bundles where coupon_id = c.id) as bundle_ids,
  (select coalesce(sum(o.coupon_discount), 0) from public.orders o where o.coupon_id = c.id and o.status <> 'cancelled') as total_discounted
from public.coupons c;

create view public.customer_stats with (security_invoker = true) as
select c.*,
  count(o.id)::int as order_count,
  coalesce(sum(o.total) filter (where o.status <> 'cancelled'), 0) as total_spent,
  max(o.created_at) as last_order_at
from public.customers c left join public.orders o on o.customer_id = c.id
group by c.id;

-- ---------------------------------------------------------------- security
-- Supabase may grant broad defaults on new objects, so start from nothing.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

do $$ declare t text; begin
  -- admins can fully manage these
  foreach t in array array['store_settings','home_sections','banners','testimonials','social_posts','newsletter_subscribers',
    'products','product_images','bundles','bundle_items','coupons','coupon_products','coupon_bundles','order_notes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "admins manage" on public.%I for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
  -- order records are read-only here; changes go through functions
  foreach t in array array['admin_users','customers','orders','order_items','order_item_components','order_status_history','notifications'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "admins read" on public.%I for select to authenticated using ((select private.is_admin()))', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
create policy "admins mark read" on public.notifications for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
grant update (read_at) on public.notifications to authenticated;
grant select on public.product_details, public.bundle_details, public.coupon_details, public.customer_stats to authenticated;

-- ---------------------------------------------------------------- realtime
alter publication supabase_realtime add table public.notifications, public.orders;

-- ---------------------------------------------------------------- image storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;
create policy "admins read media" on storage.objects for select to authenticated
  using (bucket_id = 'media' and (select private.is_admin()));
create policy "admins add media" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (select private.is_admin()));
create policy "admins change media" on storage.objects for update to authenticated
  using (bucket_id = 'media' and (select private.is_admin()));
create policy "admins delete media" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (select private.is_admin()));
