"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";

const card = { background: "var(--terminal-surface)", border: "1px solid var(--terminal-border)", borderRadius: 14, padding: 18 };
const button = { padding: "9px 14px", border: "1px solid var(--terminal-border)", borderRadius: 9, background: "var(--terminal-surface)", cursor: "pointer" };
const field = { width: "100%", padding: 10, border: "1px solid var(--terminal-border)", borderRadius: 8, boxSizing: "border-box" };
const nice = { gooxi: "Gooxi", supermicro: "Supermicro", intel: "Intel", kingston: "Kingston", seagate: "Seagate" };

async function api(body) {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data?.session?.access_token) throw new Error("Войдите в аккаунт заново.");
  const res = await fetch("/api/admin/export", {
    method: "POST", cache: "no-store",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !Array.isArray(json.rows)) throw new Error(json.error || `Ошибка запроса (${res.status})`);
  return json.rows;
}

function available(qty) {
  const s = String(qty ?? "").trim().replace(/\s/g, "").replace(",", ".");
  // Только явно положительные остатки, включая >100, 100+ и >=1.
  const m = s.match(/^(>=|>|≥)?(\d+(?:\.\d+)?)(\+)?$/);
  if (!m) return false;
  return Number(m[2]) > 0 || m[1] === ">";
}

function normalize(s) { return String(s ?? "").trim().toLowerCase(); }

