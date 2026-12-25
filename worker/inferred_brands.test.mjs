import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {loadInferredBrands} from '../lib/inferredBrands.mjs';
test('inference is display-only, only literal placeholders request lookup; abort and unrelated ids are ignored',async()=>{
 const source=[{id:1,brand:'brand'},{id:2,brand:'Intel'},{id:3,brand:'Не определён'},{id:4,brand:' BRAND '}];
 let state={},asked;
 const controller=new AbortController();
 await loadInferredBrands({rows:source,signal:controller.signal,lookup:async ids=>{asked=ids;return{data:[{offer_id:1,inferred_brand:'INTEL'},{offer_id:2,inferred_brand:'HP'},{offer_id:4,inferred_brand:'brand'}]}},update:up=>state=up(state)});
 assert.deepEqual(asked,['1','4']);assert.deepEqual(state,{'1':'Intel'});assert.equal(source[0].brand,'brand');
 await loadInferredBrands({rows:source,signal:controller.signal,lookup:async()=>{controller.abort();return{data:[{offer_id:4,inferred_brand:'HP'}]}},update:up=>state=up(state)});
 assert.deepEqual(state,{'1':'Intel'});
});
test('SQL inference requires exact PN, unique reference brand and unique prefix title; never exposes supplier or prices',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE other_user;
  CREATE TABLE public.source_offers(id bigint primary key, brand text,pn text,name text,price_byn numeric,pricelist_id bigint,active boolean DEFAULT true);
  CREATE VIEW public.offers_view AS SELECT id,brand,pn,name,price_byn,CASE WHEN current_user='authenticated' THEN pricelist_id END AS pricelist_id FROM public.source_offers WHERE active;
  GRANT SELECT ON public.offers_view TO anon,authenticated;
  INSERT INTO public.source_offers(id,brand,pn,name,price_byn,pricelist_id,active) VALUES
  (1,'brand','ABC123','Intel processor',1,20,true),
  (2,'INTEL','abc123','processor',2,3,true),
  (3,' Intel ','ABC123','processor',3,4,true),
  (4,'brand','XYZ456','HP cartridge for Canon',1,20,true),
  (5,'HP','XYZ456','cartridge',2,3,true),
  (6,'brand','ZZZ789','HP printer',1,20,true),
  (7,'HP','ZZZ789','printer',2,3,true),
  (8,'Canon','ZZZ789','printer',2,4,true),
  (9,'brand','NOM100','Asus monitor',1,20,true),
  (10,'Asus','DIFF100','monitor',2,3,true),
  (11,'brand','NO100','monitor Intel',1,20,true),
  (12,'Intel','NO100','monitor',2,3,true),
  (13,'Не определён','Q123','Intel monitor',1,24,true),
  (14,'Intel','Q123','monitor',2,3,true),
  (15,'brand','0000','Intel monitor',1,20,true),
  (16,'Intel','0000','monitor',2,3,true),
  (17,'brand','A+B100','HP monitor',1,20,false),
  (18,'HP','A+B100','monitor',2,3,true),
  (19,'brand','V123','HP monitor',1,20,true),
  (20,'HP','V123','monitor',2,3,false),
  (21,'brand','D100','Dahua camera',1,20,true),
  (22,'Dahua','D100','camera',2,3,true),
  (23,'brand','H100','HP printer',1,20,true),
  (24,'HPE','H100','server',2,3,true);`);
  await db.exec(await readFile(new URL('../supabase/infer_placeholder_brand_v1.sql',import.meta.url),'utf8'));
  const check=ids=>db.query('SELECT * FROM public.infer_placeholder_brand_v1($1)',[ids]);
  await db.exec('SET ROLE anon');
  const r=await check([1,4,6,9,11,13,15,17,19,21,23,2,999]);
  assert.deepEqual(r.rows,[{offer_id:1,inferred_brand:'Intel'},{offer_id:21,inferred_brand:'Dahua'}]);
  assert.equal((await check([])).rows.length,0);
  await assert.rejects(check(Array.from({length:52},(_,i)=>i+1)),/Invalid offer ids/);
  await db.exec('RESET ROLE; SET ROLE authenticated');assert.deepEqual((await check([1,21])).rows,r.rows);
  await db.exec('RESET ROLE; SET ROLE other_user');await assert.rejects(check([1]),/permission denied/);
 }finally{await db.close()}
});
