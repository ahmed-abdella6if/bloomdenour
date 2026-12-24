-- Bloom de Nour: business logic
-- private.price_cart is the ONLY place where money is calculated. The cart page,
-- checkout and order creation all use it, so they can never disagree.

-- Accepts 010..., +20 10..., 0020..., and Arabic digits. Returns 01XXXXXXXXX or null.
create function private.normalize_phone(p text) returns text
language sql immutable set search_path = ''
as $$
  select case when d ~ '^01[0125][0-9]{8}$' then d end
  from (select regexp_replace(regexp_replace(translate(coalesce(p, ''), '٠١٢٣٤٥٦٧٨٩', '0123456789'), '[^0-9]', '', 'g'), '^(0020|20)0?1', '01') as d) x
$$;

create function private.price_cart(p_items jsonb, p_coupon text default null, p_phone text default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_line record;
  v_p public.product_details;
  v_b public.bundle_details;
  v_c public.coupon_details;
  v_s public.store_settings;
  v_needs jsonb;
  v_need int;
  v_max int;
  v_issue text;
  v_unit numeric;
  v_orig numeric;
  v_match boolean;
  v_lines jsonb := '[]';
  v_ok boolean := true;
  v_original numeric := 0;
  v_subtotal numeric := 0;
  v_product_discount numeric := 0;
  v_bundle_discount numeric := 0;
  v_eligible numeric := 0;
  v_coupon jsonb;
  v_coupon_msg text;
  v_coupon_discount numeric := 0;
  v_shipping numeric;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 50 then
    raise exception 'The cart could not be read.' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_items) as x(kind text, id uuid, quantity int)
             where x.kind is null or x.kind not in ('product', 'bundle') or x.id is null
                or x.quantity is null or x.quantity not between 1 and 99) then
    raise exception 'The cart contains an invalid item or quantity.' using errcode = 'P0001';
  end if;

  select * into v_s from public.store_settings where id = 1;

  -- Total units needed per perfume, counting loose items and everything inside bundles
  select coalesce(jsonb_object_agg(product_id, units), '{}') into v_needs from (
    select product_id, sum(units)::int as units from (
      select x.id as product_id, x.quantity as units
        from jsonb_to_recordset(p_items) as x(kind text, id uuid, quantity int) where x.kind = 'product'
      union all
      select bi.product_id, bi.quantity * x.quantity
        from jsonb_to_recordset(p_items) as x(kind text, id uuid, quantity int)
        join public.bundle_items bi on bi.bundle_id = x.id where x.kind = 'bundle'
    ) u group by product_id) n;

  -- Coupon: checks that do not depend on the lines
  if nullif(trim(p_coupon), '') is not null then
    select * into v_c from public.coupon_details where code = upper(trim(p_coupon));
    v_coupon_msg := case
      when v_c.id is null or not v_c.is_active then 'This coupon code is not valid.'
      when v_c.starts_at > now() then 'This coupon is not active yet.'
      when v_c.expires_at <= now() then 'This coupon has expired.'
      when v_c.used_count >= v_c.usage_limit then 'This coupon has reached its usage limit.'
      when p_phone is not null and v_c.per_customer_limit is not null and v_c.per_customer_limit <= (
        select count(*) from public.orders o where o.coupon_id = v_c.id and o.phone = p_phone and o.status <> 'cancelled')
        then 'You have already used this coupon.'
    end;
  end if;

  for v_line in
    select x.kind, x.id, sum(x.quantity)::int as quantity
    from rows from (jsonb_to_recordset(p_items) as (kind text, id uuid, quantity int)) with ordinality as x(kind, id, quantity, ord)
    group by x.kind, x.id order by min(x.ord)
  loop
    v_issue := null;
    if v_line.kind = 'product' then
      select * into v_p from public.product_details where id = v_line.id;
      if v_p.id is null or not v_p.is_active then
        v_ok := false;
        v_lines := v_lines || jsonb_build_object('kind', 'product', 'id', v_line.id, 'name', coalesce(v_p.name, 'This perfume'),
          'quantity', v_line.quantity, 'unit_original_price', 0, 'unit_price', 0, 'line_total', 0, 'max_quantity', 0,
          'issue', coalesce(v_p.name, 'This perfume') || ' is no longer available.', 'components', '[]'::jsonb);
        continue;
      end if;
      v_need := (v_needs ->> v_p.id::text)::int;
      v_max := greatest(0, v_p.stock - (v_need - v_line.quantity));
      if v_p.stock = 0 then v_issue := v_p.name || ' is sold out.';
      elsif v_need > v_p.stock then
        v_issue := format('Only %s of %s left in stock%s.', v_p.stock, v_p.name,
          case when v_need > v_line.quantity then ', including your bundles' else '' end);
      end if;
      v_orig := v_p.price;
      v_unit := v_p.current_price;
      v_product_discount := v_product_discount + (v_orig - v_unit) * v_line.quantity;
      v_lines := v_lines || jsonb_build_object('kind', 'product', 'id', v_p.id, 'slug', v_p.slug, 'name', v_p.name,
        'image', v_p.images ->> 0, 'category', v_p.category, 'size_ml', v_p.size_ml, 'quantity', v_line.quantity,
        'unit_original_price', v_orig, 'unit_price', v_unit, 'line_total', v_unit * v_line.quantity,
        'max_quantity', v_max, 'issue', v_issue, 'components', '[]'::jsonb);
    else
      select * into v_b from public.bundle_details where id = v_line.id;
      if v_b.id is null or not v_b.is_live then
        v_ok := false;
        v_lines := v_lines || jsonb_build_object('kind', 'bundle', 'id', v_line.id, 'name', coalesce(v_b.name, 'This bundle'),
          'quantity', v_line.quantity, 'unit_original_price', 0, 'unit_price', 0, 'line_total', 0, 'max_quantity', 0,
          'issue', coalesce(v_b.name, 'This bundle') || ' is no longer available.', 'components', '[]'::jsonb);
        continue;
      end if;
      -- How many of this bundle fit once the rest of the cart has taken its share
      select least(coalesce(v_b.stock, 2147483647),
          greatest(0, min((p.stock - ((v_needs ->> p.id::text)::int - bi.quantity * v_line.quantity)) / bi.quantity)))
        into v_max
        from public.bundle_items bi join public.products p on p.id = bi.product_id where bi.bundle_id = v_b.id;
      v_max := coalesce(v_max, 0);
      if v_b.available = 0 then v_issue := v_b.name || ' is sold out.';
      elsif v_line.quantity > v_max then
        v_issue := case when v_max = 0 then v_b.name || ' needs perfumes that are already in your cart. There is not enough stock for both.'
          else format('Only %s of %s available.', v_max, v_b.name) end;
      end if;
      v_unit := v_b.price;
      -- if a bundle is ever priced above its parts, show no saving rather than a negative one
      v_orig := greatest(v_b.original_total, v_b.price);
      v_bundle_discount := v_bundle_discount + (v_orig - v_unit) * v_line.quantity;
      v_lines := v_lines || jsonb_build_object('kind', 'bundle', 'id', v_b.id, 'slug', v_b.slug, 'name', v_b.name,
        'image', v_b.image_url, 'category', null, 'size_ml', null, 'quantity', v_line.quantity,
        'unit_original_price', v_orig, 'unit_price', v_unit, 'line_total', v_unit * v_line.quantity,
        'max_quantity', v_max, 'issue', v_issue, 'components', v_b.items);
    end if;

    if v_issue is not null then v_ok := false; end if;
    v_original := v_original + v_orig * v_line.quantity;
    v_subtotal := v_subtotal + v_unit * v_line.quantity;

    if v_c.id is not null and v_coupon_msg is null then
      v_match := case v_c.scope when 'products_only' then v_line.kind = 'product'
                                when 'bundles_only' then v_line.kind = 'bundle' else true end;
      if cardinality(v_c.product_ids) + cardinality(v_c.bundle_ids) + cardinality(v_c.categories) > 0 then
        v_match := v_match and (
          (v_line.kind = 'product' and (v_line.id = any (v_c.product_ids) or v_p.category = any (v_c.categories)))
          or (v_line.kind = 'bundle' and v_line.id = any (v_c.bundle_ids)));
      end if;
      if v_match then v_eligible := v_eligible + v_unit * v_line.quantity; end if;
    end if;
  end loop;

  if nullif(trim(p_coupon), '') is not null then
    if v_coupon_msg is null then
      v_coupon_msg := case
        when v_eligible = 0 then 'This coupon does not apply to the items in your cart.'
        when v_subtotal < v_c.min_order then format('This coupon needs an order of at least %s %s.', trim_scale(v_c.min_order), v_s.currency)
      end;
    end if;
    if v_coupon_msg is null then
      v_coupon_discount := case v_c.type when 'percent' then round(v_eligible * v_c.value / 100, 2) else least(v_c.value, v_eligible) end;
      v_coupon_discount := least(v_coupon_discount, coalesce(v_c.max_discount, v_coupon_discount));
    end if;
    v_coupon := jsonb_build_object('code', upper(trim(p_coupon)), 'valid', v_coupon_msg is null,
      'message', v_coupon_msg, 'discount', v_coupon_discount,
      'id', case when v_coupon_msg is null then v_c.id end);
  end if;

  v_shipping := case when v_subtotal - v_coupon_discount >= v_s.free_shipping_min then 0 else v_s.shipping_fee end;

  return jsonb_build_object(
    'ok', v_ok and jsonb_array_length(v_lines) > 0,
    'lines', v_lines,
    'original_subtotal', v_original,
    'product_discount', v_product_discount,
    'bundle_discount', v_bundle_discount,
    'subtotal', v_subtotal,
    'coupon', v_coupon,
    'coupon_discount', v_coupon_discount,
    'shipping_fee', v_shipping,
    'total', v_subtotal - v_coupon_discount + coalesce(v_shipping, 0));
