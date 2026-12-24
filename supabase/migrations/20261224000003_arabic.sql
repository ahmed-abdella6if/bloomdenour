-- Arabic beside English. The normal columns hold English; "ar" holds the Arabic
-- version of the same fields, for example {"name": "...", "description": "..."}.
-- Anything missing in Arabic falls back to the normal column.

alter table public.products add column ar jsonb not null default '{}' check (jsonb_typeof(ar) = 'object');
alter table public.bundles add column ar jsonb not null default '{}' check (jsonb_typeof(ar) = 'object');
alter table public.banners add column ar jsonb not null default '{}' check (jsonb_typeof(ar) = 'object');
alter table public.home_sections add column ar jsonb not null default '{}' check (jsonb_typeof(ar) = 'object');
alter table public.store_settings add column ar jsonb not null default '{}' check (jsonb_typeof(ar) = 'object');
alter table public.store_settings add column about text not null default '';

-- Views list their columns when created, so they are rebuilt to include "ar"
drop view public.bundle_details;
drop view public.product_details;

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
      'product_id', p.id, 'slug', p.slug, 'name', p.name, 'ar', p.ar, 'category', p.category, 'size_ml', p.size_ml,
      'price', p.price, 'image', p.images ->> 0, 'quantity', bi.quantity, 'is_active', p.is_active
    ) order by bi.sort) as items,
    sum(p.price * bi.quantity) as original_total,
    min(p.stock / bi.quantity) as max_sets,
    bool_or(not p.is_active) as has_inactive
  from public.bundle_items bi join public.product_details p on p.id = bi.product_id
  where bi.bundle_id = b.id) x;

revoke all on public.product_details, public.bundle_details from anon, authenticated;
grant select on public.product_details, public.bundle_details to authenticated;
grant select on public.product_details, public.bundle_details to service_role;

create or replace function public.get_catalog() returns jsonb
language sql stable security definer set search_path = ''
as $$
  with sold as (
    select product_id, sum(units) as units from (
      select i.product_id, i.quantity as units from public.order_items i join public.orders o on o.id = i.order_id
        where o.status <> 'cancelled' and i.kind = 'product'
      union all
      select c.product_id, c.quantity * i.quantity from public.order_item_components c
        join public.order_items i on i.id = c.order_item_id join public.orders o on o.id = i.order_id where o.status <> 'cancelled') x
    where product_id is not null group by 1),
  ranked as (
    select p.*, row_number() over (order by p.is_best_seller desc, coalesce(s.units, 0) desc, p.created_at) as rank,
      p.is_best_seller or s.units > 0 as sells
    from public.product_details p left join sold s on s.product_id = p.id where p.is_active)
  select jsonb_build_object(
    'products', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'name', name, 'description', description, 'ar', ar,
        'category', category, 'size_ml', size_ml, 'price', price, 'current_price', current_price, 'on_sale', on_sale,
        'discount_percent', discount_percent, 'sale_ends_at', case when on_sale then sale_ends_at end, 'stock', stock, 'images', images,
        'is_featured', is_featured, 'is_new', is_new, 'best_seller_rank', case when sells then rank end, 'created_at', created_at)
        order by created_at desc), '[]') from ranked),
    'bundles', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'name', name, 'description', description, 'ar', ar,
        'image_url', image_url, 'price', price, 'original_total', original_total, 'available', available, 'items', items,
        'is_featured', is_featured, 'ends_at', ends_at, 'created_at', created_at)
        order by created_at desc), '[]') from public.bundle_details where is_live and jsonb_array_length(items) > 0))
$$;

