import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const CLIENT = "00000000-0000-0000-0000-000000000001";
const ADMIN = "00000000-0000-0000-0000-000000000002";

test("price history: permissions, historical rates, PN grouping, cheapest offer and availability", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      create function auth.jwt() returns jsonb language sql stable as $$
        select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
      $$;
      create table public.profiles(id uuid primary key, role text);
      insert into public.profiles values ('${CLIENT}', 'client'), ('${ADMIN}', 'admin');
      create function public.is_current_user_admin() returns boolean language sql security definer as $$
        select exists(select 1 from public.profiles where id=auth.uid() and role='admin')
      $$;
      create table public.pricelists(id bigint primary key, name text, supplier text);
      insert into public.pricelists values(1,'Supplier A','A'),(2,'Supplier B','B'),(3,'Different brand / description','C');
      create table public.offers(id bigint primary key, pricelist_id bigint, brand text, pn text, name text);
      insert into public.offers values
        (11,1,'ACME','PN-001','16 GB RAM'),
        (22,2,'Acme alias','pn-001','16  GB RAM'),
        (33,3,'Other brand',' PN-001 ','32 GB RAM'),
        (44,1,'NoName','N/A','Unidentified item'),
        (55,1,'ACME','PN-005','Quote item'),
        (66,3,'PN-001','PN-001','Fallback brand as PN');
      create table public.brand_aliases(alias text, canonical_brand text);
      insert into public.brand_aliases values ('acme alias', 'ACME');
      create view public.offers_view as
        select o.id, coalesce(b.canonical_brand, o.brand) as brand,
           case o.id when 11 then 600 when 33 then 600 when 44 then .5 when 55 then 0 when 66 then 1 else 350 end::numeric as price_byn
        from public.offers o left join public.brand_aliases b on lower(btrim(o.brand)) = b.alias
        where o.id <> 22;
      create table public.history_products(
        product_id integer generated always as identity primary key,
        pricelist_id bigint not null, brand text not null, pn text not null, name text, offer_key uuid unique not null
      );
      insert into public.history_products(pricelist_id,brand,pn,name,offer_key)
        select pricelist_id, brand,pn,name,
          md5(pricelist_id::text || '|' || lower(btrim(brand)) || '|' || lower(btrim(pn)) || '|' ||
              lower(regexp_replace(btrim(name),'[[:space:]]+',' ','g')))::uuid
        from public.offers order by id;
      create table public.history_prices(
        product_id integer references public.history_products, recorded_at timestamptz,
        price_rub numeric, price_usd numeric, price_byn numeric, qty text, is_available boolean,
        primary key(product_id,recorded_at)
      );
      create table public.history_supplier_settings(
        pricelist_id bigint, recorded_at timestamptz, fx_rate numeric, usd_to_rub_rate numeric,
        markup_pct numeric, rub_discount_pct numeric, usd_discount_pct numeric,
        use_global_rates boolean, is_active boolean, primary key(pricelist_id,recorded_at)
      );
      insert into public.history_supplier_settings values
        (1,now()-interval '10 days',.04,80,.25,0,0,true,true),
        (2,now()-interval '10 days',.04,80,.25,0,0,true,true),
        (3,now()-interval '10 days',.04,80,.25,0,0,true,true),
        (1,now()-interval '3 days',.05,80,.25,0,0,true,true),
        (2,now()-interval '1 day',.04,80,.25,0,0,true,false);
      insert into public.history_prices values
        (1,now()-interval '10 days',null,100,400,'1',true),
        (2,now()-interval '10 days',7000,null,350,'1',true),
        (3,now()-interval '10 days',12000,null,600,'1',true),
        (1,now()-interval '5 days',null,120,480,'1',true),
        (2,now()-interval '4 days',null,null,null,null,false),
        (2,now()-interval '2 days',6000,null,300,'2',true),
        (4,now()-interval '2 days',10,null,.5,'1',true),
        (5,now()-interval '2 days',0,null,0,'1',true),
        (6,now()-interval '2 days',20,null,1,'1',true);
    `);
    await db.exec(await readFile(new URL("../supabase/price_history_api.sql", import.meta.url), "utf8"));

    async function run(offer, period, role, uid) {
      await db.exec("reset role");
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid || ""]);
      await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({role, ...(uid ? {sub:uid} : {})})]);
      await db.exec("set role " + role);
      const { rows } = await db.query("select public.price_history_for_offer($1,$2) as result", [offer,period]);
      return rows[0].result;
    }

    const result = await run(11, "30d", "authenticated", CLIENT);
    assert.deepEqual(Object.keys(result).sort(), ["comparison_enabled","current","from","period","points","resolution","to"]);
    assert.equal(result.comparison_enabled, true);
    assert.equal(result.resolution, "events");
    assert.deepEqual(result.points.map(p => [p.minimum_byn, p.average_byn, p.maximum_byn]), [
      [350,450,600], [350,476.67,600], [480,540,600], [600,600,600], [300,500,600], [600,600,600], [600,600,600]
    ]);
    assert.deepEqual(result.current, {minimum_byn:600,average_byn:600,maximum_byn:600});
    const samePN = await run(33, "30d", "authenticated", CLIENT);
    assert.deepEqual(samePN.points.map(p => [p.minimum_byn,p.average_byn,p.maximum_byn]),
      result.points.map(p => [p.minimum_byn,p.average_byn,p.maximum_byn]));
    // Tie (11 and 33 are both 600), fallback brand-as-PN and quote/invalid PNs.
    const { rows: primary } = await db.query("select public.price_analysis_primary_offers(array[11,33,44,55,66]::bigint[]) as ids");
    assert.deepEqual(primary[0].ids.map(Number), [11]);
    const { rows: filtered } = await db.query("select public.price_analysis_primary_offers(array[33]::bigint[]) as ids");
    assert.deepEqual(filtered[0].ids, [], "winning offer outside current page must not be replaced");
    assert.ok(Date.parse(result.points[0].at) > Date.parse(result.from), "must not invent pre-observation history");
    for (const point of result.points) assert.deepEqual(Object.keys(point).sort(), ["at","average_byn","maximum_byn","minimum_byn"]);
    const shortPeriod = await run(11, "7d", "authenticated", CLIENT);
    assert.equal(shortPeriod.points[0].at, shortPeriod.from, "carry forward last known price at period boundary");
    assert.equal(shortPeriod.points[0].minimum_byn, 350);

    const admin = await run(11, "30d", "authenticated", ADMIN);
    assert.equal(admin.admin_series.length, 3, "different brand and name must match same valid PN, fallback excluded");
    assert.equal(admin.admin_series[0].supplier, "Supplier A");
    assert.equal(admin.admin_series[0].selected, true);
    assert.equal(admin.admin_series[0].points.at(-1).price_usd, 120);
    assert.equal(admin.admin_series[0].points.at(-1).fx_rate, 0.05);
    assert.equal(admin.admin_series[0].points.at(-1).sale_byn, 600);

    const unknown = await run(44, "6m", "authenticated", CLIENT);
    assert.equal(unknown.comparison_enabled, false);
    assert.equal(unknown.points.at(-1).minimum_byn, .63);
    const quote = await run(55, "30d", "authenticated", CLIENT);
    assert.equal(quote.points.at(-1).minimum_byn, null, "zero is not a real sale price");

    const guest = await run(11, "30d", "anon", "");
    assert.deepEqual(Object.keys(guest).sort(), Object.keys(result).sort());
    assert.deepEqual(guest.points.map(p => [p.minimum_byn,p.average_byn,p.maximum_byn]),
      result.points.map(p => [p.minimum_byn,p.average_byn,p.maximum_byn]));
    // Defense in depth: even an anonymized test claim with an admin UID
    // must not receive supplier data unless the JWT database role is authenticated.
    const anonWithAdminId = await run(11, "30d", "anon", ADMIN);
    assert.equal("admin_series" in anonWithAdminId, false);
    const noUid = await run(11, "30d", "authenticated", "");
    assert.equal("admin_series" in noUid, false);
    await assert.rejects(run(11, "1y", "authenticated", CLIENT), /Invalid history period/);
    await assert.rejects(run(9999, "7d", "authenticated", CLIENT), /Offer not found/);

    await db.exec("reset role");
    // Run the production role-check script with the fixture's supplier ID.
    const realCheck = await readFile(new URL("../supabase/price_history_api_check.sql", import.meta.url), "utf8");
    await db.exec(realCheck.replace("o.pricelist_id = 27", "o.pricelist_id = 1"));
    await db.exec(` 
      insert into public.history_prices
      select 1, now() - interval '12 hours' + i * interval '1 minute', null, 130 + i / 1000.0, null, '1', true
      from generate_series(1,510) i
    `);
    const daily = await run(11, "30d", "authenticated", CLIENT);
    assert.equal(daily.resolution, "daily", "busy history uses bounded daily sampling");
    assert.ok(daily.points.length <= 32);
  } finally { await db.close(); }
});