end $$;

create function public.quote_cart(p_items jsonb, p_coupon text default null) returns jsonb
language sql stable security definer set search_path = ''
as $$ select private.price_cart(p_items, p_coupon) $$;

create function public.place_order(p_customer jsonb, p_items jsonb, p_coupon text, p_expected_total numeric, p_key uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := trim(coalesce(p_customer ->> 'name', ''));
  v_phone text := private.normalize_phone(p_customer ->> 'phone');
  v_whatsapp text := trim(coalesce(p_customer ->> 'whatsapp', ''));
  v_city text := trim(coalesce(p_customer ->> 'city', ''));
  v_address text := trim(coalesce(p_customer ->> 'address', ''));
  v_notes text := trim(coalesce(p_customer ->> 'notes', ''));
  v_quote jsonb;
  v_order public.orders;
  v_customer uuid;
  v_item uuid;
  v_line jsonb;
  v_sort int := 0;
begin
  if p_key is null then raise exception 'Missing order key.' using errcode = 'P0001'; end if;
  -- A double tap or a retry after a dropped connection returns the same order
  perform pg_advisory_xact_lock(hashtextextended(p_key::text, 0));
  select * into v_order from public.orders where idempotency_key = p_key;
  if v_order.id is not null then
    return jsonb_build_object('ok', true, 'order_id', v_order.id, 'order_number', v_order.order_number);
  end if;

  if not (select orders_open from public.store_settings where id = 1) then
    raise exception 'The store is not taking orders right now. Please try again later.' using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 2 and 120 then raise exception 'Please enter your name.' using errcode = 'P0001'; end if;
  if v_phone is null then raise exception 'Please enter a valid Egyptian mobile number.' using errcode = 'P0001'; end if;
  if v_whatsapp <> '' then
    v_whatsapp := regexp_replace(translate(v_whatsapp, '٠١٢٣٤٥٦٧٨٩', '0123456789'), '[^0-9+]', '', 'g');
    if v_whatsapp !~ '^\+?[0-9]{8,15}$' then raise exception 'Please check the WhatsApp number.' using errcode = 'P0001'; end if;
  end if;
  if char_length(v_city) not between 2 and 80 then raise exception 'Please enter your city.' using errcode = 'P0001'; end if;
  if char_length(v_address) not between 5 and 500 then raise exception 'Please enter your full address.' using errcode = 'P0001'; end if;
  if char_length(v_notes) > 1000 then raise exception 'The order notes are too long.' using errcode = 'P0001'; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_phone, 1));
  if (select count(*) from public.orders where phone = v_phone and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many orders from this number. Please try again later or contact us.' using errcode = 'P0001';
  end if;

  -- Lock everything this order touches, always in the same sequence, so two
  -- customers can never both buy the last bottle and never deadlock.
  perform 1 from public.bundles where id in (
    select x.id from jsonb_to_recordset(p_items) as x(kind text, id uuid) where x.kind = 'bundle') order by id for update;
  perform 1 from public.products where id in (
    select x.id from jsonb_to_recordset(p_items) as x(kind text, id uuid) where x.kind = 'product'
    union select bi.product_id from jsonb_to_recordset(p_items) as x(kind text, id uuid)
      join public.bundle_items bi on bi.bundle_id = x.id where x.kind = 'bundle') order by id for update;
  if nullif(trim(p_coupon), '') is not null then
    perform 1 from public.coupons where code = upper(trim(p_coupon)) for update;
  end if;

  v_quote := private.price_cart(p_items, p_coupon, v_phone);
  if not (v_quote ->> 'ok')::boolean then return jsonb_build_object('ok', false, 'reason', 'cart', 'quote', v_quote); end if;
  if v_quote -> 'coupon' ->> 'valid' = 'false' then return jsonb_build_object('ok', false, 'reason', 'coupon', 'quote', v_quote); end if;
  if p_expected_total is distinct from (v_quote ->> 'total')::numeric then
    return jsonb_build_object('ok', false, 'reason', 'price_changed', 'quote', v_quote);
  end if;

  insert into public.customers as c (phone, name, whatsapp, city, address)
  values (v_phone, v_name, v_whatsapp, v_city, v_address)
  on conflict (phone) do update set name = excluded.name, city = excluded.city, address = excluded.address,
    whatsapp = coalesce(nullif(excluded.whatsapp, ''), c.whatsapp), updated_at = now()
  returning id into v_customer;

  insert into public.orders (idempotency_key, customer_id, customer_name, phone, whatsapp, city, address, notes,
    original_subtotal, product_discount, bundle_discount, subtotal, coupon_id, coupon_code, coupon_discount, shipping_fee, total)
  values (p_key, v_customer, v_name, v_phone, v_whatsapp, v_city, v_address, v_notes,
    (v_quote ->> 'original_subtotal')::numeric, (v_quote ->> 'product_discount')::numeric, (v_quote ->> 'bundle_discount')::numeric,
    (v_quote ->> 'subtotal')::numeric, (v_quote -> 'coupon' ->> 'id')::uuid, v_quote -> 'coupon' ->> 'code',
    (v_quote ->> 'coupon_discount')::numeric, (v_quote ->> 'shipping_fee')::numeric, (v_quote ->> 'total')::numeric)
  returning * into v_order;

  for v_line in select * from jsonb_array_elements(v_quote -> 'lines') loop
    insert into public.order_items (order_id, kind, product_id, bundle_id, name, image_url, category, size_ml,
      unit_original_price, unit_price, quantity, line_total, sort)
    values (v_order.id, v_line ->> 'kind',
      case when v_line ->> 'kind' = 'product' then (v_line ->> 'id')::uuid end,
      case when v_line ->> 'kind' = 'bundle' then (v_line ->> 'id')::uuid end,
      v_line ->> 'name', v_line ->> 'image', (v_line ->> 'category')::public.product_category, (v_line ->> 'size_ml')::int,
      (v_line ->> 'unit_original_price')::numeric, (v_line ->> 'unit_price')::numeric,
      (v_line ->> 'quantity')::int, (v_line ->> 'line_total')::numeric, v_sort)
    returning id into v_item;
    v_sort := v_sort + 1;
    insert into public.order_item_components (order_item_id, product_id, name, category, size_ml, unit_price, quantity)
    select v_item, c.product_id, c.name, c.category, c.size_ml, c.price, c.quantity
    from jsonb_to_recordset(v_line -> 'components')
      as c(product_id uuid, name text, category public.product_category, size_ml int, price numeric, quantity int);
  end loop;

  perform private.move_stock(v_order.id, -1);
  if v_order.coupon_id is not null then
    update public.coupons set used_count = used_count + 1 where id = v_order.coupon_id;
  end if;
  insert into public.order_status_history (order_id, status) values (v_order.id, 'pending');
  insert into public.notifications (order_id, order_number, customer_name, total)
  values (v_order.id, v_order.order_number, v_order.customer_name, v_order.total);

  return jsonb_build_object('ok', true, 'order_id', v_order.id, 'order_number', v_order.order_number);
end $$;

-- Takes an order's perfumes out of stock (-1) or puts them back (+1).
-- The stock >= 0 checks on the tables make overselling impossible even here.
create function private.move_stock(p_order uuid, p_sign int) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.bundles where id in (select bundle_id from public.order_items where order_id = p_order) order by id for update;
  perform 1 from public.products where id in (
    select product_id from public.order_items where order_id = p_order
    union select c.product_id from public.order_item_components c join public.order_items i on i.id = c.order_item_id where i.order_id = p_order)
    order by id for update;
  update public.bundles b set stock = b.stock + p_sign * u.units
    from (select bundle_id, sum(quantity)::int as units from public.order_items where order_id = p_order and bundle_id is not null group by 1) u
    where b.id = u.bundle_id and b.stock is not null;
  update public.products p set stock = p.stock + p_sign * u.units
    from (select product_id, sum(units)::int as units from (
        select product_id, quantity as units from public.order_items where order_id = p_order and kind = 'product'
        union all
        select c.product_id, c.quantity * i.quantity from public.order_item_components c
          join public.order_items i on i.id = c.order_item_id where i.order_id = p_order) x
      where product_id is not null group by 1) u
    where p.id = u.product_id;
end $$;

-- Order page for the customer. The random order id is the key; no phone or address is returned.
create function public.get_order(p_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', o.id, 'order_number', o.order_number, 'status', o.status, 'created_at', o.created_at,
    'original_subtotal', o.original_subtotal, 'product_discount', o.product_discount, 'bundle_discount', o.bundle_discount,
    'subtotal', o.subtotal, 'coupon_code', o.coupon_code, 'coupon_discount', o.coupon_discount,
    'shipping_fee', o.shipping_fee, 'total', o.total,
    'items', (select jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'name', i.name, 'image', i.image_url, 'category', i.category,
        'size_ml', i.size_ml, 'unit_price', i.unit_price, 'quantity', i.quantity, 'line_total', i.line_total,
        'components', (select coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'category', c.category, 'size_ml', c.size_ml, 'quantity', c.quantity)), '[]')
          from public.order_item_components c where c.order_item_id = i.id)) order by i.sort)
      from public.order_items i where i.order_id = o.id))
  from public.orders o where o.id = p_id
