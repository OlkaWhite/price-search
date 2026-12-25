"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import { priceAdminFetch } from "../../../lib/priceAdminFetch";

const BUCKET="pricelists_upload";
const ACTIVE=new Set(["uploading","queued","processing","review"]);
const STATUS={
  uploading:["Передача файла","var(--terminal-info)","var(--terminal-info-light)"],
  queued:["В очереди","var(--terminal-amber)","var(--terminal-amber-light)"],
  processing:["Обработка","var(--terminal-info)","var(--terminal-info-light)"],
  review:["Нужна проверка","var(--terminal-amber)","var(--terminal-amber-light)"],
  ok:["Обновлено","var(--terminal-green)","var(--terminal-green-light)"],
  error:["Ошибка","var(--terminal-error)","var(--terminal-error-light)"],
  cancelled:["Отменено","var(--terminal-sub)","var(--terminal-raised)"]
};
async function request(payload, signal) {
  const options=payload?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)}:{method:"GET",signal};
  const response=await priceAdminFetch("/api/admin/upload-queue",options);
  const data=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(typeof data.error==="string"?data.error:`Ошибка сервера очереди (HTTP ${response.status}).`);
  if(!payload&&(typeof data.enabled!=="boolean"||
    (data.enabled&&(!Array.isArray(data.suppliers)||!Array.isArray(data.jobs)||
      data.suppliers.some(s=>!s||typeof s!=="object"||s.id==null)||
      data.jobs.some(j=>!j||typeof j!=="object"||j.id==null))))) {
    throw new Error("Сервер вернул неполные данные очереди. Нажмите «Обновить».");
  }
  return data;
}
const dispatchNotice=value=>value==="failed"?"Задание сохранено, но GitHub не подтвердил запуск. Нажмите «Запустить обработку».":
  value==="not_configured"?"Автозапуск пока не настроен. Запустите обработчик в GitHub Actions.":"";
const fmtDate=value=>value?new Date(value).toLocaleString("ru-RU"):"—";
const fmtN=value=>Number(value||0).toLocaleString("ru-RU");
const fmtSize=value=>value?(value/1024/1024).toFixed(2)+" МБ":"—";

