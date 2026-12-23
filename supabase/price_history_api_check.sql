-- Read-only verification against the real database after installing the RPC.
begin;
do $$
declare
    v_client uuid;
    v_admin uuid;
    v_offer bigint;
    v_json jsonb;
    v_client_points jsonb;
begin
    select id into v_client from public.profiles where role = 'client' limit 1;
    select id into v_admin from public.profiles where role = 'admin' limit 1;

    select o.id into v_offer
    from public.offers o
    join public.offers_view v on v.id = o.id
    join public.history_products hp on hp.offer_key = md5(
        o.pricelist_id::text || '|' ||
        lower(btrim(coalesce(o.brand, ''))) || '|' ||
        lower(btrim(coalesce(o.pn, ''))) || '|' ||
        lower(regexp_replace(btrim(coalesce(o.name, '')), '[[:space:]]+', ' ', 'g'))
    )::uuid
    where o.pricelist_id = 27 and v.price_byn > 0
    limit 1;

    if v_client is null or v_admin is null or v_offer is null then
        raise exception 'Missing test profile / DEPO item';
    end if;
    if not has_function_privilege('anon', 'public.price_history_for_offer(bigint,text)', 'EXECUTE') then
        raise exception 'FAILED: guest history execution';
    end if;

    perform set_config('request.jwt.claim.sub', v_client::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub',v_client,'role','authenticated')::text,true);
    set local role authenticated;
    v_json := public.price_history_for_offer(v_offer,'30d');
    v_client_points := v_json->'points';
    if v_json is null or jsonb_typeof(v_client_points) is distinct from 'array'
       or coalesce(jsonb_array_length(v_client_points),0) = 0
       or (v_json - array['from','to','period','comparison_enabled','resolution','points']) <> '{}'::jsonb
       or exists (
           select 1 from jsonb_array_elements(v_client_points) p
           where (p - array['at','selected_byn','minimum_byn']) <> '{}'::jsonb
       ) then
        raise exception 'FAILED: client history data';
    end if;
    reset role;

    perform set_config('request.jwt.claim.sub', v_admin::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',v_admin,'role','authenticated')::text,true);
    set local role authenticated;
    v_json := public.price_history_for_offer(v_offer,'30d');
    if v_json->'points' is distinct from v_client_points
       or jsonb_typeof(v_json->'admin_series') is distinct from 'array'
       or coalesce(jsonb_array_length(v_json->'admin_series'),0) = 0
       or not exists (
           select 1 from jsonb_array_elements(v_json->'admin_series') s
           where (s->>'selected')::boolean = true
       ) then
        raise exception 'FAILED: admin history data';
    end if;
    reset role;

    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    set local role anon;
    v_json := public.price_history_for_offer(v_offer,'30d');
    if v_json is null
       or (v_json - array['from','to','period','comparison_enabled','resolution','points']) <> '{}'::jsonb
       or v_json->'points' is distinct from v_client_points then
        raise exception 'FAILED: guest history data';
    end if;
    reset role;
end;
$$;
rollback;

select 'PASSED: guest / client / admin history API' as result;