$$;

-- ---------------------------------------------------------------- storefront reads
create function public.get_store() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'settings', (select to_jsonb(s) from public.store_settings s where id = 1),
    'sections', (select coalesce(jsonb_agg(h order by h.sort), '[]') from public.home_sections h where h.is_enabled),
    'banners', (select coalesce(jsonb_agg(b order by b.sort, b.created_at), '[]') from public.banners b
      where b.is_active and (b.starts_at is null or b.starts_at <= now()) and (b.ends_at is null or b.ends_at > now())),
    'testimonials', (select coalesce(jsonb_agg(t order by t.sort, t.created_at), '[]') from public.testimonials t where t.is_published),
    'social_posts', (select coalesce(jsonb_agg(p order by p.sort, p.created_at desc), '[]') from public.social_posts p))
$$;

create function public.get_catalog() returns jsonb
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
    'products', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'name', name, 'description', description,
        'category', category, 'size_ml', size_ml, 'price', price, 'current_price', current_price, 'on_sale', on_sale,
        'discount_percent', discount_percent, 'sale_ends_at', case when on_sale then sale_ends_at end, 'stock', stock, 'images', images,
        'is_featured', is_featured, 'is_new', is_new, 'best_seller_rank', case when sells then rank end, 'created_at', created_at)
        order by created_at desc), '[]') from ranked),
    'bundles', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'name', name, 'description', description,
        'image_url', image_url, 'price', price, 'original_total', original_total, 'available', available, 'items', items,
        'is_featured', is_featured, 'ends_at', ends_at, 'created_at', created_at)
        order by created_at desc), '[]') from public.bundle_details where is_live and jsonb_array_length(items) > 0))
