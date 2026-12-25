import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createClient} from '@supabase/supabase-js';
import {EMPTY_FILTERS, STOCK_PATTERN, WIDE_STOCK_PATTERN, isAvailable, matchesWideStock, toggleQuickFilter, applyQuickFilters} from '../lib/searchFilters.mjs';
import {createNormalizedSearchPlan, normalizedRpcArgs} from '../lib/normalizedSearch.mjs';
import {groupedRpcArgs, unwrapGroupedOffers} from '../lib/groupedSearch.mjs';
const positives=['1','>100','100+','Есть','>0'];
const conditional=['*','**','***','****','+','++','+++','++++','мало','Средне','Много','<10','1 006'];
const absent=['0','0+','<0','резерв','транзит','под заказ','предзаказ','нет','???','',null,'*****','a+','по запросу'];
test('strict mode unchanged; optional wider mode explicitly accepts supplier indicators',()=>{
 for(const qty of positives) {assert.equal(isAvailable(qty),true,qty);assert.equal(matchesWideStock(qty),true,qty)}
 for(const qty of conditional) {assert.equal(isAvailable(qty),false,qty);assert.equal(matchesWideStock(qty),true,qty)}
 for(const qty of absent) {assert.equal(isAvailable(qty),false,qty);assert.equal(matchesWideStock(qty),false,qty)}
 const strict=toggleQuickFilter({...EMPTY_FILTERS,priced:true},'inStock');
 const wide=toggleQuickFilter(strict,'stockWide');
 assert.deepEqual(wide,{...EMPTY_FILTERS,priced:true,stockWide:true});
 assert.deepEqual(toggleQuickFilter(wide,'inStock'),strict);
 assert.deepEqual(toggleQuickFilter(wide,'stockWide'),{...EMPTY_FILTERS,priced:true});
});
test('wide fallback and brand requests share the same full predicate',async()=>{
 let url;const client=createClient('https://example.invalid','fixture',{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:async(u)=>{url=new URL(u);return new Response('[]',{status:200,headers:{'Content-Type':'application/json'}})}}});
 await applyQuickFilters(client.from('offers_view').select('brand'),{...EMPTY_FILTERS,stockWide:true},'PN-1');
 assert.equal(url.searchParams.get('qty'),'imatch.'+WIDE_STOCK_PATTERN);
 await applyQuickFilters(client.from('offers_view').select('brand'),{...EMPTY_FILTERS,inStock:true},'PN-1');
 assert.equal(url.searchParams.get('qty'),'imatch.'+STOCK_PATTERN);
});
test('additive stock RPCs filter before paging/grouping, preserve exact P/N, normalized patterns and guest masking',async()=>{
 const db=new PGlite();
 try {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE other_user;
  CREATE FUNCTION public.can_view_supplier_data() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_user='authenticated'$$;
  CREATE TABLE public.source_offers(id int primary key, brand text,pn text,name text,qty text,price_byn numeric,pricelist_name text,price_rub numeric,last_upload_at timestamptz DEFAULT now());
  CREATE VIEW public.offers_view AS SELECT id,brand,pn,name,qty,price_byn,CASE WHEN current_user='authenticated' THEN pricelist_name END AS pricelist_name,CASE WHEN current_user='authenticated' THEN price_rub END AS price_rub,last_upload_at FROM public.source_offers;
  GRANT SELECT ON public.offers_view TO anon,authenticated;`);
  const vals=[...positives,...conditional,...absent];
  for(let i=0;i<vals.length;i++)await db.query('INSERT INTO public.source_offers(id,brand,pn,name,qty,price_byn,pricelist_name,price_rub) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[i+1,'Kingston','PN-1',i%2?'DDR5 32GB':'DDR 5 32 ГБ',vals[i],i+10,'private supplier',20]);
  await db.query("INSERT INTO public.source_offers VALUES(500,'Kingston','PN-2','DDR5 132GB','***',1,'private supplier',1,now())");
  for(const name of ['search_offers_ranked_v1','search_offers_normalized_v2','search_offers_grouped_v1','search_offers_stock_v1','search_offers_grouped_stock_v1']){
    const sql=await readFile(new URL('../supabase/'+name+'.sql',import.meta.url),'utf8');
    await db.exec(sql);
    if(name.includes('stock'))assert.ok(sql.includes(WIDE_STOCK_PATTERN));
  }
  await db.exec('SET ROLE anon');
  const wide={...EMPTY_FILTERS,stockWide:true,exactPn:true};const strict={...EMPTY_FILTERS,inStock:true,exactPn:true};
  const query=(args,name)=>db.query('SELECT * FROM public.'+name+'('+Object.values(args).map((_,i)=>'$'+(i+1)).join(',')+')',Object.values(args));
  const args=(q,filters,offset=0,limit=51)=>normalizedRpcArgs(createNormalizedSearchPlan(q,['Kingston'],filters),'ALL',filters,offset,limit);
  const a=await query(args('PN-1',wide,0,10),'search_offers_stock_v1');const b=await query(args('PN-1',wide,10,51),'search_offers_stock_v1');
  const all=[...a.rows,...b.rows];assert.deepEqual(all.map(r=>r.qty),[...positives,...conditional]);
  assert.ok(all.every(r=>r.pricelist_name===null&&r.price_rub===null));
  assert.deepEqual((await query(args('PN-1',strict),'search_offers_ranked_v1')).rows.map(r=>r.qty),positives);
  const normalized=await query(args('Kingston DDR 5 32 ГБ',{...wide,exactPn:false}),'search_offers_stock_v1');assert.equal(normalized.rows.length,all.length);
  const gp=(key=null)=>groupedRpcArgs(createNormalizedSearchPlan('PN-1',[],wide),'ALL',wide,0,51,key);
  const group=unwrapGroupedOffers((await query(gp(),'search_offers_grouped_stock_v1')).rows);
  assert.equal(group.length,1);assert.equal(group[0].offer_count,all.length);assert.equal(group[0].id,1);assert.equal(group[0].pricelist_name,null);
  const expanded=unwrapGroupedOffers((await query(gp('pn:pn-1'),'search_offers_grouped_stock_v1')).rows);
  assert.deepEqual(expanded.map(r=>r.qty),[...positives,...conditional]);assert.ok(expanded.every(r=>r.pricelist_name===null&&!Object.hasOwn(r,'price_rub')));
  await db.exec('RESET ROLE; SET ROLE authenticated');assert.equal((await query(args('PN-1',wide),'search_offers_stock_v1')).rows[0].pricelist_name,'private supplier');
  await db.exec('RESET ROLE; SET ROLE other_user');await assert.rejects(query(args('PN-1',wide),'search_offers_stock_v1'),/permission denied/);
 } finally {await db.close()}
});
