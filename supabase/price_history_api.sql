-- Install after the compact history tables and capture triggers.
-- Run during a pause in price-list imports. No history is fabricated.
begin;

-- RLS does not apply to TRUNCATE. The application does not need these privileges.
revoke truncate, trigger, references on public.offers, public.pricelists
from public, anon, authenticated;

create index if not exists history_products_pn_normalized_idx
on public.history_products ((lower(btrim(pn))));

create or replace function public.price_history_for_offer(
    p_offer_id bigint,
    p_period text default '30d'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $function$
declare
    v_end timestamptz := statement_timestamp();
    v_start timestamptz;
    v_key uuid;
    v_brand text;
    v_pn text;
    v_name text;
    v_compare boolean;
    v_admin boolean;
    v_result jsonb;
begin
    -- Public search already exposes sale BYN. Anonymous and authenticated
    -- callers get the same public history. Only a verified authenticated
    -- administrator may receive supplier details.
    -- Do not use current_user / can_view_supplier_data() here:
    -- SECURITY DEFINER executes with the owner's database privileges.
    v_admin := coalesce(auth.jwt()->>'role' = 'authenticated', false)
        and auth.uid() is not null
        and coalesce(public.is_current_user_admin(), false);

    v_start := case p_period
        when '7d' then v_end - interval '7 days'
        when '30d' then v_end - interval '30 days'
        when '90d' then v_end - interval '90 days'
        when '6m' then v_end - interval '6 months'
        else null
    end;
    if v_start is null then
        raise exception 'Invalid history period' using errcode = '22023';
    end if;

    -- The row ID is deliberately resolved on the server. It can change
    -- on import; the existing history offer_key is the stable identity.
    select
        md5(
            o.pricelist_id::text || '|' ||
            lower(btrim(coalesce(o.brand, ''))) || '|' ||
            lower(btrim(coalesce(o.pn, ''))) || '|' ||
            lower(regexp_replace(btrim(coalesce(o.name, '')), '[[:space:]]+', ' ', 'g'))
        )::uuid,
        lower(btrim(coalesce(v.brand, ''))),
        lower(btrim(coalesce(o.pn, ''))),
        lower(regexp_replace(btrim(coalesce(o.name, '')), '[[:space:]]+', ' ', 'g'))
    into v_key, v_brand, v_pn, v_name
    from public.offers o
    join public.offers_view v on v.id = o.id
    where o.id = p_offer_id
    limit 1;

    if not found then
        raise exception 'Offer not found; refresh search' using errcode = 'P0002';
    end if;

    -- Conservative match: exact PN, canonical brand, and normalized name.
    -- Unknown brands and fallback article numbers must not be used to
    -- compare different products. A selected group can still show its own history.
    v_compare := v_brand <> v_pn
        and v_brand not in (
            '', '-', '—', 'n/a', 'na', 'none', 'null', 'unknown',
            'noname', 'no name', 'без бренда', 'неизвестно',
            'нет', 'не указан', 'не указано', '(пусто)', 'пусто',
            'прочее', 'other', 'brand'
        )
        and v_pn not in (
            '', '-', '—', 'n/a', 'na', 'n/a.', 'none', 'null',
            'unknown', 'без артикула', 'нет', 'не указан',
            'не указано', '(пусто)', 'пусто', '0'
        )
        and v_name <> '' and v_name <> v_pn;

    with candidates as materialized (
        select hp.product_id, hp.pricelist_id, hp.offer_key
        from public.history_products hp
        where hp.offer_key = v_key

        union

        select hp.product_id, hp.pricelist_id, hp.offer_key
        from public.history_products hp
        left join public.brand_aliases ba
            on lower(btrim(hp.brand)) = ba.alias
        where v_compare
          and lower(btrim(hp.pn)) = v_pn
          and lower(btrim(coalesce(ba.canonical_brand, hp.brand))) = v_brand
          and lower(regexp_replace(btrim(coalesce(hp.name, '')), '[[:space:]]+', ' ', 'g')) = v_name
    ),
    supplier_ids as materialized (
        select distinct pricelist_id from candidates
    ),
    all_times as materialized (
        select v_start as ts
        union
        select v_end
        union
        select h.recorded_at
        from public.history_prices h
        join candidates c on c.product_id = h.product_id
        where h.recorded_at between v_start and v_end
        union
        select s.recorded_at
        from public.history_supplier_settings s
        join supplier_ids p on p.pricelist_id = s.pricelist_id
        where s.recorded_at between v_start and v_end
    ),
    resolution as (
        select case when count(*) > 500 then 'daily' else 'events' end as mode
        from all_times
    ),
    times as materialized (
        select ts from all_times where (select mode from resolution) = 'events'
        union
        select ts
        from generate_series(v_start, v_end, interval '1 day') as d(ts)
        where (select mode from resolution) = 'daily'
        union
        select v_end
    ),
    states as materialized (
        select c.product_id, c.pricelist_id, c.offer_key, t.ts,
            h.recorded_at as observed_at,
            h.is_available,
            h.price_rub, h.price_usd,
            s.recorded_at as settings_at,
            s.fx_rate, s.usd_to_rub_rate, s.markup_pct,
            s.rub_discount_pct, s.usd_discount_pct, s.is_active,
            case
                when h.is_available is distinct from true then null::numeric
                when s.is_active is false then null::numeric
                -- Before the first settings snapshot, the actually recorded
                -- BYN snapshot is the only supported value. Never use today's rates.
                when s.recorded_at is null then h.price_byn
                when h.price_rub is not null then
                    round(h.price_rub * (1 - coalesce(s.rub_discount_pct, 0))
                          * s.fx_rate * (1 + s.markup_pct), 2)
                when h.price_usd is not null and s.usd_to_rub_rate is not null then
                    round(h.price_usd * s.usd_to_rub_rate
                          * (1 - coalesce(s.usd_discount_pct, 0))
                          * s.fx_rate * (1 + s.markup_pct), 2)
                else null::numeric
            end as calculated_byn
        from candidates c
        cross join times t
        left join lateral (
            select hp.recorded_at, hp.is_available,
                hp.price_rub, hp.price_usd, hp.price_byn
            from public.history_prices hp
            where hp.product_id = c.product_id
              and hp.recorded_at <= t.ts
            order by hp.recorded_at desc limit 1
        ) h on true
        left join lateral (
            select hs.recorded_at, hs.fx_rate, hs.usd_to_rub_rate,
                hs.markup_pct, hs.rub_discount_pct, hs.usd_discount_pct,
                hs.is_active
            from public.history_supplier_settings hs
            where hs.pricelist_id = c.pricelist_id
              and hs.recorded_at <= t.ts
            order by hs.recorded_at desc limit 1
        ) s on true
    ),
    valued as materialized (
        select *,
            case when calculated_byn > 0 then calculated_byn end as sale_byn
        from states
        where observed_at is not null
    ),
    customer_values as (
        select ts,
            max(sale_byn) filter (where offer_key = v_key) as selected_byn,
            case when v_compare then min(sale_byn) end as minimum_byn
        from valued
        group by ts
    ),
    customer_changes as (
        select *,
            row_number() over (order by ts) as rn,
            lag(selected_byn) over (order by ts) as prev_selected,
            lag(minimum_byn) over (order by ts) as prev_minimum
        from customer_values
    ),
    customer_points as (
        select coalesce(jsonb_agg(jsonb_build_object(
            'at', ts,
            'selected_byn', selected_byn,
            'minimum_byn', minimum_byn
        ) order by ts), '[]'::jsonb) as points
        from customer_changes
        where rn = 1 or ts = v_end
           or selected_byn is distinct from prev_selected
           or minimum_byn is distinct from prev_minimum
    ),
    admin_changes as (
        select *,
            row_number() over (partition by product_id order by ts) as rn,
            lag(observed_at) over (partition by product_id order by ts) as prev_observed,
            lag(settings_at) over (partition by product_id order by ts) as prev_settings
        from valued
        where v_admin
    ),
    admin_values as (
        select
            product_id, pricelist_id, offer_key,
            jsonb_agg(jsonb_build_object(
                'at', ts,
                'observed_at', observed_at,
                'settings_at', settings_at,
                'price_rub', price_rub,
                'price_usd', price_usd,
                'sale_byn', sale_byn,
                'is_available', is_available,
                'is_active', is_active,
                'fx_rate', fx_rate,
                'usd_to_rub_rate', usd_to_rub_rate,
                'markup_pct', markup_pct,
                'rub_discount_pct', rub_discount_pct,
                'usd_discount_pct', usd_discount_pct
            ) order by ts) as points
        from admin_changes
        where rn = 1 or ts = v_end
           or observed_at is distinct from prev_observed
           or settings_at is distinct from prev_settings
        group by product_id, pricelist_id, offer_key
    )
    select jsonb_build_object(
        'period', p_period,
        'from', v_start,
        'to', v_end,
        'comparison_enabled', v_compare,
        'resolution', (select mode from resolution),
        'points', customer_points.points
    ) ||
    case when v_admin then jsonb_build_object(
        'admin_series', (
            select coalesce(jsonb_agg(jsonb_build_object(
                'product_id', a.product_id,
                'supplier_id', a.pricelist_id,
                'supplier', coalesce(nullif(pl.name, ''), pl.supplier, 'Поставщик ' || a.pricelist_id),
                'selected', a.offer_key = v_key,
                'points', a.points
            ) order by (a.offer_key = v_key) desc, a.pricelist_id, a.product_id), '[]'::jsonb)
            from admin_values a
            left join public.pricelists pl on pl.id = a.pricelist_id
        )
    ) else '{}'::jsonb end
    into v_result
    from customer_points;

    return v_result;
end;
$function$;

revoke all on function public.price_history_for_offer(bigint, text)
from public, anon, authenticated;
grant execute on function public.price_history_for_offer(bigint, text)
to anon, authenticated;

notify pgrst, 'reload schema';

commit;