$$;

-- Perfumes that really were bought in the same orders
create function public.get_bought_together(p_product uuid) returns uuid[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(product_id), '{}') from (
    select b.product_id from public.order_items a
      join public.order_items b on b.order_id = a.order_id and b.product_id <> a.product_id
      join public.orders o on o.id = a.order_id and o.status <> 'cancelled'
      join public.products p on p.id = b.product_id and p.is_active and p.stock > 0
    where a.product_id = p_product group by b.product_id order by count(*) desc, b.product_id limit 3) x
$$;

create function public.subscribe_newsletter(p_email text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(p_email, '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(p_email) > 200 then
    raise exception 'Please enter a valid email address.' using errcode = 'P0001';
  end if;
  insert into public.newsletter_subscribers (email) values (lower(trim(p_email))) on conflict do nothing;
end $$;

-- ---------------------------------------------------------------- admin
create function public.am_i_admin() returns boolean
language sql stable set search_path = '' as $$ select private.is_admin() $$;

create function private.require_admin() returns void
language plpgsql stable security definer set search_path = ''
as $$ begin
  if not private.is_admin() then raise exception 'Admin access required.' using errcode = '42501'; end if;
end $$;

-- The save_* functions run with the caller's rights, so table security still applies.
-- Stock is saved as a change (new minus what the form opened with), so an order that
-- arrives while the form is open is never overwritten.
create function public.save_product(p jsonb) returns uuid
language plpgsql set search_path = ''
as $$
declare r public.products; v_id uuid := (p ->> 'id')::uuid; v_delta int := (p ->> 'stock')::int - coalesce((p ->> 'stock_was')::int, 0);
begin
  perform private.require_admin();
  r := jsonb_populate_record(null::public.products, p);
  if v_id is null then
    insert into public.products (slug, name, description, category, size_ml, price, sale_price, sale_active, sale_starts_at, sale_ends_at,
      stock, is_active, is_featured, is_new, is_best_seller)
    values (r.slug, r.name, coalesce(r.description, ''), r.category, r.size_ml, r.price, r.sale_price, r.sale_active, r.sale_starts_at, r.sale_ends_at,
      r.stock, r.is_active, r.is_featured, r.is_new, r.is_best_seller) returning id into v_id;
  else
    update public.products t set slug = r.slug, name = r.name, description = coalesce(r.description, ''), category = r.category, size_ml = r.size_ml,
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

create function public.save_bundle(p jsonb) returns uuid
language plpgsql set search_path = ''
as $$
declare r public.bundles; v_id uuid := (p ->> 'id')::uuid;
begin
  perform private.require_admin();
  if jsonb_array_length(coalesce(p -> 'items', '[]')) = 0 then raise exception 'Add at least one perfume to the bundle.' using errcode = 'P0001'; end if;
  r := jsonb_populate_record(null::public.bundles, p);
  if v_id is null then
    insert into public.bundles (slug, name, description, image_url, price, stock, is_active, is_featured, starts_at, ends_at)
    values (r.slug, r.name, coalesce(r.description, ''), r.image_url, r.price, r.stock, r.is_active, r.is_featured, r.starts_at, r.ends_at) returning id into v_id;
  else
    update public.bundles t set slug = r.slug, name = r.name, description = coalesce(r.description, ''), image_url = r.image_url, price = r.price,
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

create function public.save_coupon(p jsonb) returns uuid
language plpgsql set search_path = ''
as $$
declare r public.coupons; v_id uuid := (p ->> 'id')::uuid;
begin
  perform private.require_admin();
  r := jsonb_populate_record(null::public.coupons, p);
  r.code := upper(trim(r.code));
  if v_id is null then
    insert into public.coupons (code, type, value, min_order, max_discount, starts_at, expires_at, usage_limit, per_customer_limit, is_active, scope, categories)
    values (r.code, r.type, r.value, coalesce(r.min_order, 0), r.max_discount, r.starts_at, r.expires_at, r.usage_limit, r.per_customer_limit, r.is_active, r.scope, coalesce(r.categories, '{}'))
    returning id into v_id;
  else
    update public.coupons set code = r.code, type = r.type, value = r.value, min_order = coalesce(r.min_order, 0), max_discount = r.max_discount,
      starts_at = r.starts_at, expires_at = r.expires_at, usage_limit = r.usage_limit, per_customer_limit = r.per_customer_limit,
      is_active = r.is_active, scope = r.scope, categories = coalesce(r.categories, '{}') where id = v_id;
    if not found then raise exception 'This coupon no longer exists.' using errcode = 'P0001'; end if;
    delete from public.coupon_products where coupon_id = v_id;
    delete from public.coupon_bundles where coupon_id = v_id;
  end if;
  insert into public.coupon_products select v_id, x::uuid from jsonb_array_elements_text(coalesce(p -> 'product_ids', '[]')) x;
  insert into public.coupon_bundles select v_id, x::uuid from jsonb_array_elements_text(coalesce(p -> 'bundle_ids', '[]')) x;
  return v_id;
end $$;

create function public.set_order_status(p_order uuid, p_status public.order_status) returns void
language plpgsql security definer set search_path = ''
as $$
declare v public.orders;
begin
  perform private.require_admin();
  select * into v from public.orders where id = p_order for update;
  if v.id is null then raise exception 'Order not found.' using errcode = 'P0001'; end if;
  if v.status = p_status then return; end if;
  if p_status = 'cancelled' then
    perform private.move_stock(p_order, 1);
    update public.coupons set used_count = greatest(0, used_count - 1) where id = v.coupon_id;
  elsif v.status = 'cancelled' then
    begin
      perform private.move_stock(p_order, -1);
    exception when check_violation then
      raise exception 'There is not enough stock to reopen this order.' using errcode = 'P0001';
    end;
    update public.coupons set used_count = used_count + 1 where id = v.coupon_id;
  end if;
  update public.orders set status = p_status where id = p_order;
  insert into public.order_status_history (order_id, status) values (p_order, p_status);
end $$;

-- Dates are whole days in Cairo time
create function public.admin_orders(p_search text default '', p_status public.order_status default null, p_from date default null,
  p_to date default null, p_limit int default 25, p_offset int default 0) returns jsonb
language sql stable set search_path = ''
as $$
  with f as (
    select o.* from public.orders o
    where (p_status is null or o.status = p_status)
      and (p_from is null or o.created_at >= p_from::timestamp at time zone 'Africa/Cairo')
      and (p_to is null or o.created_at < (p_to + 1)::timestamp at time zone 'Africa/Cairo')
      and (coalesce(trim(p_search), '') = '' or strpos(lower(concat_ws(' ', o.order_number, o.customer_name, o.phone, o.whatsapp, o.city)), lower(trim(p_search))) > 0))
  select jsonb_build_object('total', (select count(*) from f),
    'rows', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]') from (
      select f.id, f.order_number, f.customer_name, f.phone, f.city, f.status, f.total, f.coupon_code, f.created_at,
        (select coalesce(sum(quantity), 0) from public.order_items i where i.order_id = f.id) as item_count
      from f order by f.created_at desc limit least(p_limit, 100) offset p_offset) x))
