
"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";

const table = "b2b_client_price_feeds";
const fields = "id,client_name,brands,markup,dedup,stock_only,active,token,created_at,updated_at";
const card = { background: "var(--terminal-surface)", border: "1px solid var(--terminal-border)", borderRadius: 14, padding: 18, minWidth: 0 };
const btn = { padding: "9px 12px", border: "1px solid var(--terminal-border)", borderRadius: 9, background: "var(--terminal-surface)", cursor: "pointer", fontSize: 14 };
const field = { width: "100%", padding: 10, border: "1px solid var(--terminal-border)", borderRadius: 8, boxSizing: "border-box" };
const nice = { gooxi: "Gooxi", supermicro: "Supermicro", intel: "Intel", kingston: "Kingston", seagate: "Seagate" };
const empty = () => ({ id: null, client_name: "", brands: [], markup: "0", dedup: true, stock_only: false, active: true });
const normalize = s => String(s ?? "").trim().toLowerCase();
const brandLabel = (key, fallback = key) => Object.hasOwn(nice, key) ? nice[key] : fallback;

async function loadBrands() {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data?.session?.access_token) throw new Error("Войдите в аккаунт заново.");
  let after = null;
  const result = [];
  for (;;) {
    const res = await fetch("/api/admin/export", {
      method: "POST", cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
      body: JSON.stringify({ action: "brands", after }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !Array.isArray(json.rows)) throw new Error(json.error || "Не удалось загрузить бренды.");
    if (!json.rows.length) break;
    const next = json.rows[json.rows.length - 1].brand_key;
    if (!next || next === after) throw new Error("Ошибка пагинации брендов.");
    result.push(...json.rows.map(b => ({ key: b.brand_key, label: brandLabel(b.brand_key, b.brand_label) })));
    after = next;
  }
  return result.sort((a, b) => a.label.localeCompare(b.label, "ru"));
}

async function loadFeeds() {
  const result = [];
  let after = null;
  for (;;) {
    let q = supabase.from(table).select(fields).order("id", { ascending: true }).limit(200);
    if (after) q = q.gt("id", after);
    const { data, error } = await q;
    if (error) throw error;
    if (!data?.length) break;
    result.push(...data);
    const next = data[data.length - 1].id;
    if (next === after) throw new Error("Ошибка пагинации шаблонов.");
    after = next;
  }
  return result.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

function linkFor(row, format) {
  return new URL(`/feed/${row.token}?format=${format}`, window.location.origin).href;
}
function randomToken() {
  const bytes = new Uint8Array(32);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, n => n.toString(16).padStart(2, "0")).join("");
}

export default function ClientPricesPage() {
  const [brands, setBrands] = useState([]);
  const [feeds, setFeeds] = useState([]);
  const [form, setForm] = useState(empty);
  const [search, setSearch] = useState("");
  const [clientSearch, setClientSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true); setError("");
    Promise.all([loadBrands(), loadFeeds()]).then(([b, f]) => {
      if (alive) { setBrands(b); setFeeds(f); }
    }).catch(e => { if (alive) setError(e.message || "Ошибка загрузки данных."); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [reload]);

  const labels = useMemo(() => new Map(brands.map(b => [b.key, b.label])), [brands]);
  const visible = useMemo(() => brands.filter(b => normalize(b.label).includes(normalize(search)) || b.key.includes(normalize(search))), [brands, search]);
  const visibleFeeds = feeds.filter(f => normalize(f.client_name).includes(normalize(clientSearch)));
  const disabled = loading || busy;
  const saved = feeds.find(f => f.id === form.id);
  const set = (key, value) => setForm(old => ({ ...old, [key]: value }));
  function toggle(key) { setForm(old => ({ ...old, brands: old.brands.includes(key) ? old.brands.filter(b => b !== key) : [...old.brands, key] })); }
  function edit(row) {
    setForm({ id: row.id, client_name: row.client_name, brands: [...row.brands], markup: String(row.markup), dedup: row.dedup, stock_only: row.stock_only, active: row.active });
    setSearch(""); setError(""); setStatus("");
  }
  function fresh() { setForm(empty()); setSearch(""); setError(""); setStatus(""); }
  function remember(row) { setFeeds(old => old.some(f => f.id === row.id) ? old.map(f => f.id === row.id ? row : f) : [row, ...old]); }

  async function save(e) {
    e.preventDefault();
    if (disabled) return;
    const name = form.client_name.trim(), markup = Number(form.markup);
    if (!name || name.length > 200) return setError("Укажите название клиента (до 200 символов).");
    if (!form.brands.length || form.brands.length > 2000) return setError("Выберите от 1 до 2000 брендов.");
    if (!form.markup.trim() || !Number.isFinite(markup) || markup < 0 || markup > 1000) return setError("Наценка должна быть от 0 до 1000%.");
    const payload = { client_name: name, brands: [...new Set(form.brands)], markup: Math.round(markup * 100) / 100, dedup: form.dedup, stock_only: form.stock_only, active: form.active };
    setBusy(true); setError(""); setStatus("");
    try {
      const q = form.id ? supabase.from(table).update(payload).eq("id", form.id) : supabase.from(table).insert(payload);
      const { data, error } = await q.select(fields).single();
      if (error) throw error;
      remember(data); edit(data); setStatus("Настройки сохранены. Ссылки готовы.");
    } catch (e) { setError(e.message || "Не удалось сохранить настройки."); }
    finally { setBusy(false); }
  }

  async function updateRow(row, change, success) {
    if (disabled) return;
    setBusy(true); setError(""); setStatus("");
    try {
      const { data, error } = await supabase.from(table).update(change).eq("id", row.id).select(fields).single();
      if (error) throw error;
      remember(data);
      // Не сбрасываем несохранённые поля формы при перевыпуске токена.
      if (row.id === form.id && "active" in change) set("active", data.active);
      setStatus(success);
    } catch (e) { setError(e.message || "Не удалось изменить ссылку."); }
    finally { setBusy(false); }
  }
  function rotate(row) {
    if (!window.confirm("Перевыпустить ссылку? Старые ссылки Excel и CSV перестанут работать.")) return;
    try { updateRow(row, { token: randomToken() }, "Ссылки перевыпущены. Передайте клиенту новые."); }
    catch (e) { setError("Не удалось создать новый токен."); }
  }
  async function copyLink(row, format) {
    const link = linkFor(row, format);
    try { await navigator.clipboard.writeText(link); setStatus(`Ссылка ${format.toUpperCase()} скопирована.`); setError(""); }
    catch { window.prompt("Скопируйте ссылку:", link); }
  }
  const label = key => labels.get(key) || brandLabel(key);

  return (
    <div style={{ maxWidth: 1250, color: "var(--terminal-text)" }}>
      <h1 style={{ marginTop: 0 }}>Индивидуальные прайсы</h1>
      <p style={{ color: "var(--terminal-muted)" }}>Сохраните бренды и условия клиента. Ссылки формируют актуальный прайс из цен сайта при каждом запросе.</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        <button type="button" style={btn} disabled={disabled} onClick={fresh}>+ Новый прайс</button>
        <button type="button" style={btn} disabled={disabled} onClick={() => setReload(n => n + 1)}>Обновить данные</button>
      </div>
      {loading && <p role="status">Загружаю настройки и бренды...</p>}
      {error && <p role="alert" style={{ color: "var(--terminal-error)", whiteSpace: "pre-wrap" }}>{error}</p>}
      {status && <p role="status" style={{ color: "var(--terminal-green)" }}>{status}</p>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,340px),1fr))", gap: 16, alignItems: "start" }}>
        <form style={{ ...card, display: "grid", gap: 12 }} onSubmit={save}>
          <h3 style={{ margin: 0 }}>{form.id ? "Редактирование прайса" : "Новый прайс клиента"}</h3>
          <label>Название компании<input style={{ ...field, marginTop: 5 }} value={form.client_name} maxLength={200} required disabled={disabled} onChange={e => set("client_name", e.target.value)} placeholder="ООО ..." /></label>
          <strong>Бренды ({form.brands.length})</strong>
          <input style={field} value={search} disabled={disabled} onChange={e => setSearch(e.target.value)} placeholder="Поиск бренда..." />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" style={btn} disabled={disabled} onClick={() => setForm(old => ({ ...old, brands: [...new Set([...old.brands, ...visible.map(b => b.key)])] }))}>Выбрать видимые</button>
            <button type="button" style={btn} disabled={disabled} onClick={() => set("brands", [])}>Сбросить</button>
          </div>
          <div style={{ maxHeight: 240, overflowY: "auto", padding: 10, border: "1px solid var(--terminal-border)", borderRadius: 8 }}>
            {visible.length ? visible.map(b => <label key={b.key} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 0" }}><input type="checkbox" checked={form.brands.includes(b.key)} disabled={disabled} onChange={() => toggle(b.key)} />{b.label}</label>) : "Нет брендов по запросу"}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
            {form.brands.map(b => <button type="button" key={b} style={{ ...btn, padding: "4px 7px" }} disabled={disabled} onClick={() => toggle(b)}>{label(b)} ×</button>)}
          </div>
          <label>Дополнительная наценка, %<input style={{ ...field, marginTop: 5 }} type="number" min="0" max="1000" step="0.01" required value={form.markup} disabled={disabled} onChange={e => set("markup", e.target.value)} /></label>
          <div style={{ background: "var(--terminal-raised)", padding: 12, borderRadius: 8, fontSize: 14 }}>Цена сайта: 1 000 BYN → <strong>{(1000 * (1 + (Number(form.markup) || 0) / 100)).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} BYN</strong><br /><span style={{ color: "var(--terminal-muted)" }}>НДС отдельно не начисляется.</span></div>
          <label><input type="checkbox" checked={form.dedup} disabled={disabled} onChange={e => set("dedup", e.target.checked)} /> Минимальная цена по бренду и артикулу</label>
          <label><input type="checkbox" checked={form.stock_only} disabled={disabled} onChange={e => set("stock_only", e.target.checked)} /> Только явно положительные остатки</label>
          <label><input type="checkbox" checked={form.active} disabled={disabled} onChange={e => set("active", e.target.checked)} /> Ссылка активна</label>
          <button type="submit" disabled={disabled || !form.brands.length} style={{ ...btn, background: disabled || !form.brands.length ? "var(--terminal-raised)" : "var(--terminal-accent)", color: disabled || !form.brands.length ? "var(--terminal-muted)" : "var(--terminal-accent-text)", border: 0, fontWeight: 600, padding: 12 }}>{busy ? "Сохранение..." : form.id ? "Сохранить изменения" : "Создать прайс и ссылки"}</button>
          {saved && <div style={{ fontSize: 13, color: "var(--terminal-muted)" }}>После изменения настроек адрес ссылки остаётся прежним. Скопировать сохранённую ссылку можно справа.</div>}
        </form>
        <section style={{ ...card, display: "grid", gap: 12 }}>
          <h3 style={{ margin: 0 }}>Сохранённые прайсы ({feeds.length})</h3>
          <input style={field} value={clientSearch} onChange={e => setClientSearch(e.target.value)} placeholder="Поиск клиента..." />
          {!visibleFeeds.length && !loading && <p style={{ color: "var(--terminal-muted)" }}>Нет сохранённых прайсов по запросу.</p>}
          {visibleFeeds.map(row => (
            <div key={row.id} style={{ border: `1px solid ${row.id === form.id ? "var(--terminal-green)" : "var(--terminal-border)"}`, borderRadius: 10, padding: 12, display: "grid", gap: 8 }}>
              <div style={{ display: "flex", gap: 8, justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}><strong style={{ overflowWrap: "anywhere" }}>{row.client_name}</strong><span style={{ color: row.active ? "var(--terminal-green)" : "var(--terminal-muted)", fontSize: 13 }}>{row.active ? "Активен" : "Отключён"}</span></div>
              <div style={{ color: "var(--terminal-muted)", fontSize: 13, overflowWrap: "anywhere" }}>{row.brands.map(label).join(", ")} · +{row.markup}% · {row.dedup ? "Без дубликатов" : "Все предложения"} · {row.stock_only ? "В наличии" : "Все остатки"}</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                <button type="button" style={btn} disabled={disabled || !row.active} onClick={() => copyLink(row, "xlsx")}>Копировать Excel</button>
                <button type="button" style={btn} disabled={disabled || !row.active} onClick={() => copyLink(row, "csv")}>Копировать CSV</button>
                <button type="button" style={btn} disabled={disabled || !row.active} onClick={() => window.open(linkFor(row, "xlsx"), "_blank", "noopener,noreferrer")}>Проверить Excel</button>
                <button type="button" style={btn} disabled={disabled || !row.active} onClick={() => window.open(linkFor(row, "csv"), "_blank", "noopener,noreferrer")}>Проверить CSV</button>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                <button type="button" style={btn} disabled={disabled} onClick={() => edit(row)}>Редактировать</button>
                <button type="button" style={btn} disabled={disabled} onClick={() => updateRow(row, { active: !row.active }, row.active ? "Ссылка отключена." : "Ссылка включена.")}>{row.active ? "Отключить" : "Включить"}</button>
                <button type="button" style={btn} disabled={disabled} onClick={() => rotate(row)}>Перевыпустить ссылку</button>
              </div>
            </div>
          ))}
          <p style={{ fontSize: 13, color: "var(--terminal-muted)", marginBottom: 0 }}>Ссылка работает без входа в аккаунт. Передавайте её только нужному клиенту. Если ссылка утекла, перевыпустите её.</p>
        </section>
      </div>
    </div>
  );
}
