create or replace function public.create_order_with_token(p_request_id uuid, p_items jsonb, p_policy_accepted boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_token text;
  v_order_id uuid;
  v_subtotal numeric(10,2);
  v_items jsonb;
  v_token_items jsonb;
  v_item jsonb;
  v_qty_text text;
begin
  if p_policy_accepted is distinct from true then
    raise exception 'Policy acceptance is required';
  end if;

  if p_request_id is null or p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 50 then
    raise exception 'Invalid checkout details or cart';
  end if;

  -- Validate every client-supplied line before token generation or numeric casts.
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(v_item) <> 'object'
       or coalesce(v_item->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Cart contains an invalid product';
    end if;

    v_qty_text := coalesce(v_item->>'qty', '');
    if v_qty_text !~ '^[1-9][0-9]*$' or v_qty_text::numeric > 99 then
      raise exception 'Each cart quantity must be a whole number between 1 and 99';
    end if;
  end loop;

  select jsonb_agg(jsonb_build_object('id', e.item->>'id', 'quantity', e.item->>'qty') order by e.ordinality)
  into v_token_items
  from jsonb_array_elements(p_items) with ordinality as e(item, ordinality);

  v_token := public.generate_order_token(p_request_id, v_token_items);
  select r.order_id into v_order_id
  from public.order_token_reservations as r
  where r.request_id = p_request_id;

  if v_order_id is not null then
    return (
      select jsonb_build_object('order_id', o.id, 'token', o.order_token, 'status', o.status)
      from public.orders as o where o.id = v_order_id
    );
  end if;

  select
    coalesce(sum(p.price * (e.item->>'qty')::integer), 0),
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'name', case when p.category = 'Combo' then
          p.name || ' — ' || coalesce((
            select string_agg(ci.quantity::text || ' × ' || component.name, ', ' order by component.name)
            from public.combos c
            join public.combo_items ci on ci.combo_id = c.id
            join public.products component on component.id = ci.product_id
            where c.product_id = p.id
          ), 'Combo contents unavailable')
        else p.name end,
        'price', p.price,
        'qty', (e.item->>'qty')::integer
      ) order by e.ordinality
    )
  into v_subtotal, v_items
  from jsonb_array_elements(p_items) with ordinality as e(item, ordinality)
  join public.products as p on p.id = (e.item->>'id')::uuid
  where p.available = true
    and (
      p.category is distinct from 'Combo'
      or exists (
        select 1
        from public.combos c
        join public.combo_collections cc on cc.id = c.collection_id
        where c.product_id = p.id
          and c.active = true
          and cc.active = true
          and exists (select 1 from public.combo_items ci where ci.combo_id = c.id)
          and not exists (
            select 1
            from public.combo_items ci
            join public.products component on component.id = ci.product_id
            where ci.combo_id = c.id
              and component.available is distinct from true
          )
      )
    );

  if v_items is null or jsonb_array_length(v_items) <> jsonb_array_length(p_items) then
    raise exception 'Cart contains an invalid or unavailable product';
  end if;

  insert into public.orders (order_token, items, subtotal, discount, delivery_fee, total, status, policy_accepted, policy_version, policy_accepted_at)
  values (v_token, v_items, v_subtotal, 0, 20, v_subtotal + 20, 'pending', true, 'refund-policy-v1', now())
  returning id into v_order_id;

  update public.order_token_reservations
  set order_id = v_order_id
  where request_id = p_request_id;

  return jsonb_build_object('order_id', v_order_id, 'token', v_token, 'status', 'pending');
end;
$function$;