$$;

create function public.admin_order(p_id uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select to_jsonb(o) || jsonb_build_object(
    'items', (select coalesce(jsonb_agg(to_jsonb(i) || jsonb_build_object('components',
        (select coalesce(jsonb_agg(c), '[]') from public.order_item_components c where c.order_item_id = i.id)) order by i.sort), '[]')
      from public.order_items i where i.order_id = o.id),
    'history', (select coalesce(jsonb_agg(h order by h.created_at), '[]') from public.order_status_history h where h.order_id = o.id),
    'internal_notes', (select coalesce(jsonb_agg(n order by n.created_at desc), '[]') from public.order_notes n where n.order_id = o.id),
    'customer_order_count', (select count(*) from public.orders x where x.customer_id = o.customer_id))
  from public.orders o where o.id = p_id
$$;

create function public.admin_overview(p_days int default 30) returns jsonb
language sql stable set search_path = ''
as $$
  with live as (select * from public.orders where status <> 'cancelled'),
  units as (
    select i.product_id, i.name, i.category, i.size_ml, i.quantity as units from public.order_items i join live o on o.id = i.order_id where i.kind = 'product'
    union all
    select c.product_id, c.name, c.category, c.size_ml, c.quantity * i.quantity from public.order_item_components c
      join public.order_items i on i.id = c.order_item_id join live o on o.id = i.order_id),
  days as (select d::date as day from generate_series((now() at time zone 'Africa/Cairo')::date - (least(greatest(p_days, 1), 366) - 1),
    (now() at time zone 'Africa/Cairo')::date, interval '1 day') d)
  select jsonb_build_object(
    'orders', (select count(*) from public.orders),
    'revenue', (select coalesce(sum(total), 0) from live),
    'customers', (select count(*) from public.customers),
    'products', (select count(*) from public.products),
    'pending', (select count(*) from public.orders where status = 'pending'),
    'sales', (select jsonb_agg(jsonb_build_object('day', d.day, 'revenue', coalesce(s.revenue, 0), 'orders', coalesce(s.orders, 0)) order by d.day)
      from days d left join (select (created_at at time zone 'Africa/Cairo')::date as day, sum(total) as revenue, count(*) as orders from live group by 1) s on s.day = d.day),
    'statuses', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) as n from public.orders group by 1) x),
    'best_products', (select coalesce(jsonb_agg(x), '[]') from (
      select max(name) as name, max(category::text) as category, max(size_ml) as size_ml, sum(units) as units from units
      group by coalesce(product_id::text, name) order by sum(units) desc, max(name) limit 5) x),
    'best_bundles', (select coalesce(jsonb_agg(x), '[]') from (
      select max(i.name) as name, sum(i.quantity) as units, sum(i.line_total) as revenue from public.order_items i join live o on o.id = i.order_id
      where i.kind = 'bundle' group by coalesce(i.bundle_id::text, i.name) order by sum(i.quantity) desc, max(i.name) limit 5) x),
    'low_stock', (select coalesce(jsonb_agg(x), '[]') from (
      select id, name, category, size_ml, stock from public.products
      where is_active and stock <= (select low_stock_threshold from public.store_settings where id = 1) order by stock, name limit 8) x),
    'recent', public.admin_orders(p_limit => 6) -> 'rows')
