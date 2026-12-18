import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { replacePrice } from "./database.mjs";

const job={
  id:"00000000-0000-4000-8000-000000000001",
  created_by:"00000000-0000-4000-8000-000000000002",
  pricelist_id:1,price_type:"rub",file_name:"new.csv"
};

test("SQL migration is additive; failed replacement restores old rows and successful replacement commits together with journal",async()=>{
  const pg=new PGlite();
  try{
    await pg.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema storage; create table storage.buckets(id text primary key,name text,public boolean);
      create table public.pricelists(id bigint primary key,price_type text,last_upload_at timestamptz);
      create table public.offers(id bigserial primary key,pricelist_id bigint,brand text,pn text,name text,qty text,price_rub text,price_usd text,created_at timestamptz,uploaded_at timestamptz);
      create table public.price_upload_logs(supplier_id bigint,uploaded_by uuid,file_name text,price_type text,rows_total int,rows_inserted int,rows_skipped int,status text,error_text text);
      insert into public.pricelists(id,price_type) values(1,'rub'),(2,'usd');
      insert into public.offers(pricelist_id,pn) values(1,'OLD'),(2,'OTHER');
    `);
    const migration=await fs.readFile(new URL("../supabase/price_import_queue.sql",import.meta.url),"utf8");
    await pg.exec(migration);
    await pg.exec(migration); // re-runnable, no changes to offers
    assert.deepEqual((await pg.query("select pn from offers order by id")).rows.map(r=>r.pn),["OLD","OTHER"]);
    await pg.query("insert into public.price_import_queue(id,pricelist_id,created_by,file_name,file_path,file_size,price_type,status) values($1,$2,$3,$4,'file/new.csv',1,$5,'processing')",[job.id,job.pricelist_id,job.created_by,job.file_name,job.price_type]);
    const client={query:async(sql,params)=>{
      const result=await pg.query(sql,params);
      return {rows:result.rows,rowCount:result.affectedRows||result.rows.length};
    }};
    const prepare=async()=>{
      await pg.exec("begin; create temp table price_import_stage(brand text,pn text,name text,qty text,price_rub text,price_usd text) on commit drop; insert into price_import_stage values('LG','NEW','Monitor','1','123.45',''),('LG','QUOTE','Request','2','По запросу','');");
    };
    await pg.exec("alter table price_upload_logs add constraint simulated_log_failure check (status <> 'ok')");
    await prepare();
    await assert.rejects(()=>replacePrice(client,job,{validCount:2,total:2,skipped:0,old:1,quoteRows:1}));
    await pg.exec("rollback");
    assert.deepEqual((await pg.query("select pn from offers order by id")).rows.map(r=>r.pn),["OLD","OTHER"]);
    assert.equal((await pg.query("select status from public.price_import_queue")).rows[0].status,"processing");
    assert.equal((await pg.query("select count(*) as n from price_upload_logs")).rows[0].n,0);
    await pg.exec("alter table price_upload_logs drop constraint simulated_log_failure");
    await prepare();
    assert.equal(await replacePrice(client,job,{validCount:2,total:2,skipped:0,old:1,quoteRows:1}),2);
    await pg.exec("commit");
    assert.deepEqual((await pg.query("select pn from offers order by id")).rows.map(r=>r.pn),["OTHER","NEW","QUOTE"]);
    assert.equal((await pg.query("select status from public.price_import_queue")).rows[0].status,"ok");
    assert.equal((await pg.query("select rows_inserted from price_upload_logs")).rows[0].rows_inserted,2);
    assert.equal((await pg.query("select price_rub from offers where pn='QUOTE'")).rows[0].price_rub,"По запросу");
    assert.equal((await pg.query("select price_rub from offers where pn='NEW'")).rows[0].price_rub,"123.45");
    assert.equal((await pg.query("select error_text from price_upload_logs")).rows[0].error_text,"Позиций с ценой по запросу: 1");
  }finally{await pg.close();}
});
