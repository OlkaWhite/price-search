import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createClient} from '@supabase/supabase-js';
import {createNormalizedSearchPlan,applyNormalizedTextSearch,normalizedRpcArgs} from '../lib/normalizedSearch.mjs';
import {EMPTY_FILTERS} from '../lib/searchFilters.mjs';
const sql=await readFile(new URL('../supabase/search_offers_normalized_v2.sql',import.meta.url),'utf8');

test('equivalent units, literal part numbers, and semantically distinct protocols',()=>{
 for(const q of ['32GB','32 GB','32 ГБ','32 гигабайта']) assert.deepEqual(createNormalizedSearchPlan(q).semanticPatterns,createNormalizedSearchPlan('32GB').semanticPatterns);
 for(const q of ['1TB','1 ТБ','1.0 TB']) assert.deepEqual(createNormalizedSearchPlan(q).semanticPatterns,createNormalizedSearchPlan('1TB').semanticPatterns);
 assert.deepEqual(createNormalizedSearchPlan('3,84 ТБ').semanticPatterns,createNormalizedSearchPlan('3.84TB').semanticPatterns);
 assert.notDeepEqual(createNormalizedSearchPlan('32GB').semanticPatterns,createNormalizedSearchPlan('64GB').semanticPatterns);
 assert.notDeepEqual(createNormalizedSearchPlan('1TB').semanticPatterns,createNormalizedSearchPlan('1000GB').semanticPatterns);
 for(const q of ['SSD','твердотельный накопитель','solid-state drive']) assert.deepEqual(createNormalizedSearchPlan(q).semanticPatterns,createNormalizedSearchPlan('SSD').semanticPatterns);
 for(const q of ['HDD','жёсткий диск','жесткий диск','hard disk drive']) assert.deepEqual(createNormalizedSearchPlan(q).semanticPatterns,createNormalizedSearchPlan('HDD').semanticPatterns);
 assert.deepEqual(createNormalizedSearchPlan('NVMe').semanticPatterns,createNormalizedSearchPlan('NVM Express').semanticPatterns);
 assert.equal(createNormalizedSearchPlan('Apple M2').semanticPatterns.length,0);
 assert.equal(createNormalizedSearchPlan('MZ-32GB').semanticPatterns.length,0);
 assert.equal(createNormalizedSearchPlan('32GB',[],{...EMPTY_FILTERS,exactPn:true}).semanticPatterns.length,0);
});

