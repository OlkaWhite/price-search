import { randomUUID } from "node:crypto";
import { supabaseAdmin as db } from "../../../../lib/supabaseAdmin";
import { requirePriceAdmin, priceQueueEnabled } from "../../../../lib/requirePriceAdmin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const BUCKET = "pricelists_upload";
const TABLE = "price_import_queue";
const JOB_FIELDS = "id,sequence,pricelist_id,file_name,file_size,price_type,status,phase,progress,rows_total,rows_processed,rows_inserted,rows_skipped,old_rows,attempts,error_text,created_at,started_at,finished_at";
const MAX_SIZE = 50 * 1024 * 1024;
const ACTIVE = ["uploading", "queued", "processing", "review"];

const reply = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
function fail(error, label) { if (error) throw new Error(label + ": " + error.message); }
// A dispatch only wakes the private operations workflow; PostgreSQL owns FIFO order.
const DISPATCH_URL = "https://api.github.com/repos/OlkaWhite/b2bpart-ops/actions/workflows/price-import.yml/dispatches";
async function startWorker() {
  const token=process.env.PRICE_QUEUE_GITHUB_TOKEN;
  if (!token) return "not_configured";
  try {
    const response=await fetch(DISPATCH_URL,{
      method:"POST",cache:"no-store",signal:AbortSignal.timeout(8000),
      headers:{Accept:"application/vnd.github+json",Authorization:`Bearer ${token}`,"X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json"},
      body:JSON.stringify({ref:"main",inputs:{mode:"process"}})
    });
    if(response.ok) return "requested";
    console.warn("Queue dispatch rejected:",response.status);
  } catch { console.warn("Queue dispatch failed"); }
  return "failed";
}
async function wakeIfPending() {
  const {data,error}=await db.from(TABLE).select("id").in("status",["uploading","queued","processing"]).limit(1);
  if(error) return "failed";
  return data?.length ? startWorker() : "not_needed";
}
async function queuedReply() { return reply({ok:true,dispatch:await startWorker()}); }
function validId(id) { return typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id); }

export async function GET(req) {
  try {
    const auth = await requirePriceAdmin(req);
    if (auth.response) return auth.response;
    if (!priceQueueEnabled()) return reply({ enabled: false });
    const [suppliers, jobs, active, worker] = await Promise.all([
      db.from("pricelists").select("id,supplier,name,price_type,upload_hint,last_upload_at").order("id"),
      db.from(TABLE).select(JOB_FIELDS).order("sequence", { ascending: false }).limit(200),
      db.from(TABLE).select(JOB_FIELDS).in("status", ACTIVE).order("sequence"),
      db.from("price_import_worker_state").select("heartbeat_at").eq("id", 1).maybeSingle()
    ]);
    for (const [result, label] of [[suppliers,"Поставщики"], [jobs,"История"], [active,"Очередь"], [worker,"Состояние сервера"]]) fail(result.error, label);
    const all = new Map([...jobs.data, ...active.data].map(job => [job.id, job]));
    return reply({ enabled: true, suppliers: suppliers.data, jobs: [...all.values()], heartbeat: worker.data?.heartbeat_at || null, maxSize: MAX_SIZE, automaticStart: Boolean(process.env.PRICE_QUEUE_GITHUB_TOKEN) });
  } catch (error) { console.error("Queue GET", error); return reply({ error: "Не удалось прочитать очередь. Проверьте SQL-миграцию и настройки сервера." }, 500); }
}

