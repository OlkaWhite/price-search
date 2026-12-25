import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {brandFilterPattern} from '../lib/brandCanonical.mjs';
import {brandSearchArgs,brandedGroupedArgs} from '../lib/brandSearch.mjs';
import {createNormalizedSearchPlan} from '../lib/normalizedSearch.mjs';
import {EMPTY_FILTERS} from '../lib/searchFilters.mjs';
import {unwrapGroupedOffers} from '../lib/groupedSearch.mjs';
test('selected brand inference matches page hints and joins before pagination, stock and group expansion',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE other_user;
  CREATE FUNCTION public.can_view_supplier_data() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_user='authenticated'$$;
  CREATE TABLE public.source_offers(id bigint primary key, brand text,pn text,name text,qty text,price_byn numeric,pricelist_id bigint,pricelist_name text,price_rub numeric,last_upload_at timestamptz DEFAULT now(),active boolean DEFAULT true);
  CREATE VIEW public.offers_view AS SELECT id,brand,pn,name,qty,price_byn,CASE WHEN current_user='authenticated' THEN pricelist_id END AS pricelist_id,CASE WHEN current_user='authenticated' THEN pricelist_name END AS pricelist_name,CASE WHEN current_user='authenticated' THEN price_rub END AS price_rub,last_upload_at FROM public.source_offers WHERE active;
  GRANT SELECT ON public.offers_view TO anon,authenticated;
  INSERT INTO public.source_offers(id,brand,pn,name,qty,price_byn,pricelist_id,pricelist_name,price_rub,active) VALUES
  (1,'brand','ABC123','Intel DDR5 32GB','*',1,20,'S20',10,true),
  (2,'INTEL','abc123','DDR5 32GB','5',2,3,'S3',10,true),
  (3,' Intel ','ABC123','DDR5 32GB','5',3,4,'S4',10,true),
  (4,'brand','XYZ456','HP cartridge for Canon','2',1,20,'S20',10,true),
  (5,'HP','XYZ456','cartridge','2',2,3,'S3',10,true),
  (6,'brand','ZZZ789','HP printer','2',1,20,'S20',10,true),
  (7,'HP','ZZZ789','printer','2',2,3,'S3',10,true),
  (8,'Canon','ZZZ789','printer','2',2,4,'S4',10,true),
  (9,'brand','NOM100','Asus monitor','2',1,20,'S20',10,true),
  (10,'Asus','DIFF100','monitor','2',2,3,'S3',10,true),
  (11,'brand','NO100','monitor Intel','2',1,20,'S20',10,true),
  (12,'Intel','NO100','monitor','2',2,3,'S3',10,true),
  (13,'brand','D100','Dahua camera','2',1,20,'S20',10,true),
  (14,'Dahua','D100','camera','2',2,3,'S3',10,true),
  (15,'Intel','G100','DDR5 132GB','0',8,3,'S3',10,true),
  (16,'Intellect','ABC123','DDR5 32GB','2',1,3,'S3',10,true),
  (17,'brand','B100','Intel DDR5 32GB','1',4,20,'S20',10,true),
  (18,'Intel','B100','DDR 5 32 ГБ','1',5,3,'S3',10,true);`);
  // The competing Intellect offer deliberately prevents inference for ABC123.
  for(const name of ['infer_placeholder_brand_v1','infer_placeholder_brand_filter_v1','search_offers_inferred_brand_v1','search_offers_grouped_inferred_brand_v1'])await db.exec(await readFile(new URL('../supabase/'+name+'.sql',import.meta.url),'utf8'));
  const rpc=(args,name)=>db.query('SELECT * FROM public.'+name+'('+Object.values(args).map((_,i)=>'$'+(i+1)).join(',')+')',Object.values(args));
  const run=async(brand,query='',filters=EMPTY_FILTERS,offset=0,limit=51)=>{
    const args=brandSearchArgs(createNormalizedSearchPlan(query,['Intel','HP'],filters),brand,filters,offset,limit);
    return (await rpc(args,'search_offers_inferred_brand_v1')).rows
  };
  await db.exec('SET ROLE anon');
  const hints=(await db.query('SELECT * FROM public.infer_placeholder_brand_v1($1)',[[1,4,6,9,11,13,17]])).rows;
  assert.deepEqual(hints,[{offer_id:13,inferred_brand:'Dahua'},{offer_id:17,inferred_brand:'Intel'}]);
  const filter=(await db.query('SELECT * FROM public.infer_placeholder_brand_filter_v1($1)',[brandFilterPattern('intel')])).rows;
  assert.deepEqual(filter,[{offer_id:17,inferred_brand:'Intel'}]);
  assert.deepEqual((await db.query('SELECT * FROM public.infer_placeholder_brand_filter_v1($1)',[brandFilterPattern('brand')])).rows,[]);
  const first=await run('intel','',EMPTY_FILTERS,0,3),second=await run('intel','',EMPTY_FILTERS,3,3);
  assert.deepEqual([...first,...second].map(r=>r.id).sort((a,b)=>a-b),[2,3,12,15,17,18]);
  assert.ok([...first,...second].every(r=>r.pricelist_name===null&&r.price_rub===null&&r.pricelist_id===null));
  assert.deepEqual((await run('intel','DDR5 32GB',{...EMPTY_FILTERS,stockWide:true})).map(r=>r.id).sort((a,b)=>a-b),[2,3,17,18]);
  assert.deepEqual((await run('dahua')).map(r=>r.id),[13,14]);
  assert.deepEqual((await run('hp')).map(r=>r.id),[5,7]);
  const g=async(key=null)=>unwrapGroupedOffers((await rpc(brandedGroupedArgs(createNormalizedSearchPlan('',[],EMPTY_FILTERS),'intel',EMPTY_FILTERS,0,51,key),'search_offers_grouped_inferred_brand_v1')).rows);
  const grp=await g();assert.equal(grp.find(r=>r.group_key==='pn:b100').offer_count,2);assert.equal(grp.find(r=>r.group_key==='pn:b100').id,17);
  const children=await g('pn:b100');assert.deepEqual(children.map(r=>r.id),[17,18]);assert.ok(children.every(r=>r.pricelist_name===null&&!Object.hasOwn(r,'price_rub')&&!Object.hasOwn(r,'pricelist_id')));
  await db.exec('RESET ROLE; SET ROLE other_user');await assert.rejects(run('intel'),/permission denied/);
 }finally{await db.close()}
});