-- Adds the catalog ids, so the page can show the name in the visitor's language.
-- The name saved with the order is still returned and is used if the perfume is gone.
create or replace function public.get_order(p_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', o.id, 'order_number', o.order_number, 'status', o.status, 'created_at', o.created_at,
    'original_subtotal', o.original_subtotal, 'product_discount', o.product_discount, 'bundle_discount', o.bundle_discount,
    'subtotal', o.subtotal, 'coupon_code', o.coupon_code, 'coupon_discount', o.coupon_discount,
    'shipping_fee', o.shipping_fee, 'total', o.total,
    'items', (select jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'item_id', coalesce(i.product_id, i.bundle_id), 'name', i.name, 'image', i.image_url, 'category', i.category,
        'size_ml', i.size_ml, 'unit_price', i.unit_price, 'quantity', i.quantity, 'line_total', i.line_total,
        'components', (select coalesce(jsonb_agg(jsonb_build_object('product_id', c.product_id, 'name', c.name, 'category', c.category, 'size_ml', c.size_ml, 'quantity', c.quantity)), '[]')
          from public.order_item_components c where c.order_item_id = i.id)) order by i.sort)
      from public.order_items i where i.order_id = o.id))
  from public.orders o where o.id = p_id
$$;

-- If "ar" is not sent, the saved Arabic text is kept
create or replace function public.save_product(p jsonb) returns uuid
language plpgsql set search_path = ''
as $$
declare r public.products; v_id uuid := (p ->> 'id')::uuid; v_delta int := (p ->> 'stock')::int - coalesce((p ->> 'stock_was')::int, 0);
begin
  perform private.require_admin();
  r := jsonb_populate_record(null::public.products, p);
  if v_id is null then
    insert into public.products (slug, name, description, ar, category, size_ml, price, sale_price, sale_active, sale_starts_at, sale_ends_at,
      stock, is_active, is_featured, is_new, is_best_seller)
    values (r.slug, r.name, coalesce(r.description, ''), coalesce(r.ar, '{}'), r.category, r.size_ml, r.price, r.sale_price, r.sale_active, r.sale_starts_at, r.sale_ends_at,
      r.stock, r.is_active, r.is_featured, r.is_new, r.is_best_seller) returning id into v_id;
  else
    update public.products t set slug = r.slug, name = r.name, description = coalesce(r.description, ''), ar = coalesce(r.ar, t.ar), category = r.category, size_ml = r.size_ml,
      price = r.price, sale_price = r.sale_price, sale_active = r.sale_active, sale_starts_at = r.sale_starts_at, sale_ends_at = r.sale_ends_at,
      stock = greatest(0, t.stock + v_delta), is_active = r.is_active, is_featured = r.is_featured, is_new = r.is_new, is_best_seller = r.is_best_seller
    where id = v_id;
    if not found then raise exception 'This perfume no longer exists.' using errcode = 'P0001'; end if;
    delete from public.product_images where product_id = v_id;
  end if;
  insert into public.product_images (product_id, url, sort)
    select v_id, u.url, u.ord from jsonb_array_elements_text(coalesce(p -> 'images', '[]')) with ordinality as u(url, ord);
  return v_id;
end $$;

create or replace function public.save_bundle(p jsonb) returns uuid
language plpgsql set search_path = ''
as $$
declare r public.bundles; v_id uuid := (p ->> 'id')::uuid;
begin
  perform private.require_admin();
  if jsonb_array_length(coalesce(p -> 'items', '[]')) = 0 then raise exception 'Add at least one perfume to the bundle.' using errcode = 'P0001'; end if;
  r := jsonb_populate_record(null::public.bundles, p);
  if v_id is null then
    insert into public.bundles (slug, name, description, ar, image_url, price, stock, is_active, is_featured, starts_at, ends_at)
    values (r.slug, r.name, coalesce(r.description, ''), coalesce(r.ar, '{}'), r.image_url, r.price, r.stock, r.is_active, r.is_featured, r.starts_at, r.ends_at) returning id into v_id;
  else
    update public.bundles t set slug = r.slug, name = r.name, description = coalesce(r.description, ''), ar = coalesce(r.ar, t.ar), image_url = r.image_url, price = r.price,
      stock = case when r.stock is null then null
        when t.stock is null or p ->> 'stock_was' is null then r.stock
        else greatest(0, t.stock + r.stock - (p ->> 'stock_was')::int) end,
      is_active = r.is_active, is_featured = r.is_featured, starts_at = r.starts_at, ends_at = r.ends_at
    where id = v_id;
    if not found then raise exception 'This bundle no longer exists.' using errcode = 'P0001'; end if;
    delete from public.bundle_items where bundle_id = v_id;
  end if;
  insert into public.bundle_items (bundle_id, product_id, quantity, sort)
    select v_id, (e.item ->> 'product_id')::uuid, (e.item ->> 'quantity')::int, e.ord
    from jsonb_array_elements(p -> 'items') with ordinality as e(item, ord);
  return v_id;
