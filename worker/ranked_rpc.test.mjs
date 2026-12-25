import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createClient} from '@supabase/supabase-js';
import {createSearchPlan,rankedRpcArgs} from '../lib/smartSearch.mjs';
import {EMPTY_FILTERS} from '../lib/searchFilters.mjs';

const sql=await readFile(new URL('../supabase/search_offers_ranked_v1.sql',import.meta.url),'utf8');

test('additive RPC: global price and title order, cross-field tokens, exact P/N, filters and invoker rights',async()=>{
 const db=new PGlite();
 try {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE other_user;
    CREATE TABLE public.source_offers(id int primary key, brand text,pn text,name text,qty text,price_byn numeric,pricelist_name text,price_rub numeric,last_upload_at timestamptz DEFAULT now());
    INSERT INTO public.source_offers(id,brand,pn,name,qty,price_byn,pricelist_name,price_rub) VALUES
      (1,'Samsung','A-12.5+(_)*','SSD накопитель 1TB','5',500,'private supplier',100),
      (2,'Samsung','B-12.5+(_)*','Кабель для SSD 1TB','0',8,'private supplier',100),
      (3,'Other','A-12X5+(_)*','SSD 1TB','есть',90,'private supplier',100),
      (4,'Other','OTHER','Мониторинг электропитания','5',1,'private supplier',100),
      (5,'Other','CAB','Кабель для монитора','5',2,'private supplier',100),
      (6,'Samsung','MON','ЖК монитор Samsung','5',100,'private supplier',100),
      (7,'Other','UNKNOWN','Монитор по запросу','транзит',0,'private supplier',100),
      (8,'Other','NULL','Монитор по запросу','нет',null,'private supplier',100);
    INSERT INTO public.source_offers(id,brand,pn,name,qty,price_byn,pricelist_name,price_rub)
      SELECT i,'Other','MON-'||i,'Монитор '||i,'1',100+i,'private supplier',50 FROM generate_series(10,55) i;
    CREATE VIEW public.offers_view AS SELECT id,brand,pn,name,qty,price_byn,
      CASE WHEN current_user='authenticated' THEN pricelist_name END AS pricelist_name,
      CASE WHEN current_user='authenticated' THEN price_rub END AS price_rub,last_upload_at FROM public.source_offers;
    GRANT SELECT ON public.offers_view TO anon,authenticated;
  `);
  await db.exec(sql);
  const meta=await db.query("SELECT prosecdef, provolatile FROM pg_proc WHERE proname='search_offers_ranked_v1'");
  assert.equal(meta.rows[0].prosecdef,false);assert.equal(meta.rows[0].provolatile,'s');
  const call=async(query,{filters=EMPTY_FILTERS,brand='ALL',offset=0,limit=51,brands=['Samsung','Other']}={})=>{
    const args=rankedRpcArgs(createSearchPlan(query,brands,filters),brand,filters,offset,limit);
    const {rows}=await db.query('SELECT * FROM public.search_offers_ranked_v1($1,$2,$3,$4,$5,$6,$7,$8,$9)',Object.values(args));return rows;
  };
  await db.exec('SET ROLE anon');
  const a=await call('Samsung SSD 1TB');
  assert.deepEqual(a.map(r=>r.id),[1,2]);
  assert.deepEqual((await call('1TB SSD Samsung')).map(r=>r.id),[1,2]);
  assert.ok(a.every(r=>r.pricelist_name===null&&r.price_rub===null));
  const exact=await call('A-12.5+(_)*',{filters:{...EMPTY_FILTERS,exactPn:true}});
  assert.deepEqual(exact.map(r=>r.id),[1]);
  assert.deepEqual((await call('Samsung SSD 1TB',{filters:{...EMPTY_FILTERS,inStock:true}})).map(r=>r.id),[1]);
  assert.deepEqual((await call('SSD 1TB',{brand:'Other'})).map(r=>r.id),[3]);
  const p1=await call('монитор',{limit:50}); const p2=await call('монитор',{offset:50,limit:50});
  assert.equal(p1.length,50);assert.equal(p2.length,1);
  assert.equal(p1[0].id,6);assert.deepEqual(p1.slice(-3).map(r=>r.id),[4,5,7]);
  assert.equal(p2[0].id,8);assert.ok(p1.slice(0,49).every(r=>Number(r.price_byn)>0));
  assert.equal(new Set([...p1,...p2].map(r=>r.id)).size,51);
  assert.equal((await call('монитор',{filters:{...EMPTY_FILTERS,priced:true}})).length,49);
  assert.equal((await call('')).length,0);
  await assert.rejects(call('монитор',{limit:52}),/Invalid search parameters/);
  await assert.rejects(db.query("SELECT * FROM public.search_offers_ranked_v1(ARRAY[$1::text],ARRAY[]::text[],NULL,NULL,false,false,NULL,0,51)", ["a'; DROP TABLE public.source_offers; --"]),/Invalid search term/);
  await db.exec('RESET ROLE; SET ROLE authenticated');
  assert.equal((await call('A-12.5+(_)*',{filters:{...EMPTY_FILTERS,exactPn:true}}))[0].pricelist_name,'private supplier');
  await db.exec('RESET ROLE; SET ROLE other_user');
  await assert.rejects(call('монитор'),/permission denied/);
  await db.exec('RESET ROLE');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.source_offers')).rows[0].n,54);
 } finally {await db.close();}
});

test('frontend sends single ranked RPC, bounded lookahead and existing quick filters',async()=>{
 let request;
 const client=createClient('https://example.invalid','fixture',{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:async(url,init)=>{request={url:new URL(url),body:JSON.parse(init.body)};return new Response('[]',{status:200,headers:{'Content-Type':'application/json'}})}}});
 const filters={exactPn:true,priced:true,inStock:true};
 const args=rankedRpcArgs(createSearchPlan('A-12.5+(_)*',[],filters),'Samsung',filters,50,51);
 await client.rpc('search_offers_ranked_v1',args).select('id,brand,pn,name,qty,price_byn,last_upload_at');
 assert.ok(request.url.pathname.endsWith('/rpc/search_offers_ranked_v1'));
 assert.equal(request.body.p_offset,50);assert.equal(request.body.p_limit,51);
 assert.equal(request.body.p_brand,'Samsung');assert.equal(request.body.p_in_stock,true);assert.equal(request.body.p_priced,true);assert.equal(request.body.p_name_priority,null);
 assert.ok(request.body.p_exact_pattern.includes('\\+'));
 assert.ok(!request.url.searchParams.get('select').includes('pricelist_name'));
});
