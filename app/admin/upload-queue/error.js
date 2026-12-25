"use client";

import { useEffect } from "react";

export default function UploadQueueError({ error, reset }) {
  useEffect(() => {
    console.error("Upload queue render failed", error);
  }, [error]);
  return (
    <section aria-label="Массовая загрузка прайсов">
      <h1>Массовая загрузка прайсов</h1>
      <div role="alert" style={{ background:"var(--terminal-error-light)",color:"var(--terminal-error)",border:"1px solid var(--terminal-error-border)",borderRadius:9,padding:16 }}>
        <p style={{marginTop:0}}>Не удалось отобразить очередь. Обновите раздел или перезагрузите страницу.</p>
        <button type="button" onClick={reset} style={{padding:"9px 14px",background:"var(--terminal-accent)",color:"var(--terminal-accent-text)"}}>Повторить</button>
      </div>
      <p><a href="/admin/uploads">Открыть обычную загрузку прайсов</a></p>
    </section>
  );
}
