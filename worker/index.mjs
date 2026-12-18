import fs from "node:fs";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { parseSourceFile, normalizeRowsByRule } from "./parse.mjs";
import { validateRows, needsReview } from "./validation.mjs";
import { replacePrice } from "./database.mjs";

const { Client, Pool } = pg;
const TABLE = "public.price_import_queue";
const BUCKET = "pricelists_upload";
const LOCK_KEY = 628274011; // Session advisory lock; only one worker processes jobs.
const MAX_ATTEMPTS = 3;
const BATCH = 500;
const poll = Math.max(1000, Number(process.env.PRICE_WORKER_POLL_MS) || 4000);
const timeout = Math.min(3600000, Math.max(60000, Number(process.env.PRICE_WORKER_TIMEOUT_MS) || 900000));
// Actions runners exit when drained; Docker workers keep polling.
const idleExit = Math.max(0,Number(process.env.PRICE_WORKER_IDLE_EXIT_MS)||0);
const blockedExit = Math.max(60000,Number(process.env.PRICE_WORKER_BLOCKED_EXIT_MS)||180000);
const checkOnly = process.env.PRICE_WORKER_CHECK_ONLY === "true";
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
let stopping = false;
for (const signal of ["SIGINT","SIGTERM"]) process.on(signal,()=>{stopping=true;});
if (process.env.PRICE_QUEUE_ENABLED !== "true") {
  console.log("Price queue disabled. Set PRICE_QUEUE_ENABLED=true when ready.");
  process.exit(0);
}
for (const key of ["SUPABASE_URL","SUPABASE_SERVICE_ROLE_KEY","DATABASE_URL"]) {
  if (!process.env[key]) throw new Error("Missing environment variable: "+key);
}
// Use a direct/session connection, not the transaction pooler. Verify server TLS.
const dbUrl = new URL(process.env.DATABASE_URL);
if (dbUrl.port === "6543") throw new Error("Use Supabase direct/session connection (5432), not transaction pooler (6543).");
for (const key of ["sslmode","sslcert","sslkey","sslrootcert"]) dbUrl.searchParams.delete(key);
const config = {connectionString:dbUrl.toString(),ssl:{rejectUnauthorized:true,...(process.env.PG_CA_FILE?{ca:fs.readFileSync(process.env.PG_CA_FILE,"utf8")}:{})},connectionTimeoutMillis:15000,keepAlive:true,application_name:"b2bpart-price-worker"};
const lock = new Client(config);
const aux = new Pool({...config,max:2});
const storage = createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
lock.on("error", err => {console.error("Database session lost:",err.message);process.exit(1);});
aux.on("error", err => console.error("Progress connection:",err.message));
async function checkReady() {
  // Read only: verify the same schema the worker will use, not any customer rows.
  const {rows:[result]} = await lock.query(`select
    (select count(*)::int from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname in ('price_import_queue','price_import_worker_state') and c.relrowsecurity) as protected_tables,
    (select count(*)::int from storage.buckets where id=$1 and not public) as private_bucket,
    (select count(*)::int from pg_constraint where contype='f' and confrelid='public.offers'::regclass) as incoming_offer_fks,
    (select count(*)::int from public.pricelists p where
      (select count(*) from public.pricelist_import_rules r where r.pricelist_id=p.id and r.is_active=true)<>1) as suppliers_without_one_rule`,[BUCKET]);
  if(result.protected_tables!==2 || result.private_bucket!==1) throw new Error("Queue migration or private bucket is missing.");
  if(result.incoming_offer_fks!==0) throw new Error("Offers are referenced by foreign keys; review before enabling replacement.");
  const access=await storage.storage.from(BUCKET).list("",{limit:1});
  if(access.error) throw new Error("Cannot access private queue bucket with the configured Supabase key.");
  console.log("Queue schema and private storage verified. Suppliers with missing or multiple rules:",result.suppliers_without_one_rule);
}
const heartbeat = () => aux.query("insert into public.price_import_worker_state(id,heartbeat_at) values(1,now()) on conflict(id) do update set heartbeat_at=excluded.heartbeat_at");
const bump = async (id,phase,progress,processed,total) => {
  await aux.query(`update ${TABLE} set phase=$2,progress=$3,rows_processed=coalesce($4,rows_processed),rows_total=coalesce($5,rows_total) where id=$1 and status='processing'`,[id,phase,progress,processed??null,total??null]);
  await heartbeat();
};
function message(error) {return String(error?.message || error).replace(/[\r\n]+/g," ").slice(0,1000);}
function isTransient(err) {
  return err?.transient || /^(08|40)/.test(err?.code||"") || ["57014","55P03","57P01","ECONNRESET","ETIMEDOUT","EPIPE","ENETUNREACH"].includes(err?.code);
}
async function recover() {
  // A previous worker cannot be alive holding the lock; a crash rolls back its transaction.
  await lock.query(`update ${TABLE} set status=case when attempts >= $1 then 'error' else 'queued' end,
    phase=case when attempts >= $1 then 'Ошибка' else 'Восстановление после перезапуска' end,
    error_text='Сервер обработки перезапустился.',progress=0,rows_processed=0,
    finished_at=case when attempts >= $1 then now() else null end,next_attempt_at=now()
    where status='processing'`,[MAX_ATTEMPTS]);
}
async function claim() {
  // Reserve order at upload-init time. An abandoned upload expires instead of blocking forever.
  await lock.query(`update ${TABLE} set status='error',phase='Ошибка передачи',
    error_text='Файл не передан за два часа. Выберите его повторно.',finished_at=now()
    where status='uploading' and created_at < now()-interval '2 hours'`);
  const result=await lock.query(`with head as (select id,status,next_attempt_at from ${TABLE}
    where status in ('uploading','queued','processing') order by sequence limit 1 for update)
    update ${TABLE} q set status='processing',phase='Получаю файл',progress=0,rows_processed=0,
    started_at=now(),finished_at=null,attempts=q.attempts+1,error_text=null
    from head where q.id=head.id and head.status='queued' and head.next_attempt_at<=now() returning q.*`);
  if (result.rows[0]) return result.rows[0];
  const waiting=(await lock.query(`select id,file_path,file_size from ${TABLE}
    where status in ('uploading','queued','processing') order by sequence limit 1`)).rows[0];
  // Verify file presence and size if the oldest job is stuck during transmission.
  if (waiting) {
    const upload=(await lock.query(`select id,file_path,file_size from ${TABLE} where id=$1 and status='uploading'`,[waiting.id])).rows[0];
    if(upload){
      const filename=upload.file_path.split("/").pop();
      const {data:objects,error}=await storage.storage.from(BUCKET).list(upload.id,{search:filename,limit:10});
      if(!error&&objects?.some(o=>o.name===filename&&Number(o.metadata?.size)===Number(upload.file_size))) {
        await lock.query(`update ${TABLE} set status='queued',phase='Ожидает' where id=$1 and status='uploading'`,[upload.id]);
      }
    }
  }
  return null;
}