test('normalized RPC on real PostgreSQL semantics: capacity boundaries, aliases, metadata brand, exact PN untouched',async()=>{
 const db=new PGlite();
 try {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE other_user;
    CREATE TABLE public.source_offers(id int primary key, brand text,pn text,name text,qty text,price_byn numeric,pricelist_name text,price_rub numeric,last_upload_at timestamptz DEFAULT now());
    INSERT INTO public.source_offers(id,brand,pn,name,qty,price_byn,pricelist_name,price_rub) VALUES
      (1,'Kingston','A1','DDR5 32GB','5',30,'private',100),
      (2,'Kingston','A2','DDR 5 32 ГБ','5',40,'private',100),
      (3,'Kingston','A3','DDR-5 32 GB','5',20,'private',100),
      (4,'Kingston','A4','DDR5 132GB','5',1,'private',100),
      (5,'Kingston','A5','DDR5 320GB','5',1,'private',100),
      (6,'Kingston','A6','DDR4 32GB','5',1,'private',100),
      (7,'Kingston','A7','DDR5 32GB/s','5',1,'private',100),
      (8,'Kingston','A8','DDR5 32 GB /s','5',1,'private',100),
      (9,'Samsung','S1','Твердотельный накопитель 1 ТБ NVMe M.2','5',90,'private',100),
      (10,'Samsung','S2','SSD 1TB SATA','5',10,'private',100),
      (11,'Samsung','S3','SSD 11TB NVMe','5',1,'private',100),
      (12,'Samsung','S4','SSD 1.5TB NVMe','5',1,'private',100),
      (13,'Samsung','S5','SSD 1000GB NVMe','5',1,'private',100),
      (14,'Samsung','S6','SSD 1.0 TB NVM Express M2','5',100,'private',100),
      (15,'Samsung','3,84T','Жёсткий диск 3,84 ТБ','5',50,'private',100),
      (16,'Samsung','3.84T','HDD 3.84TB','5',0,'private',100),
      (17,'Samsung','S7','SSD 3.840 TB','5',60,'private',100),
      (18,'Samsung','32GB','Other product','5',null,'private',100);
    CREATE VIEW public.offers_view AS SELECT id,brand,pn,name,qty,price_byn,
      CASE WHEN current_user='authenticated' THEN pricelist_name END AS pricelist_name,
      CASE WHEN current_user='authenticated' THEN price_rub END AS price_rub,last_upload_at FROM public.source_offers;
    GRANT SELECT ON public.offers_view TO anon,authenticated;
  `);
  await db.exec(sql);
  const meta=await db.query("SELECT prosecdef, provolatile FROM pg_proc WHERE proname='search_offers_normalized_v2'");assert.equal(meta.rows[0].prosecdef,false);assert.equal(meta.rows[0].provolatile,'s');
  const call=async(query,{filters=EMPTY_FILTERS,brand='ALL',offset=0,limit=51,brands=['Samsung','Kingston']}={})=>{
    const args=normalizedRpcArgs(createNormalizedSearchPlan(query,brands,filters),brand,filters,offset,limit);
    const {rows}=await db.query('SELECT * FROM public.search_offers_normalized_v2($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[args.p_tokens,args.p_brand_tokens,args.p_exact_pattern,args.p_brand,args.p_in_stock,args.p_priced,args.p_name_priority,args.p_offset,args.p_limit,args.p_patterns||[],args.p_hints||[]]);return rows;
  };
  await db.exec('SET ROLE anon');
  assert.deepEqual((await call('Kingston DDR5 32GB')).map(r=>r.id).sort((a,b)=>a-b),[1,2,3]);
  assert.deepEqual((await call('32 ГБ DDR 5 Kingston')).map(r=>r.id).sort((a,b)=>a-b),[1,2,3]);
  const s=await call('Samsung SSD 1TB NVMe M.2');assert.deepEqual(s.map(r=>r.id),[9,14]);assert.ok(s.every(r=>r.pricelist_name===null&&r.price_rub===null));
  assert.deepEqual((await call('Samsung SSD 1 ТБ')).map(r=>r.id).sort((a,b)=>a-b),[9,10,14]);
  assert.deepEqual((await call('HDD 3.84TB')).map(r=>r.id),[15,16]);
  assert.deepEqual((await call('HDD 3,84 ТБ',{filters:{...EMPTY_FILTERS,priced:true}})).map(r=>r.id),[15]);
  assert.deepEqual((await call('3.84 TB')).map(r=>r.id),[15,17,16]);
  assert.deepEqual((await call('32GB')).map(r=>r.id).sort((a,b)=>a-b),[1,2,3,6,18]);
  assert.deepEqual((await call('32GB',{filters:{...EMPTY_FILTERS,exactPn:true}})).map(r=>r.id),[18]);
  const first=await call('Kingston DDR5 32GB',{limit:2}); const next=await call('Kingston DDR5 32GB',{offset:2,limit:2}); assert.deepEqual([...first,...next].map(r=>r.id).sort((a,b)=>a-b),[1,2,3]);
  await db.exec('RESET ROLE; SET ROLE other_user');await assert.rejects(call('32GB'),/permission denied/);
 } finally {await db.close();}
});

test('RPC params preserve patterns and brand query uses same groups',async()=>{
 const seen=[]; const client=createClient('https://example.invalid','fixture',{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:async(url,init)=>{seen.push({url:new URL(url),body:init.body?JSON.parse(init.body):null});return new Response('[]',{status:200,headers:{'Content-Type':'application/json'}})}}});
 const plan=createNormalizedSearchPlan('SSD 1 ТБ',['Samsung']);const args=normalizedRpcArgs(plan,'ALL',EMPTY_FILTERS,0,51);
 assert.deepEqual(args.p_tokens,[]);assert.equal(args.p_exact_pattern,null);assert.equal(args.p_patterns.length,2);
 await client.rpc('search_offers_normalized_v2',args).select('id');await applyNormalizedTextSearch(client.from('offers_view').select('brand'),plan);
 assert.equal(seen[0].body.p_patterns.length,2);assert.equal(seen[1].url.searchParams.getAll('or').length,2);
 assert.ok(seen[1].url.searchParams.getAll('or').every(x=>x.startsWith('(pn.imatch."')));
});