export default function ExportPage() {
  const [brands, setBrands] = useState([]);
  const [selected, setSelected] = useState([]);
  const [search, setSearch] = useState("");
  const [dedup, setDedup] = useState(true);
  const [stock, setStock] = useState(false);
  const [markup, setMarkup] = useState("0");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    async function load() {
      setLoading(true); setError("");
      try {
        let after = null;
        const all = [];
        while (alive) {
          const rows = await api({ action: "brands", after });
          if (!rows.length) break;
          const next = rows[rows.length - 1].brand_key;
          if (!next || next === after) throw new Error("Не удалось продолжить загрузку брендов.");
          all.push(...rows); after = next;
        }
        if (alive) {
          const list = all.map(b => ({ key: b.brand_key, label: Object.hasOwn(nice, b.brand_key) ? nice[b.brand_key] : b.brand_label }));
          list.sort((a, b) => a.label.localeCompare(b.label, "ru"));
          setBrands(list);
          setSelected(old => old.filter(k => list.some(b => b.key === k)));
        }
      } catch (e) { if (alive) setError(e.message); }
      finally { if (alive) setLoading(false); }
    }
    load();
    return () => { alive = false; };
  }, [reload]);

  const visible = useMemo(() => brands.filter(b => normalize(b.label).includes(normalize(search))), [brands, search]);
  const labels = useMemo(() => new Map(brands.map(b => [b.key, b.label])), [brands]);
  const disabled = busy || loading;

  function toggle(key) { setSelected(old => old.includes(key) ? old.filter(k => k !== key) : [...old, key]); }

  async function download() {
    if (disabled || !selected.length) return;
    const extra = Number(markup);
    if (!markup.trim() || !Number.isFinite(extra) || extra < 0 || extra > 1000) { setError("Введите наценку от 0 до 1000%."); return; }
    if (selected.length > 2000) { setError("Выберите не более 2000 брендов."); return; }
    setBusy(true); setError(""); setStatus("Получаю предложения...");
    try {
      let after = null, scanned = 0;
      const best = new Map(), offers = [];
      for (;;) {
        const rows = await api({ action: "rows", brands: selected, after });
        if (!rows.length) break;
        const next = rows[rows.length - 1].offer_id;
        if (!next || next === after) throw new Error("Не удалось продолжить выгрузку.");
        for (const row of rows) {
          const price = Number(row.price_byn);
          if (!Number.isFinite(price) || price <= 0 || (stock && !available(row.qty))) continue;
          const b = normalize(row.brand), p = normalize(row.pn);
          if (!b || !p) continue;
          if (dedup) {
            const key = JSON.stringify([b, p]);
            const current = best.get(key);
            if (!current || price < Number(current.price_byn)) best.set(key, row);
          } else offers.push(row);
        }
        scanned += rows.length;
        after = next;
        setStatus(`Получено предложений: ${scanned.toLocaleString("ru-RU")}`);
        if (scanned > 500000) throw new Error("Слишком много предложений для одной выгрузки. Разделите бренды на несколько файлов.");
      }
      const result = dedup ? [...best.values()] : offers;
      if (!result.length) throw new Error("Нет товаров по выбранным параметрам.");
      result.sort((a, b) => normalize(a.brand).localeCompare(normalize(b.brand), "ru") || String(a.pn).localeCompare(String(b.pn), "ru") || Number(a.price_byn) - Number(b.price_byn));
      setStatus(`Формирую Excel: ${result.length.toLocaleString("ru-RU")} строк...`);
      const XLSX = await import("xlsx");
      const data = [["Бренд", "Артикул", "Наименование", "Количество", "Цена BYN"]];
      for (const row of result) {
        const price = Number(row.price_byn);
        // В исходном представлении цена уже округлена до двух знаков.
        const finalPrice = extra === 0 ? price : Math.round((price * (1 + extra / 100) + Number.EPSILON) * 100) / 100;
        data.push([labels.get(normalize(row.brand)) || String(row.brand), String(row.pn), String(row.name ?? ""), String(row.qty ?? ""), finalPrice]);
      }
      const ws = XLSX.utils.aoa_to_sheet(data);
      ws["!cols"] = [{ wch: 20 }, { wch: 28 }, { wch: 90 }, { wch: 17 }, { wch: 18 }];
      ws["!autofilter"] = { ref: ws["!ref"] };
      for (let i = 1; i < data.length; i++) {
        const cell = ws[XLSX.utils.encode_cell({ r: i, c: 4 })];
        if (cell) cell.z = "0.00";
      }
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Прайс-лист");
      const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Minsk", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      XLSX.writeFile(wb, `B2BPart_price_${date}.xlsx`, { compression: true });
      setStatus(`Готово: ${result.length.toLocaleString("ru-RU")} позиций. Excel сформирован.`);
    } catch (e) { setError(e.message || "Не удалось сформировать прайс."); setStatus(""); }
    finally { setBusy(false); }
  }

  return (
    <div style={{ maxWidth: 1100, color: "var(--terminal-text)" }}>
      <h1 style={{ marginTop: 0 }}>Выгрузка прайсов</h1>
      <p style={{ color: "var(--terminal-muted)" }}>Готовые цены сайта в BYN. Выберите бренды и скачайте Excel для клиента.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,320px),1fr))", gap: 16, alignItems: "start" }}>
        <section style={card}>
          <h3 style={{ marginTop: 0 }}>Бренды</h3>
          <input style={field} placeholder="Поиск бренда..." value={search} disabled={disabled} onChange={e => setSearch(e.target.value)} />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "12px 0" }}>
            <button type="button" style={button} disabled={disabled} onClick={() => setSelected(old => [...new Set([...old, ...visible.map(b => b.key)])])}>Выбрать видимые</button>
            <button type="button" style={button} disabled={disabled} onClick={() => setSelected([])}>Сбросить</button>
            <button type="button" style={button} disabled={disabled} onClick={() => setReload(n => n + 1)}>Обновить</button>
          </div>
          <div style={{ maxHeight: 380, overflowY: "auto", border: "1px solid var(--terminal-border)", borderRadius: 8, padding: 10 }}>
            {loading ? "Загрузка брендов..." : visible.length ? visible.map(b => (
              <label key={b.key} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 2px" }}>
                <input type="checkbox" checked={selected.includes(b.key)} disabled={disabled} onChange={() => toggle(b.key)} />{b.label}
              </label>
            )) : "Бренды не найдены"}
          </div>
          <div style={{ marginTop: 12, fontSize: 14, color: "var(--terminal-muted)" }}>Всего: {brands.length} · Выбрано: {selected.length}</div>
        </section>
        <section style={card}>
          <h3 style={{ marginTop: 0 }}>Настройки выгрузки</h3>
          <div style={{ display: "grid", gap: 12 }}>
            <label><input type="checkbox" checked={dedup} disabled={disabled} onChange={e => setDedup(e.target.checked)} /> Оставить минимальную цену по бренду и артикулу</label>
            <label><input type="checkbox" checked={stock} disabled={disabled} onChange={e => setStock(e.target.checked)} /> Только явно положительные остатки</label>
            <label>Дополнительная наценка, %<input style={{ ...field, marginTop: 6 }} type="number" min="0" max="1000" step="0.1" disabled={disabled} value={markup} onChange={e => setMarkup(e.target.value)} /></label>
            <div style={{ background: "var(--terminal-raised)", padding: 12, borderRadius: 8, fontSize: 14 }}>Цена сайта: <strong>1 000 BYN</strong><br />Цена выгрузки: <strong>{(1000 * (1 + (Number(markup) || 0) / 100)).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} BYN</strong><br /><span style={{ color: "var(--terminal-muted)" }}>НДС отдельно не добавляется и не вычитается.</span></div>
            <div style={{ fontSize: 14 }}><strong>Выбранные бренды:</strong><div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>{selected.length ? selected.map(k => <button key={k} type="button" style={{ ...button, padding: "5px 9px" }} disabled={disabled} onClick={() => toggle(k)}>{labels.get(k) || k} ×</button>) : "Не выбраны"}</div></div>
            <button type="button" onClick={download} disabled={disabled || !selected.length} style={{ ...button, background: disabled || !selected.length ? "var(--terminal-raised)" : "var(--terminal-accent)", color: disabled || !selected.length ? "var(--terminal-muted)" : "var(--terminal-accent-text)", border: 0, fontWeight: 600, padding: 12 }}>{busy ? "Формирование прайса..." : "Скачать Excel (.xlsx)"}</button>
            {status && <div role="status" style={{ fontSize: 14, color: "var(--terminal-green)" }}>{status}</div>}
            {error && <div role="alert" style={{ color: "var(--terminal-error)", fontSize: 14, whiteSpace: "pre-wrap" }}>{error}</div>}
          </div>
        </section>
      </div>
    </div>
  );
}