async function processJob(job) {
  let inTransaction=false;
  try {
    await bump(job.id,"Получаю правило и файл",5);
    const ruleResult=await lock.query("select * from public.pricelist_import_rules where pricelist_id=$1 and is_active=true",[job.pricelist_id]);
    if (ruleResult.rowCount!==1) throw new Error("Для поставщика должно существовать ровно одно активное правило импорта.");
    const rule=ruleResult.rows[0];
    const aliases=(await lock.query("select field_name,source_header from public.pricelist_import_rule_aliases where rule_id=$1",[rule.id])).rows;
    const {data:blob,error:downloadError}=await storage.storage.from(BUCKET).download(job.file_path);
    if (downloadError || !blob) {
      const err=new Error("Не удалось получить файл из хранилища.");
      err.transient=!["404","400","403"].includes(String(downloadError?.statusCode||downloadError?.status));
      throw err;
    }
    if (Number(job.file_size)!==blob.size) throw new Error("Размер файла не совпадает. Загрузите файл заново.");
    await bump(job.id,"Читаю и проверяю файл",10);
    const parsed=await parseSourceFile({name:job.file_name,arrayBuffer:()=>blob.arrayBuffer(),text:()=>blob.text()},rule);
    const normalized=normalizeRowsByRule(parsed.rows,rule,aliases);
    const {valid,skipped,quoteRows}=validateRows(normalized);
    const total=normalized.length;
    const old=Number((await lock.query("select count(*) as n from public.offers where pricelist_id=$1",[job.pricelist_id])).rows[0].n);
    if (needsReview(old,valid.length,job.allow_shrink)) {
      await lock.query(`update ${TABLE} set status='review',phase='Требуется подтверждение',old_rows=$2,rows_total=$3,
        rows_processed=$4,rows_skipped=$5,error_text=$6,finished_at=now() where id=$1`,
       [job.id,old,total,valid.length,skipped,`Было ${old} позиций, стало ${valid.length}. Новый прайс меньше половины прежнего. Старый прайс сохранён.`]);
      return;
    }
    await bump(job.id,"Подготавливаю позиции",15,0,total);
    await lock.query("begin");
    inTransaction=true;
    await lock.query("select set_config('statement_timeout',$1,true),set_config('lock_timeout','30000',true)",[String(timeout)]);
    // This staging table is private to the worker's PostgreSQL session. No shared offers_import.
    await lock.query("create temporary table price_import_stage(brand text,pn text,name text,qty text,price_rub text,price_usd text) on commit drop");
    for (let i=0;i<valid.length;i+=BATCH) {
      if (stopping) {const err=new Error("Остановка сервера. Задание будет повторено.");err.transient=true;throw err;}
      const chunk=valid.slice(i,i+BATCH);
      await lock.query(`insert into price_import_stage(brand,pn,name,qty,price_rub,price_usd)
        select brand,pn,name,qty,price_rub,price_usd from jsonb_to_recordset($1::jsonb) as
        r(brand text,pn text,name text,qty text,price_rub text,price_usd text)`,[JSON.stringify(chunk)]);
      if (i===0 || i%(BATCH*10)===0 || i+chunk.length===valid.length) await bump(job.id,"Подготавливаю позиции",15+Math.floor(70*(i+chunk.length)/valid.length),i+chunk.length,total);
    }
    await bump(job.id,"Атомарная замена прайса",90,valid.length,total);
    const insertedCount=await replacePrice(lock,job,{validCount:valid.length,total,skipped,old,quoteRows});
    await lock.query("commit");
    inTransaction=false;
    console.log("Completed job",job.id,"rows",insertedCount,"quote rows",quoteRows);
  } catch (error) {
    // Rollback also protects against failed log writes and interrupted insertion.
    if (inTransaction) {
      try { await lock.query("rollback"); } catch (rollbackError) { console.error("Rollback connection lost",rollbackError.message);process.exit(1); }
    }
    const retry=isTransient(error) && job.attempts<MAX_ATTEMPTS;
    const reason=message(error);
    await lock.query(`update ${TABLE} set status=$2,phase=$3,error_text=$4,
      finished_at=case when $2='error' then now() else null end,
      next_attempt_at=now()+ interval '15 seconds',progress=0
      where id=$1 and status='processing'`,[job.id,retry?"queued":"error",retry?"Повтор после сбоя":"Ошибка",reason]);
    console.error("Job failed",job.id,"code",error?.code||"validation_or_processing");
  }
}
async function cleanup() {
  // Retain original files for 7 days after completion; cancelled uploads may finish late.
  const {rows}=await lock.query(`select id,file_path from ${TABLE} where status in ('ok','error','cancelled')
    and finished_at<now()-interval '7 days' and file_path not like 'removed/%' order by finished_at limit 30`);
  for (const job of rows) {
    const {error}=await storage.storage.from(BUCKET).remove([job.file_path]);
    if (!error) await lock.query(`update ${TABLE} set file_path='removed/'||id::text where id=$1 and file_path=$2`,[job.id,job.file_path]);
  }
}
try {
  await lock.connect();
  await checkReady();
  if (checkOnly) {
    console.log("Read-only preflight completed; no price data changed.");
  } else {
  const result=await lock.query("select pg_try_advisory_lock($1::bigint) as acquired",[LOCK_KEY]);
  if (!result.rows[0].acquired) throw new Error("Another queue worker is active.");
  await recover();
  await heartbeat();
  let lastCleanup=0, idleSince=Date.now();
  console.log("Price queue worker started.");
  while(!stopping) {
    const job=await claim();
    if (job) {
      await processJob(job);
      idleSince=Date.now();
    } else {
      await heartbeat();
      if(Date.now()-lastCleanup>3600000) {try {await cleanup();} catch(err){console.error("Cleanup",err.message);}lastCleanup=Date.now();}
      if(idleExit) {
        const {rows:[pending]}=await lock.query(`select status from ${TABLE} where status in ('uploading','queued','processing') order by sequence limit 1`);
        if(!pending && Date.now()-idleSince>=idleExit) {
          console.log("Queue drained; stopping finite runner.");
          break;
        }
        if(pending?.status==="uploading" && Date.now()-idleSince>=blockedExit) {
          // A lost upload must not burn the entire Actions allowance. Admin can cancel or restart.
          console.error("Queue waiting for incomplete upload; restart after upload or cancellation.");
          process.exitCode=1;
          break;
        }
      }
      await sleep(poll);
    }
  }
  }
} finally {
  await aux.end();
  await lock.end();
}
