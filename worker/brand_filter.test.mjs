import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {EMPTY_FILTERS} from '../lib/searchFilters.mjs';
import {createNormalizedSearchPlan} from '../lib/normalizedSearch.mjs';
import {brandKey, canonicalBrand, mergeBrandLabels, brandFilterPattern} from '../lib/brandCanonical.mjs';
import {brandSearchArgs,brandedGroupedArgs} from '../lib/brandSearch.mjs';
import {unwrapGroupedOffers} from '../lib/groupedSearch.mjs';
test('only case and whitespace normalized, punctuation and similar manufacturers remain distinct',()=>{
 assert.equal(brandKey('  KONICA   Minolta '),'konica minolta');
 assert.equal(canonicalBrand('INTEL'),'Intel');
 assert.equal(canonicalBrand('CISCO'),'Cisco');
 assert.deepEqual(mergeBrandLabels(['Cisco','CISCO','Intel',' INTEL ','HP','HPE','A-DATA','ADATA']),['A-DATA','ADATA','Cisco','HP','HPE','Intel']);
 assert.equal(mergeBrandLabels(['Brand',' brand ']).length,1);
 assert.equal(brandFilterPattern('G.SKILL'),'^[[:space:]]*g\\.skill[[:space:]]*$');
});
test('brand endpoint filters literal variants before pagination and grouping, respects stock, normalized search and masking',async()=>{
 const db=new PGlite();
 try {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE other_user;
  CREATE FUNCTION public.can_view_supplier_data() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_user='authenticated'$$;
  CREATE TABLE public.source_offers(id int primary key, brand text,pn text,name text,qty text,price_byn numeric,pricelist_name text,price_rub numeric,last_upload_at timestamptz DEFAULT now());
  CREATE VIEW public.offers_view AS SELECT id,brand,pn,name,qty,price_byn,CASE WHEN current_user='authenticated' THEN pricelist_name END AS pricelist_name,CASE WHEN current_user='authenticated' THEN price_rub END AS price_rub,last_upload_at FROM public.source_offers;
  GRANT SELECT ON public.offers_view TO anon,authenticated;
  INSERT INTO public.source_offers(id,brand,pn,name,qty,price_byn,pricelist_name,price_rub) VALUES
  (1,'Intel','P1','Intel DDR5 32GB','5',10,'private supplier',10),
  (2,'INTEL','P1','DDR 5 32 ГБ','*',11,'private supplier',11),
  (3,' intel ','P2','DDR5 32GB','0',12,'private supplier',12),
  (4,'Intellect','P1','DDR5 32GB','5',1,'private supplier',1),
  (5,'Intel','P3','DDR5 132GB','5',13,'private supplier',13),
  (6,'A+B (x)','X1','fixture','2',1,'private supplier',1),
  (7,'AB x','X2','fixture','2',2,'private supplier',2),
  (8,'Konica Minolta','K1','fixture','2',1,'private supplier',1),
  (9,'KONICA   MINOLTA','K1','fixture','2',2,'private supplier',2),
  (10,'Konica','K2','fixture','2',3,'private supplier',3),
  (11,'HP','H1','fixture','2',1,'private supplier',1),
  (12,'HPE','H1','fixture','2',1,'private supplier',1);`);
  for(const name of ['search_offers_brand_v1','search_offers_grouped_brand_v1'])await db.exec(await readFile(new URL('../supabase/'+name+'.sql',import.meta.url),'utf8'));
  const rpc=(args,name)=>db.query('SELECT * FROM public.'+name+'('+Object.values(args).map((_,i)=>'$'+(i+1)).join(',')+')',Object.values(args));
  const call=async(brand,query='',filters=EMPTY_FILTERS,offset=0,limit=51)=>{
    const args=brandSearchArgs(createNormalizedSearchPlan(query,['Intel','HP'],filters),brand,filters,offset,limit);
    return (await rpc(args,'search_offers_brand_v1')).rows
  };
  await db.exec('SET ROLE anon');
  assert.deepEqual((await call('intel','',EMPTY_FILTERS,0,2)).map(r=>r.id),[1,2]);
  assert.deepEqual((await call('intel','',EMPTY_FILTERS,2,2)).map(r=>r.id),[3,5]);
  assert.deepEqual((await call('intel','DDR 5 32 ГБ')).map(r=>r.id).sort((a,b)=>a-b),[1,2,3]);
  assert.deepEqual((await call('intel','',{...EMPTY_FILTERS,inStock:true})).map(r=>r.id),[1,5]);
  assert.deepEqual((await call('intel','',{...EMPTY_FILTERS,stockWide:true})).map(r=>r.id),[1,2,5]);
  assert.deepEqual((await call('A+B (x)')).map(r=>r.id),[6]);
  assert.deepEqual((await call('Konica Minolta')).map(r=>r.id),[8,9]);
  assert.deepEqual((await call('HP')).map(r=>r.id),[11]);
  assert.ok((await call('intel')).every(r=>r.pricelist_name===null&&r.price_rub===null));
  const wide={...EMPTY_FILTERS,stockWide:true};const plan=createNormalizedSearchPlan('',[],wide);
  const grp=async(key=null)=>unwrapGroupedOffers((await rpc(brandedGroupedArgs(plan,'intel',wide,0,51,key),'search_offers_grouped_brand_v1')).rows);
  const g=await grp();assert.equal(g.length,2);assert.equal(g[0].offer_count,2);assert.equal(g[0].brand,'Intel');assert.equal(g[0].pricelist_name,null);
  assert.deepEqual((await grp('pn:p1')).map(r=>r.id),[1,2]);
  assert.ok((await grp('pn:p1')).every(r=>r.pricelist_name===null&&!Object.hasOwn(r,'price_rub')));
  await db.exec('RESET ROLE; SET ROLE authenticated');assert.equal((await call('intel'))[0].pricelist_name,'private supplier');
  await db.exec('RESET ROLE; SET ROLE other_user');await assert.rejects(call('intel'),/permission denied/);
 }finally{await db.close()}
});
