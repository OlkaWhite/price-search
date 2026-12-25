import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { createClient } from '@supabase/supabase-js';
import {createSearchPlan,tokenizeSearch,applySmartTextSearch,applySearchTier,loadRankedPage} from '../lib/smartSearch.mjs';

test('multiword matching searches title and P/N and known brand independently of order',async()=>{
  const requests=[];
  const client=createClient('https://example.invalid','fixture',{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:async(url)=>{requests.push(new URL(url));return new Response('[]',{status:200,headers:{'Content-Type':'application/json'}})}}});
  const plan=createSearchPlan('Samsung SSD 1TB',['Samsung','Kingston']);
  assert.deepEqual(plan.tokens,['samsung','ssd','1tb']);
  assert.deepEqual(plan.brandTokens,['samsung']);
  assert.deepEqual(tokenizeSearch('  HP, 32GB 32gb ёж 1  '),['hp','32gb','ёж','1']);
  let req=applySmartTextSearch(client.from('offers_view').select('id'),plan);
  await applySearchTier(req,plan,plan.tiers[0]).range(0,50);
  const u=requests[0];
  assert.equal(u.searchParams.get('or'),'(and(or(pn.ilike.*samsung*,name.ilike.*samsung*,brand.ilike.*samsung*),or(pn.ilike.*ssd*,name.ilike.*ssd*),or(pn.ilike.*1tb*,name.ilike.*1tb*)))');
  assert.equal(u.searchParams.get('price_byn'),'gt.0');
  assert.equal(u.searchParams.get('name'),'imatch.'+plan.namePriority);
  assert.equal(u.searchParams.get('limit'),'51');
  await applySearchTier(applySmartTextSearch(client.from('offers_view').select('id'),plan),plan,plan.tiers[3]).range(0,50);
  assert.equal(requests[1].searchParams.getAll('or').length,3);
  assert.ok(requests[1].searchParams.getAll('or').includes('(price_byn.lte.0,price_byn.is.null)'));
  assert.ok(requests[1].searchParams.getAll('or').some(x=>x.startsWith('(name.is.null,name.not.imatch."')));
});

test('PostgreSQL category heuristic ranks actual product titles, not monitoring and accessories',async()=>{
  const db=new PGlite();
  try {
    const plan=createSearchPlan('монитор Samsung',['Samsung']);
    const cases=[['Монитор Samsung S24',true],['ЖК монитор Samsung',true],['Samsung LED монитор',true],['Мониторинг электропитания',false],['Кабель для монитора Samsung',false],['Мониторные наушники',false],[null,false]];
    for (const [title,expected] of cases) {
      const r=await db.query('SELECT coalesce($1::text ~* $2::text,false) AS direct',[title,plan.namePriority]);
      assert.equal(r.rows[0].direct,expected,title);
    }
  }finally{await db.close()}
});

test('global ranking and pagination across all four mutually exclusive SQL tiers',async()=>{
  const db=new PGlite();
  const plan=createSearchPlan('монитор');
  try {
    await db.exec(`CREATE TABLE offers(id int primary key,name text,price numeric); INSERT INTO offers VALUES
    (1,'Кабель для монитора',1),(2,'Монитор A',50),(3,'Монитор B',0),(4,'Монитор C',null),(5,'Монитор D',40),
    (6,'Мониторинг',0),(7,'Монитор E',40),(8,'Крепление монитора',2),(9,null,0),(10,'Монитор F',15),(11,'Монитор G',90)`);
    let cursor;const all=[];
    const fetchTier=async(tier,offset,limit)=>{
      const res=await db.query(`SELECT * FROM offers WHERE ${tier.priced?'price>0':'(price<=0 OR price IS NULL)'} AND ${tier.direct?'name ~* $1':'(name IS NULL OR name !~* $1)'} ORDER BY price ASC NULLS LAST,id ASC OFFSET $2 LIMIT $3`,[plan.namePriority,offset,limit]);
      return res.rows;
    };
    for(let i=0;i<6;i++){
      const result=await loadRankedPage({plan,cursor,pageSize:3,fetchTier});all.push(...result.rows.map(x=>x.id));cursor=result.cursor;if(!result.hasMore)break;
    }
    assert.deepEqual(all,[10,5,7,2,11,1,8,3,4,6,9]);
    assert.equal(new Set(all).size,all.length);
  }finally{await db.close()}
});

test('exact PN and price-only filters do not create relevance or unpriced tiers',()=>{
  assert.deepEqual(createSearchPlan('SSD',['Samsung'],{exactPn:true,priced:true}).tiers,[{priced:true,direct:null}]);
  assert.equal(createSearchPlan('Q2612A').tiers.length,2);
});

test('aborted searches do not publish partial result or cursor',async()=>{
  const ctrl=new AbortController();let calls=0;
  const result=await loadRankedPage({plan:createSearchPlan('монитор'),pageSize:50,signal:ctrl.signal,fetchTier:async()=>{calls++;ctrl.abort();return [{id:1}]}});
  assert.equal(result,null);assert.equal(calls,1);
});