export async function POST(req) {
  try {
    const auth = await requirePriceAdmin(req);
    if (auth.response) return auth.response;
    if (!priceQueueEnabled()) return reply({ error: "Очередь пока не включена." }, 503);
    const body = await req.json();
    if (body.action === "init") {
      const supplierId = Number(body.supplierId);
      const fileName = typeof body.fileName === "string" ? body.fileName.trim() : "";
      const size = Number(body.fileSize);
      const ext = fileName.toLowerCase().match(/\.(csv|xlsx|xls|xlsm)$/)?.[1];
      if (!Number.isSafeInteger(supplierId) || supplierId <= 0 || !ext || fileName.length > 255 || !Number.isSafeInteger(size) || size <= 0 || size > MAX_SIZE) return reply({ error: "Выберите CSV/XLS/XLSX/XLSM размером до 50 МиБ." }, 400);
      const { data: supplier, error: supplierError } = await db.from("pricelists").select("id,price_type").eq("id",supplierId).maybeSingle();
      fail(supplierError,"Поставщик");
      if (!supplier) return reply({ error: "Поставщик не найден." }, 404);
      const priceType = body.priceType || supplier.price_type || "rub";
      if (!["rub","usd"].includes(priceType)) return reply({ error: "Выберите RUB или USD." }, 400);
      const id = randomUUID(), path = id + "/source." + ext;
      const { error: insertError } = await db.from(TABLE).insert({ id, pricelist_id:supplierId, created_by:auth.user.id, file_name:fileName, file_path:path, file_size:size, price_type:priceType });
      if (insertError?.code === "23505") return reply({ error: "У этого поставщика уже есть активное задание. Дождитесь окончания или отмените его." }, 409);
      fail(insertError,"Создание задания");
      const signed = await db.storage.from(BUCKET).createSignedUploadUrl(path, { upsert:false });
      if (signed.error) {
        await db.from(TABLE).update({status:"error", phase:"Ошибка передачи",error_text:"Не удалось создать ссылку на загрузку.",finished_at:new Date().toISOString()}).eq("id",id).eq("status","uploading");
        fail(signed.error,"Хранилище");
      }
      return reply({ id,path,token:signed.data.token });
    }
    if (body.action === "start-worker") return reply({ok:true,dispatch:await wakeIfPending()});
    if (!validId(body.id)) return reply({ error: "Некорректный ID задания." }, 400);
    const { data: job, error: jobError } = await db.from(TABLE).select("*").eq("id",body.id).maybeSingle();
    fail(jobError,"Задание");
    if (!job) return reply({ error: "Задание не найдено." },404);
    if (body.action === "complete") {
      // Idempotent if the client lost the response to an earlier complete.
      if (job.status !== "uploading") {
        if (job.status === "queued") return queuedReply();
        if (["processing","ok","review"].includes(job.status)) return reply({ ok:true });
        return reply({ error:"Задание уже завершено или отменено." },409);
      }
      const filename = job.file_path.split("/").pop();
      const { data: objects, error } = await db.storage.from(BUCKET).list(job.id,{search:filename,limit:10});
      fail(error,"Проверка файла");
      const object = objects?.find(item => item.name === filename);
      if (!object || Number(object.metadata?.size) !== Number(job.file_size)) return reply({error:"Файл ещё не передан полностью. Попробуйте снова."},409);
      const { data, error: updateError } = await db.from(TABLE).update({ status:"queued",phase:"Ожидает",error_text:null }).eq("id",job.id).eq("status","uploading").select("id").maybeSingle();
      fail(updateError,"Постановка в очередь");
      if (!data) {
        const latest=await db.from(TABLE).select("status").eq("id",job.id).maybeSingle();
        fail(latest.error,"Статус");
        if (latest.data?.status === "queued") return queuedReply();
        if (["processing","ok","review"].includes(latest.data?.status)) return reply({ok:true});
        return reply({error:"Статус изменился. Обновите страницу."},409);
      }
      return queuedReply();
    }
    if (body.action === "cancel") {
      const { data, error } = await db.from(TABLE).update({status:"cancelled",phase:"Отменено",finished_at:new Date().toISOString()}).eq("id",job.id).in("status",["uploading","queued","review"]).select("id").maybeSingle();
      fail(error,"Отмена");
      if (!data) return reply({error:"Обработка уже началась или закончилась."},409);
      return reply({ok:true,dispatch:await wakeIfPending()});
    }
    if (body.action === "approve" && job.status === "review") {
      const { data, error } = await db.from(TABLE).update({status:"queued",phase:"Ожидает",progress:0,allow_shrink:true,error_text:null,finished_at:null,next_attempt_at:new Date().toISOString()}).eq("id",job.id).eq("status","review").select("id").maybeSingle();
      fail(error,"Подтверждение");
      if (!data) return reply({error:"Статус изменился."},409);
      return queuedReply();
    }
    if (body.action === "upload-error" && job.status === "uploading") {
      // An interrupted upload must not block later jobs.
      const { error } = await db.from(TABLE).update({status:"error",phase:"Ошибка передачи",error_text:"Файл не удалось передать в хранилище. Выберите его повторно.",finished_at:new Date().toISOString()}).eq("id",job.id).eq("status","uploading");
      fail(error,"Ошибка передачи");
      return reply({ok:true,dispatch:await wakeIfPending()});
    }
    return reply({ error:"Действие недоступно для этого задания." },409);
  } catch (error) {
    console.error("Queue POST",error);
    return reply({error:"Не удалось выполнить действие. Проверьте журнал сервера, настройки Supabase и подключение."},500);
  }
}