end $$;

-- ---------------------------------------------------------------- Arabic for the starting texts
update public.home_sections h set ar = x.ar::jsonb from (values
  ('hero', '{"title": "دعي عطركِ يُزهر", "subtitle": "عطور نسائية بالحجم الكامل وبحجم السفر 30 مل.", "button_label": "تسوقي العطور"}'),
  ('featured', '{"title": "عطور مختارة"}'),
  ('categories', '{"title": "اختاري الحجم", "full_size_text": "زجاجة تليق بتسريحتكِ.", "travel_size_text": "30 مل، ترافقكِ أينما ذهبتِ."}'),
  ('best_sellers', '{"title": "الأكثر مبيعًا"}'),
  ('bundles', '{"title": "باقات العطور", "subtitle": "الحجم الكامل وحجم السفر معًا، بسعر واحد."}'),
  ('new_arrivals', '{"title": "وصل حديثًا"}'),
  ('offers', '{"title": "عروض خاصة"}'),
  ('story', '{"title": "Bloom de Nour", "subtitle": "ليس مجرد براند عطور جديد، بل هو امتداد لسنوات من الخبرة في عالم العطور. ولكن هذه المرة... لكِ أنتِ."}'),
  ('testimonials', '{"title": "آراء عميلاتنا"}'),
  ('social', '{"title": "تابعينا", "subtitle": "تجديننا على إنستجرام وفيسبوك."}'),
  ('newsletter', '{"title": "جديد عطورنا يصل إليكِ", "subtitle": "اتركي بريدكِ الإلكتروني وسنراسلكِ عند وصول عطر جديد."}')
) as x(key, ar) where h.key = x.key and h.ar = '{}';

-- The homepage story now uses the brand's own words, unless it was already edited
update public.home_sections set subtitle = 'Not just another new perfume brand, but the continuation of years of experience in the world of perfume. Only this time... it is for you.'
where key = 'story' and subtitle like 'Perfume for women, and only that.%';

update public.store_settings set
  about = 'For years, we were part of the perfume trade, one of the specialist perfume offices in the Egyptian market, with wide experience in trading original, copy and outlet perfumes.
Through our years in wholesale, we gained a real understanding of the market, its details and its needs, and of what people look for in a perfume: quality, lasting power and value.

That is where the idea of Bloom de Nour came from.
We decided to bring our experience from the world of wholesale straight to the customer, with a brand that specialises in perfume and brings together experience, quality and the right price, and a different way to shop built on our real knowledge of the market.

Bloom de Nour
is not just another new perfume brand,
but the continuation of years of experience in the world of perfume.
Only this time... it is for you.',
  ar = jsonb_build_object(
    'seo_description', 'عطور نسائية من Bloom de Nour، بالحجم الكامل وبحجم السفر 30 مل.',
    'about', 'لسنوات، كنا جزءًا من عالم تجارة العطور، وواحدًا من مكاتب العطور المتخصصة في السوق المصري، بخبرة واسعة في تجارة العطور الأوريجنال، والكوبي، والأوتليت.
وخلال سنوات عملنا في مجال الجملة، اكتسبنا معرفة حقيقية بالسوق، وتفاصيله، واحتياجاته، وما يبحث عنه المستهلك في العطر من جودة، وثبات، وقيمة.

ومن هنا جاءت فكرة Bloom de Nour.
قررنا أن ننقل خبرتنا من عالم الجملة إلى المستهلك مباشرة، لنقدم له براندًا متخصصًا في العطور، يجمع بين الخبرة، والجودة، والسعر المناسب، ويمنحه تجربة شراء مختلفة مبنية على معرفتنا الحقيقية بالسوق.

Bloom de Nour
ليس مجرد براند عطور جديد،
بل هو امتداد لسنوات من الخبرة في عالم العطور.
ولكن هذه المرة... لكِ أنتِ.')
where id = 1 and ar = '{}';