export default function UploadQueuePage() {
  const [data,setData]=useState(null);
  const [error,setError]=useState("");
  const [selected,setSelected]=useState({});
  const [types,setTypes]=useState({});
  const [busy,setBusy]=useState({});
  const [notices,setNotices]=useState({});
  const [search,setSearch]=useState("");
  const [activeOnly,setActiveOnly]=useState(false);
  const [startBusy,setStartBusy]=useState(false);
  const [startNotice,setStartNotice]=useState("");
  const busyRef=useRef(new Set());
  const initChain=useRef(Promise.resolve());
  const refreshRunning=useRef(false);
  const refresh=useCallback(async()=>{
    if(refreshRunning.current)return;
    refreshRunning.current=true;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),15000);
    try{setData(await request(undefined,controller.signal));setError("");}
    catch(e){setError(controller.signal.aborted?"Сервер очереди не ответил за 15 секунд. Нажмите «Обновить».":e.message||"Не удалось обновить очередь.");}
    finally{clearTimeout(timeout);refreshRunning.current=false;}
  },[]);
  useEffect(()=>{
    refresh();
    const timer=setInterval(refresh,3500);
    return ()=>clearInterval(timer);
  },[refresh]);
  useEffect(()=>{
    function beforeUnload(e){if(busyRef.current.size){e.preventDefault();e.returnValue="";}}
    window.addEventListener("beforeunload",beforeUnload);
    return()=>window.removeEventListener("beforeunload",beforeUnload);
  },[]);

  const jobs=data?.jobs||[];
  const bySupplier=useMemo(()=>{
    const map=new Map();
    for(const job of [...jobs].sort((a,b)=>Number(b.sequence)-Number(a.sequence))) {
      const current=map.get(String(job.pricelist_id));
      if(!current || (!ACTIVE.has(current.status)&&ACTIVE.has(job.status)))map.set(String(job.pricelist_id),job);
    }
    return map;
  },[jobs]);
  const supplierMap=useMemo(()=>new Map((data?.suppliers||[]).map(s=>[String(s.id),s])),[data]);
  const pending=jobs.filter(j=>["uploading","queued","processing"].includes(j.status)).sort((a,b)=>Number(a.sequence)-Number(b.sequence));
  const workerOnline=data?.heartbeat&&Date.now()-new Date(data.heartbeat).getTime()<5*60*1000;
  const visible=(data?.suppliers||[]).filter(s=>{
    const term=search.trim().toLowerCase();
    return (!term||[s.id,s.supplier,s.name].join(" ").toLowerCase().includes(term))&&(!activeOnly||ACTIVE.has(bySupplier.get(String(s.id))?.status));
  });
  async function enqueue(supplier){
    const id=String(supplier.id), file=selected[id];
    if(!file||busyRef.current.has(id))return;
    if(file.size===0 || file.size>(data?.maxSize||50*1024*1024)){
      setNotices(prev=>({...prev,[id]:"Файл должен быть больше 0 и не превышать "+fmtSize(data?.maxSize||50*1024*1024)}));return;
    }
    busyRef.current.add(id);
    setBusy(prev=>({...prev,[id]:"Резервирую место…"}));
    setNotices(prev=>({...prev,[id]:""}));
    let job;
    try{
      // Reserve FIFO positions in click order. After the reservation, file transfers may run concurrently.
      const reservation=initChain.current.then(()=>request({action:"init",supplierId:supplier.id,fileName:file.name,fileSize:file.size,priceType:types[id]||supplier.price_type||"rub"}));
      initChain.current=reservation.catch(()=>{});
      job=await reservation;
      setBusy(prev=>({...prev,[id]:"Передаю файл…"}));
      refresh();
      const upload=await supabase.storage.from(BUCKET).uploadToSignedUrl(job.path,job.token,file,{contentType:"application/octet-stream"});
      let result;
      if(upload.error){
        // The response can be lost after the object was written, so verify before recording a failure.
        try{result=await request({action:"complete",id:job.id});}
        catch{await request({action:"upload-error",id:job.id}).catch(()=>{});throw new Error(upload.error.message||"Не удалось передать файл.");}
      } else {
        setBusy(prev=>({...prev,[id]:"Подтверждаю передачу…"}));
        result=await request({action:"complete",id:job.id});
      }
      setSelected(prev=>({...prev,[id]:null}));
      setNotices(prev=>({...prev,[id]:dispatchNotice(result?.dispatch)}));
    } catch(e) {
      setNotices(prev=>({...prev,[id]:e.message||"Ошибка загрузки. Если файл передан, нажмите «Проверить передачу»."}));
    } finally {
      busyRef.current.delete(id);
      setBusy(prev=>{const copy={...prev};delete copy[id];return copy;});
      refresh();
    }
  }
  async function action(job,type){
    const id=String(job.pricelist_id);
    if(busyRef.current.has(id))return;
    if(type==="approve"&&!window.confirm(`У поставщика было ${fmtN(job.old_rows)} позиций, новый файл значительно меньше. Подтвердить замену?`))return;
    if(type==="cancel"&&!window.confirm("Отменить задание? Действующий прайс не изменится."))return;
    busyRef.current.add(id);setBusy(prev=>({...prev,[id]:"Выполняю…"}));
    try{const result=await request({action:type,id:job.id});setNotices(prev=>({...prev,[id]:dispatchNotice(result?.dispatch)}));}
    catch(e){setNotices(prev=>({...prev,[id]:e.message}));}
    finally{busyRef.current.delete(id);setBusy(prev=>{const copy={...prev};delete copy[id];return copy;});refresh();}
  }

  async function restartWorker(){
    setStartBusy(true);setStartNotice("");
    try {
      const result=await request({action:"start-worker"});
      setStartNotice(dispatchNotice(result.dispatch)||(result.dispatch==="requested"?"Запуск запрошен. GitHub может поставить его в очередь.":"Нет ожидающих задач."));
    } catch(e){setStartNotice(e.message);}
    finally{setStartBusy(false);refresh();}
  }

  return <section aria-label="Массовая загрузка прайсов" style={{maxWidth:1500,minWidth:0,color:"var(--terminal-text)"}}>
    <header style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap",marginBottom:16}}>
      <div><h1 style={{margin:0,fontSize:26}}>Массовая загрузка прайсов</h1><p style={{margin:"6px 0 0",color:"var(--terminal-muted)",fontSize:14}}>Выбирайте файлы поставщиков, не дожидаясь завершения предыдущих заданий.</p></div>
      <button style={secondary} onClick={refresh}>Обновить</button>
    </header>
    {error&&<div role="alert" style={alert}>{error}</div>}
    {!data&&!error&&<p>Загружаю поставщиков…</p>}
    {data?.enabled===false&&<div style={panel}>Серверная очередь пока не включена. <a href="/admin/uploads">Открыть обычную загрузку</a>.</div>}
    {data?.enabled&&<>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:10,marginBottom:16}}>
        <Metric label="Поставщиков" value={data.suppliers.length}/>
        <Metric label="В очереди" value={jobs.filter(j=>j.status==="queued"||j.status==="uploading").length}/>
        <Metric label="Обрабатывается" value={jobs.filter(j=>j.status==="processing").length}/>
        <Metric label="Обновлено (история)" value={jobs.filter(j=>j.status==="ok").length}/>
        <Metric label="Ошибки / проверка (история)" value={jobs.filter(j=>j.status==="error"||j.status==="review").length}/>
      </div>
      <div style={{...panel,display:"flex",gap:12,justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",padding:12,marginBottom:16}}>
        <div><span style={{color:workerOnline?"var(--terminal-green)":"var(--terminal-amber)",fontWeight:700}}>{workerOnline?"● Недавний сигнал обработки":pending.length?"● Ожидается запуск обработчика":"● Очередь свободна"}</span><div style={{fontSize:13,color:"var(--terminal-muted)",marginTop:4}}>Последний сигнал: {fmtDate(data.heartbeat)}</div></div>
        <div style={{fontSize:13,color:"var(--terminal-sub)",maxWidth:520}}>Можно закрыть страницу после передачи файлов и успешного запроса запуска. Максимум: {fmtSize(data.maxSize)} на файл.</div>
        <div><button style={secondary} disabled={startBusy||!pending.length} onClick={restartWorker}>{startBusy?"Запускаю…":"Запустить обработку"}</button>
        {!data.automaticStart&&<div style={muted}>Автозапуск не настроен. <a href="https://github.com/OlkaWhite/b2bpart-ops/actions" target="_blank" rel="noreferrer">GitHub Actions</a></div>}
        {startNotice&&<div role="status" style={{...muted,marginTop:4,maxWidth:300}}>{startNotice}</div>}</div>
      </div>
      <div style={{display:"flex",gap:12,alignItems:"center",marginBottom:12,flexWrap:"wrap"}}>
        <input aria-label="Поиск поставщика" placeholder="Поиск по поставщику" style={{...input,maxWidth:340}} value={search} onChange={e=>setSearch(e.target.value)}/>
        <label style={{fontSize:14}}><input type="checkbox" checked={activeOnly} onChange={e=>setActiveOnly(e.target.checked)}/> Только активные</label>
      </div>
      <div style={{...panel,padding:0,overflowX:"auto"}}>
        <table style={{borderCollapse:"collapse",width:"100%",fontSize:13,minWidth:830}}>
          <thead style={{background:"var(--terminal-raised)",textAlign:"left"}}><tr>{["Поставщик","Файл и валюта","Статус","Действия"].map(label=><th key={label} style={cell}>{label}</th>)}</tr></thead>
          <tbody>{visible.map(s=>{
            const id=String(s.id),job=bySupplier.get(id),active=ACTIVE.has(job?.status),isBusy=!!busy[id],position=pending.findIndex(j=>j.id===job?.id);
            return <tr key={s.id}>
              <td style={{...cell,width:"24%"}}><strong>{s.supplier||"Поставщик"} / {s.name||"—"}</strong><div style={muted}>#{id} · {fmtDate(s.last_upload_at)}</div>{s.upload_hint&&<details style={{fontSize:12,marginTop:6,color:"var(--terminal-muted)"}}><summary>Правило загрузки</summary>{s.upload_hint}</details>}</td>
              <td style={{...cell,width:"29%"}}>
                {!active&&<><input aria-label={"Файл "+s.supplier} key={id} type="file" accept=".csv,.xls,.xlsx,.xlsm" disabled={isBusy} style={{width:"100%",fontSize:12}} onChange={e=>setSelected(prev=>({...prev,[id]:e.target.files?.[0]||null}))}/>
                <select aria-label="Валюта" style={{...input,marginTop:6,width:95,padding:"6px"}} disabled={isBusy} value={types[id]||s.price_type||"rub"} onChange={e=>setTypes(prev=>({...prev,[id]:e.target.value}))}><option value="rub">RUB</option><option value="usd">USD</option></select></>}
                {active&&<><div style={{overflowWrap:"anywhere"}}>{job.file_name}</div><div style={muted}>{fmtSize(job.file_size)} · {String(job.price_type||"—").toUpperCase()}</div></>}
              </td>
              <td style={{...cell,width:"31%"}}>
                {job?<><Status value={job.status}/><div style={{...muted,marginTop:6}}>{job.phase}{position>=0&&job.status!=="processing"?" · место "+(position+1):""}</div>
                {job.status==="processing"&&<><progress max="100" value={job.progress} style={{width:"100%",accentColor:"var(--terminal-accent)",height:10}}/><div style={muted}>{job.progress}% · {fmtN(job.rows_processed)} / {fmtN(job.rows_total)} строк</div></>}
                {job.status==="ok"&&<div style={muted}>{fmtN(job.rows_inserted)} позиций · {fmtDate(job.finished_at)}</div>}
                {job.error_text&&<div style={{fontSize:12,color:job.status==="error"?"var(--terminal-error)":"var(--terminal-amber)",marginTop:6,overflowWrap:"anywhere"}}>{job.error_text}</div>}</>:<span style={muted}>Нет заданий</span>}
                {notices[id]&&<div role="alert" style={{fontSize:12,color:"var(--terminal-error)",marginTop:6}}>{notices[id]}</div>}
              </td>
              <td style={cell}>
                {isBusy?<span style={muted}>{busy[id]}</span>:active?<div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                  {job.status==="uploading"&&<button style={secondary} onClick={()=>action(job,"complete")}>Проверить передачу</button>}
                  {job.status==="review"&&<button style={primary} onClick={()=>action(job,"approve")}>Подтвердить</button>}
                  {["uploading","queued","review"].includes(job.status)&&<button style={secondary} onClick={()=>action(job,"cancel")}>Отменить</button>}
                </div>:<button style={{...primary,opacity:selected[id]?1:0.5,cursor:selected[id]?"pointer":"not-allowed"}} disabled={!selected[id]} onClick={()=>enqueue(s)}>Загрузить</button>}
              </td>
            </tr>;
          })}{!visible.length&&<tr><td colSpan={4} style={cell}>Нет поставщиков по фильтру.</td></tr>}</tbody>
        </table>
      </div>
      <h2 style={{fontSize:18,marginTop:24}}>История очереди</h2>
      <div style={{...panel,padding:0,overflowX:"auto"}}>
        <table style={{borderCollapse:"collapse",width:"100%",fontSize:13,minWidth:730}}>
          <thead style={{background:"var(--terminal-raised)",textAlign:"left"}}><tr>{["Дата","Поставщик / файл","Статус","Позиций","Попытки","Результат"].map(x=><th key={x} style={cell}>{x}</th>)}</tr></thead>
          <tbody>{[...jobs].sort((a,b)=>Number(b.sequence)-Number(a.sequence)).map(j=><tr key={j.id}><td style={cell}>{fmtDate(j.created_at)}</td><td style={cell}><b>{supplierMap.get(String(j.pricelist_id))?.supplier||"#"+j.pricelist_id}</b><div style={{...muted,overflowWrap:"anywhere"}}>{j.file_name}</div></td><td style={cell}><Status value={j.status}/></td><td style={cell}>{fmtN(j.rows_inserted)} / {fmtN(j.rows_total)}</td><td style={cell}>{j.attempts}</td><td style={{...cell,maxWidth:320,overflowWrap:"anywhere"}}>{j.error_text||j.phase}</td></tr>)}
          {!jobs.length&&<tr><td colSpan={6} style={cell}>История пока пуста.</td></tr>}</tbody>
        </table>
      </div>
    </>}
  </section>;
}
function Metric({label,value}){return <div style={{...panel,padding:13}}><div style={{fontSize:12,color:"var(--terminal-muted)"}}>{label}</div><strong style={{fontSize:24,lineHeight:1.6}}>{fmtN(value)}</strong></div>;}
function Status({value}){const [label,color,background]=STATUS[value]||[value,"var(--terminal-sub)","var(--terminal-raised)"];return <span style={{display:"inline-block",borderRadius:99,padding:"4px 8px",fontSize:12,fontWeight:700,color,background}}>{label}</span>;}
const panel={border:"1px solid var(--terminal-border)",borderRadius:12,background:"var(--terminal-surface)"};
const muted={fontSize:12,color:"var(--terminal-muted)"};
const cell={padding:"12px 10px",borderBottom:"1px solid var(--terminal-border)",verticalAlign:"top"};
const input={border:"1px solid var(--terminal-border)",borderRadius:8,padding:"9px 10px",boxSizing:"border-box",fontSize:13};
const primary={border:"1px solid var(--terminal-border)",background:"var(--terminal-accent)",color:"var(--terminal-accent-text)",borderRadius:8,padding:"8px 11px",fontSize:13,cursor:"pointer"};
const secondary={...primary,border:"1px solid var(--terminal-border)",background:"var(--terminal-surface)",color:"var(--terminal-sub)"};
const alert={background:"var(--terminal-error-light)",color:"var(--terminal-error)",padding:12,border:"1px solid var(--terminal-error-border)",borderRadius:9,marginBottom:12};
