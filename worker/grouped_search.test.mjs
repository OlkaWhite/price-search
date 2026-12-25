import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createClient} from '@supabase/supabase-js';
import {createNormalizedSearchPlan} from '../lib/normalizedSearch.mjs';
import {groupedRpcArgs,unwrapGroupedOffers,mergeGroupDetails} from '../lib/groupedSearch.mjs';
import {EMPTY_FILTERS} from '../lib/searchFilters.mjs';
const sql=await readFile(new URL('../supabase/search_offers_grouped_v1.sql',import.meta.url),'utf8');

test('group globally before pagination; lowest positive price, exact PN, filters, expansions and guest masking',async()=>{
 const db=new PGlite();
 try {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE other_user;
    CREATE FUNCTION public.can_view_supplier_data() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_user='authenticated'$$;
    CREATE TABLE public.source_offers(id int primary key, brand text,pn text,name text,qty text,price_byn numeric,pricelist_name text,price_rub numeric,last_upload_at timestamptz DEFAULT now());
    INSERT INTO public.source_offers(id,brand,pn,name,qty,price_byn,pricelist_name,price_rub) VALUES
      (1,'Acme','PN-1','Монитор A','5',100,'Supplier A',100),
      (2,'Acme',' pn-1 ','Монитор B','0',50,'Supplier B',100),
      (3,'Other','PN-1','Монитор C','5',0,'Supplier C',100),
      (4,'Other','PN-1','Монитор D','транзит',null,'Supplier D',100),
      (5,'Acme','PN-1','Монитор E','5',60,'Supplier E',100),
      (6,'Acme','PN-1','Название отличается','5',10,'Supplier F',100),
      (7,'Acme','PN-10','Монитор другой','5',40,'Supplier G',100),
      (8,'Acme','N/A','Монитор без P/N','5',20,'Supplier A',100),
      (9,'Acme','N/A','Монитор другой без P/N','5',21,'Supplier B',100),
      (10,'Acme','Acme','Монитор без артикула','5',22,'Supplier B',100),
      (11,'Acme','ACME','Монитор без артикула 2','5',23,'Supplier B',100),
      (12,'Acme',null,'Монитор без P/N 3','5',24,'Supplier B',100),
      (13,'Acme','-','Монитор без P/N 4','5',25,'Supplier B',100),
      (14,'Acme','PN-2','Кабель для монитора','5',1,'Supplier B',100),
      (15,'Kingston','KVR-32','DDR5 32GB','5',100,'Supplier B',100),
      (16,'Kingston',' kvr-32 ','DDR 5 32 ГБ','5',90,'Supplier C',100),
      (17,'Kingston','KVR-132','DDR5 132GB','5',1,'Supplier C',100);
    INSERT INTO public.source_offers(id,brand,pn,name,qty,price_byn,pricelist_name,price_rub)
      SELECT i,'Acme','MON-'||i,'Монитор '||i,'1',100+i,'Supplier X',50 FROM generate_series(100,160) i;
    CREATE VIEW public.offers_view AS SELECT id,brand,pn,name,qty,price_byn,
      pricelist_name,
      CASE WHEN current_user='authenticated' THEN price_rub END AS price_rub,last_upload_at FROM public.source_offers;
    GRANT SELECT ON public.offers_view TO anon,authenticated;
  `);
  await db.exec(sql);
  const meta=await db.query("SELECT prosecdef, provolatile FROM pg_proc WHERE proname='search_offers_grouped_v1'");assert.equal(meta.rows[0].prosecdef,false);assert.equal(meta.rows[0].provolatile,'s');
  const call=async(query,{filters=EMPTY_FILTERS,brand='ALL',offset=0,limit=51,key=null,brands=['Acme','Kingston']}={})=>{
    const args=groupedRpcArgs(createNormalizedSearchPlan(query,brands,filters),brand,filters,offset,limit,key);
    const {rows}=await db.query('SELECT * FROM public.search_offers_grouped_v1($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)', Object.values(args));return unwrapGroupedOffers(rows);
  };
  await db.exec('SET ROLE anon');
  const first=await call('монитор',{limit:50}),next=await call('монитор',{offset:50,limit:50}); const all=[...first,...next];
  assert.equal(first.length,50);assert.equal(new Set(all.map(r=>r.group_key)).size,all.length);assert.equal(all.length,70);
  const one=all.find(r=>r.group_key==='pn:pn-1');assert.equal(one.id,2);assert.equal(one.offer_count,5);assert.equal(one.price_byn,50);
  assert.equal(all.filter(r=>r.group_key.startsWith('id:')).length,6);
  assert.equal(all.at(-1).id,14,'related accessory after direct priced monitor groups');
  assert.ok(all.every(r=>r.pricelist_name===null && !Object.hasOwn(r,'price_rub')));
  const expanded=await call('монитор',{key:'pn:pn-1'});assert.deepEqual(expanded.map(r=>r.id),[2,5,1,3,4]);
  assert.deepEqual(mergeGroupDetails([],expanded,one.id).map(r=>r.id),[5,1,3,4]);
  const stock=await call('монитор',{filters:{...EMPTY_FILTERS,inStock:true},key:'pn:pn-1'});assert.deepEqual(stock.map(r=>r.id),[5,1,3]);
  const priced=await call('монитор',{filters:{...EMPTY_FILTERS,priced:true},key:'pn:pn-1'});assert.deepEqual(priced.map(r=>r.id),[2,5,1]);
  const brand=await call('монитор',{brand:'Other',key:'pn:pn-1'});assert.deepEqual(brand.map(r=>r.id),[3,4]);
  const exact=await call('PN-1',{filters:{...EMPTY_FILTERS,exactPn:true}});assert.equal(exact.length,1);assert.equal(exact[0].id,6);assert.equal(exact[0].offer_count,6);
  const norm=await call('Kingston DDR 5 32 ГБ');assert.equal(norm.length,1);assert.equal(norm[0].id,16);assert.equal(norm[0].offer_count,2);
  const detailNorm=await call('Kingston DDR5 32GB',{key:'pn:kvr-32'});assert.deepEqual(detailNorm.map(r=>r.id),[16,15]);
  await db.exec('RESET ROLE; SET ROLE authenticated');assert.equal((await call('PN-1',{filters:{...EMPTY_FILTERS,exactPn:true}}))[0].pricelist_name,'Supplier F');
  await db.exec('RESET ROLE; SET ROLE other_user');await assert.rejects(call('монитор'),/permission denied/);
 } finally {await db.close();}
});

test('group RPC uses same filters, cursor and normalized groups; details merge idempotently',async()=>{
 let request;const client=createClient('https://example.invalid','fixture',{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:async(url,init)=>{request={url:new URL(url),body:JSON.parse(init.body)};return new Response('[]',{status:200,headers:{'Content-Type':'application/json'}})}}});
 const filters={...EMPTY_FILTERS,inStock:true};const plan=createNormalizedSearchPlan('SSD 1 ТБ',[],filters);
 const args=groupedRpcArgs(plan,'ALL',filters,50,51,'pn:a-123');await client.rpc('search_offers_grouped_v1',args);
 assert.equal(request.body.p_group_key,'pn:a-123');assert.equal(request.body.p_offset,50);assert.equal(request.body.p_limit,51);assert.equal(request.body.p_patterns.length,2);assert.equal(request.body.p_in_stock,true);
 assert.deepEqual(mergeGroupDetails([{id:2}],[{id:1},{id:'2'},{id:3}],1).map(r=>r.id),[2,3]);
});