$$;

-- ---------------------------------------------------------------- who may call what
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_admin(), private.require_admin() to authenticated;
grant execute on function public.get_store(), public.get_catalog(), public.get_bought_together(uuid), public.get_order(uuid),
  public.quote_cart(jsonb, text), public.place_order(jsonb, jsonb, text, numeric, uuid), public.subscribe_newsletter(text)
  to anon, authenticated;
grant execute on function public.am_i_admin(), public.save_product(jsonb), public.save_bundle(jsonb), public.save_coupon(jsonb),
  public.set_order_status(uuid, public.order_status), public.admin_orders(text, public.order_status, date, date, int, int),
  public.admin_order(uuid), public.admin_overview(int)
  to authenticated;

-- ---------------------------------------------------------------- starting content (only facts from the brand's own logo and links)
insert into public.store_settings (id, store_name, tagline, email, instagram_url, facebook_url, seo_description) values
  (1, 'Bloom de Nour', 'Bloom Your Scent', 'Bloomdenour@gmail.com', 'https://www.instagram.com/bloomdenourr',
   'https://www.facebook.com/share/1GDa9YBCeC/', 'Women''s perfumes by Bloom de Nour, in full size bottles and 30ml travel size.');

insert into public.home_sections (key, title, subtitle, sort, content) values
  ('hero', 'Bloom your scent', 'Perfumes for women, in full size bottles and a 30ml travel size.', 1,
    '{"button_label": "Shop perfumes", "button_url": "/shop", "image_url": ""}'),
  ('banners', '', '', 2, '{}'),
  ('featured', 'Featured perfumes', '', 3, '{}'),
  ('categories', 'Choose your size', '', 4, '{"full_size_text": "The bottle for your dressing table.", "travel_size_text": "30ml, made to go where you go.", "full_size_image": "", "travel_size_image": ""}'),
  ('best_sellers', 'Best sellers', '', 5, '{}'),
  ('bundles', 'Perfume bundles', 'Full size and travel size together, at one price.', 6, '{}'),
  ('new_arrivals', 'New arrivals', '', 7, '{}'),
  ('offers', 'Special offers', '', 8, '{}'),
  ('story', 'Bloom de Nour', 'Perfume for women, and only that. Every scent is here to be worn your way, from the full size bottle at home to the 30ml in your bag.', 9, '{"image_url": ""}'),
  ('testimonials', 'From our customers', '', 10, '{}'),
  ('social', 'Follow the bloom', 'Find us on Instagram and Facebook.', 11, '{}'),
  ('newsletter', 'Hear about new scents', 'Leave your email and we will write when something new blooms.', 12, '{}');
