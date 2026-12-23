"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabaseClient";

const PERIODS = [
  ["7d", "7 дней"],
  ["30d", "30 дней"],
  ["90d", "90 дней"],
  ["6m", "6 месяцев"]
];
const COLORS = ["#2563eb", "#0f8b70", "#9333ea", "#d97706", "#0891b2", "#db2777"];
const button = {
  border: "1px solid #d1d5db", borderRadius: 9, padding: "8px 12px",
  background: "#fff", color: "#111827", fontSize: 13, cursor: "pointer", fontWeight: 600
};
const panel = { border: "1px solid #e5e7eb", borderRadius: 12, padding: 14, marginTop: 16 };
const th = { textAlign: "left", padding: "9px 10px", background: "#f8fafc", borderBottom: "1px solid #e5e7eb", whiteSpace: "nowrap" };
const td = { padding: "8px 10px", borderBottom: "1px solid #e5e7eb", whiteSpace: "nowrap" };

function numeric(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function money(value) {
  const n = numeric(value);
  return n === null ? "—" : n.toLocaleString("ru-RU", {
    minimumFractionDigits: 2, maximumFractionDigits: 2
  });
}

function formatDate(value, short = false) {
  const date = new Date(value);
  if (value === null || value === undefined || Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("ru-RU", {
    timeZone: "Europe/Minsk",
    day: "2-digit", month: "2-digit",
    ...(short ? {} : { year: "numeric", hour: "2-digit", minute: "2-digit" })
  });
}

function percent(value) {
  const n = numeric(value);
  return n === null ? "—" : (n * 100).toLocaleString("ru-RU", { maximumFractionDigits: 2 }) + "%";
}

function rate(value) {
  const n = numeric(value);
  return n === null ? "—" : n.toLocaleString("ru-RU", { maximumFractionDigits: 6 });
}

// Must not interpolate missing prices or draw prices before the first record.
function HistoryChart({ series, unit }) {
  const [hover, setHover] = useState(null);
  const W = 760, H = 270, L = 79, R = 22, T = 16, B = 34;
  const all = series.flatMap(s => s.points.map(p => ({ t: Date.parse(p.at), v: numeric(p.value) })))
    .filter(p => Number.isFinite(p.t));
  const values = all.filter(p => p.v !== null).map(p => p.v);
  const times = [...new Set(all.map(p => p.t))].sort((a, b) => a - b);
  if (!values.length || !times.length) return (
    <div style={{ padding: "28px 12px", textAlign: "center", color: "#6b7280" }}>
      Нет числовых цен за выбранный период.
    </div>
  );

  const xmin = times[0], xmax = times[times.length - 1];
  const lo = Math.min(...values), hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.1, Math.abs(hi) * 0.015, 0.01);
  const ymin = Math.max(0, lo - pad), ymax = hi + pad;
  const x = t => xmin === xmax ? (L + W - R) / 2 : L + (t - xmin) / (xmax - xmin) * (W - L - R);
  const y = v => H - B - (v - ymin) / (ymax - ymin || 1) * (H - T - B);
  const shown = hover !== null && times.includes(hover) ? hover : null;

  function onPointerMove(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    const localX = (e.clientX - rect.left) / rect.width * W;
    const target = xmin + (localX - L) / (W - L - R) * (xmax - xmin);
    let closest = times[0];
    for (const t of times) if (Math.abs(t - target) < Math.abs(closest - target)) closest = t;
    setHover(closest);
  }

  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 18px", fontSize: 13, margin: "4px 0 12px" }}>
        {series.map(s => (
          <span key={s.key} style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <span style={{ width: 18, borderTop: "3px " + (s.dashed ? "dashed " : "solid ") + s.color }} />
            {s.label}
          </span>
        ))}
      </div>
      <div style={{ overflowX: "auto" }}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`График истории цен, ${unit}`}
          onPointerMove={onPointerMove} onPointerLeave={() => setHover(null)}
          style={{ width: "100%", minWidth: 480, height: "auto", display: "block", touchAction: "pan-y" }}>
          <title>Ступенчатый график: цена сохраняется до следующего зарегистрированного изменения</title>
          {[0, 1, 2, 3, 4].map(i => {
            const v = ymin + (ymax - ymin) * i / 4;
            return <g key={i}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#e5e7eb" />
              <text x={L - 9} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#6b7280">{money(v)}</text>
            </g>;
          })}
          {(xmin === xmax ? [xmin] : Array.from({ length: 5 }, (_, i) => xmin + (xmax - xmin) * i / 4)).map((time, i) => (
            <text key={i} x={x(time)} y={H - 12} textAnchor="middle" fontSize="11" fill="#6b7280">{formatDate(time, true)}</text>
          ))}
          {series.map(s => {
            let previous = null;
            let path = "";
            const circles = [];
            for (const p of s.points) {
              const t = Date.parse(p.at), val = numeric(p.value);
              if (!Number.isFinite(t)) continue;
              if (val === null) {
                if (previous !== null) path += ` H ${x(t)}`;
                previous = null;
                continue;
              }
              if (previous === null) path += ` M ${x(t)} ${y(val)}`;
              else path += ` H ${x(t)} V ${y(val)}`;
              if (previous === null || val !== previous) circles.push({ t, val });
              previous = val;
            }
            return (
              <g key={s.key}>
                <path d={path} fill="none" stroke={s.color} strokeWidth="2.5" strokeDasharray={s.dashed ? "6 4" : undefined} strokeLinejoin="round" />
                {circles.map((p, i) => <circle key={i} cx={x(p.t)} cy={y(p.val)} r="3" fill="#fff" stroke={s.color} strokeWidth="1.8" />)}
              </g>
            );
          })}
          {shown !== null && <line x1={x(shown)} x2={x(shown)} y1={T} y2={H - B} stroke="#64748b" strokeDasharray="4 4" />}
        </svg>
      </div>
      {shown !== null ? (
        <div style={{ background: "#f8fafc", padding: "9px 12px", borderRadius: 8, fontSize: 13, display: "flex", gap: "8px 16px", flexWrap: "wrap" }}>
          <strong>{formatDate(shown)}</strong>
          {series.map(s => {
            const p = s.points.filter(p => Date.parse(p.at) <= shown).at(-1);
            return <span key={s.key} style={{ color: s.color }}>{s.label}: {money(p?.value)} {unit}</span>;
          })}
        </div>
      ) : <div style={{ minHeight: 34, color: "#6b7280", fontSize: 12 }}>Наведите на график, чтобы увидеть цену на дату.</div>}
    </div>
  );
}

function Summary({ label, points, field }) {
  const valid = points.map(p => numeric(p[field])).filter(v => v !== null);
  const first = valid[0];
  const last = numeric(points.at(-1)?.[field]);
  const change = first > 0 && last !== null ? 100 * (last - first) / first : null;
  return (
    <div style={{ flex: "1 1 200px", border: "1px solid #e5e7eb", padding: "12px 14px", borderRadius: 12 }}>
      <div style={{ fontSize: 13, color: "#64748b" }}>{label}</div>
      <div style={{ margin: "5px 0", fontSize: 21, fontWeight: 700 }}>{last === null ? "По запросу / нет данных" : money(last) + " BYN"}</div>
      <div style={{ color: change === null ? "#64748b" : change > 0 ? "#b45309" : change < 0 ? "#0f766e" : "#64748b", fontSize: 12 }}>
        {change === null ? "Изменение не рассчитано" : (change > 0 ? "+" : "") + change.toFixed(2).replace(".", ",") + "% за доступный период"}
      </div>
    </div>
  );
}

function AdminHistory({ list }) {
  const [selectedId, setSelectedId] = useState(null);
  const [currency, setCurrency] = useState("USD");
  const [showTable, setShowTable] = useState(true);
  const selected = list.find(s => String(s.product_id) === selectedId) || list.find(s => s.selected) || list[0];
  const selectedIndex = list.indexOf(selected);
  const chosenCurrency = selected?.points.some(p => numeric(p[currency === "USD" ? "price_usd" : "price_rub"]) !== null)
    ? currency
    : currency === "USD" && selected?.points.some(p => numeric(p.price_rub) !== null) ? "RUB"
    : currency === "RUB" && selected?.points.some(p => numeric(p.price_usd) !== null) ? "USD" : currency;
  const field = chosenCurrency === "USD" ? "price_usd" : "price_rub";
  const label = (s, i) => s.supplier + (s.selected ? " • выбранное" : "") +
    (list.filter(a => a.supplier_id === s.supplier_id).length > 1 ? ` (#${i + 1})` : "");
  const saleSeries = list.map((s, i) => ({
    key: String(s.product_id), label: label(s, i), color: COLORS[i % COLORS.length],
    points: s.points.map(p => ({ at: p.at, value: p.sale_byn }))
  }));
  // Record only actual changes plus endpoints in the detail table.
  const tablePoints = useMemo(() => {
    const fields = ["observed_at", "settings_at", "price_rub", "price_usd", "sale_byn", "is_available", "is_active",
      "fx_rate", "usd_to_rub_rate", "markup_pct", "rub_discount_pct", "usd_discount_pct"];
    const points = selected?.points || [];
    return points.filter((p, i) => i === 0 || i === points.length - 1 || fields.some(k => p[k] !== points[i - 1][k])).slice().reverse();
  }, [selected]);

  if (!selected) return null;
  return (
    <section style={panel}>
      <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Сравнение поставщиков · администратор</h3>
      <HistoryChart series={saleSeries} unit="BYN" />
      <div style={{ marginTop: 18, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <label htmlFor="history-supplier" style={{ fontSize: 13, fontWeight: 600 }}>Закупочная цена</label>
        <select id="history-supplier" value={String(selected.product_id)} onChange={e => setSelectedId(e.target.value)}
          style={{ ...button, maxWidth: "100%" }}>
          {list.map((s, i) => <option key={s.product_id} value={String(s.product_id)}>{label(s, i)}</option>)}
        </select>
        <div style={{ display: "flex", gap: 5 }}>
          {["USD", "RUB"].map(c => {
            const available = selected.points.some(p => numeric(p[c === "USD" ? "price_usd" : "price_rub"]) !== null);
            return <button key={c} type="button" disabled={!available} aria-pressed={chosenCurrency === c}
              onClick={() => setCurrency(c)} style={{ ...button, background: chosenCurrency === c ? "#111827" : "#fff", color: chosenCurrency === c ? "#fff" : "#111827", opacity: available ? 1 : 0.45 }}>{c}</button>;
          })}
        </div>
      </div>
      <HistoryChart series={[{
        key: String(selected.product_id) + field, label: label(selected, selectedIndex),
        color: COLORS[selectedIndex % COLORS.length], points: selected.points.map(p => ({ at: p.at, value: p[field] }))
      }]} unit={chosenCurrency} />
      <button style={{ ...button, margin: "7px 0" }} onClick={() => setShowTable(v => !v)} type="button" aria-expanded={showTable}>
        {showTable ? "Скрыть детали расчёта" : "Показать детали расчёта"}
      </button>
      {showTable && <div style={{ overflowX: "auto", fontSize: 12, maxHeight: 300, overflowY: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead><tr>{["На дату", "Закупка RUB", "Закупка USD", "Продажа BYN", "RUB → BYN", "USD → RUB", "Наценка", "Скидка RUB / USD", "Статус"].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>{tablePoints.map(p => <tr key={p.at}>
            <td style={td}>{formatDate(p.at)}</td><td style={td}>{money(p.price_rub)}</td><td style={td}>{money(p.price_usd)}</td>
            <td style={td}>{money(p.sale_byn)}</td><td style={td}>{rate(p.fx_rate)}</td><td style={td}>{rate(p.usd_to_rub_rate)}</td>
            <td style={td}>{percent(p.markup_pct)}</td><td style={td}>{percent(p.rub_discount_pct)} / {percent(p.usd_discount_pct)}</td>
            <td style={td}>{p.is_active === false ? "Поставщик отключён" : p.is_available ? "В прайсе" : "Нет в прайсе"}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      <p style={{ fontSize: 12, color: "#64748b", marginBottom: 0 }}>«В прайсе» означает наличие позиции в прайс-листе, а не физический остаток на складе.</p>
    </section>
  );
}

export default function PriceHistoryDialog({ row, onClose, isAdmin }) {
  const ref = useRef(null);
  const [period, setPeriod] = useState("30d");
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState("");

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setResult(null);
    setErrorText("");
    async function run() {
      try {
        const { data, error } = await supabase.rpc("price_history_for_offer", {
          p_offer_id: String(row.id), p_period: period
        });
        if (error) throw error;
        if (cancelled) return;
        if (!data || !Array.isArray(data.points)) throw new Error("Invalid response");
        setResult(data);
      } catch (e) {
        if (cancelled) return;
        console.warn("Price history request failed:", e?.code || "request");
        setErrorText(e?.code === "P0002" ? "Прайс обновился. Закройте окно и выполните поиск заново."
          : e?.code === "42501" ? "Войдите в аккаунт, чтобы посмотреть историю."
          : "Не удалось получить историю цен. Попробуйте ещё раз.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    run();
    return () => { cancelled = true; };
  }, [row.id, period, request]);

  const points = result?.points || [];
  const comparison = result?.comparison_enabled === true;
  const series = [
    { key: "chosen", color: COLORS[0], label: "Выбранное предложение", points: points.map(p => ({ at: p.at, value: p.selected_byn })) },
    ...(comparison ? [{ key: "minimum", color: COLORS[1], dashed: true, label: "Минимум сопоставимых предложений", points: points.map(p => ({ at: p.at, value: p.minimum_byn })) }] : [])
  ];

  return (
    <dialog ref={ref} aria-labelledby="price-history-title" onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => { if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose(); } }}
      style={{ width: "min(900px, calc(100vw - 24px))", maxWidth: "none", maxHeight: "calc(100dvh - 24px)", padding: 0, border: "1px solid #dbe3ee", borderRadius: 16, color: "#111827", background: "#fff", boxShadow: "0 18px 70px #0f172a40" }}>
      <style>{'dialog::backdrop { background: rgba(15,23,42,.52); }'}</style>
      <div style={{ padding: 20 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <h2 id="price-history-title" style={{ margin: 0, fontSize: 21 }}>История цен</h2>
            <div style={{ fontWeight: 600, fontSize: 14, marginTop: 7, overflowWrap: "anywhere" }}>{row.brand} · {row.pn}</div>
            <div style={{ fontSize: 13, color: "#64748b", marginTop: 4, overflowWrap: "anywhere" }}>{row.name}</div>
          </div>
          <button autoFocus type="button" onClick={onClose} aria-label="Закрыть историю цен" style={{ ...button, fontSize: 19, padding: "3px 11px" }}>×</button>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "18px 0 14px" }}>
          {PERIODS.map(([id, label]) => <button key={id} type="button" onClick={() => setPeriod(id)} aria-pressed={period === id}
            style={{ ...button, background: period === id ? "#111827" : "#fff", color: period === id ? "#fff" : "#111827" }}>{label}</button>)}
        </div>
        {loading ? <div role="status" style={{ padding: 30, textAlign: "center", color: "#64748b" }}>Загружаем историю цен…</div>
          : errorText ? <div role="alert" style={panel}><div>{errorText}</div><button style={{ ...button, marginTop: 10 }} onClick={() => setRequest(n => n + 1)} type="button">Повторить</button></div>
          : !points.length ? <div style={panel}>История по этой позиции пока не накоплена. Она появится после записи следующих данных.</div>
          : <>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <Summary label="Выбранное предложение" points={points} field="selected_byn" />
              {comparison && <Summary label="Минимальная сопоставимая цена" points={points} field="minimum_byn" />}
            </div>
            <section style={panel}>
              <h3 style={{ fontSize: 15, margin: "0 0 10px" }}>Динамика цены · BYN с НДС</h3>
              <HistoryChart series={series} unit="BYN" />
              <p style={{ color: "#64748b", fontSize: 12, margin: "10px 0 0" }}>
                {result.resolution === "daily" ? "Из-за большого числа изменений показаны дневные срезы. " : ""}Данные за доступный период. Сравнение только по совпадающим бренду, P/N и названию; одинаковые строки одного прайса сгруппированы по минимальной цене. Отсутствие цены не считается нулём.
                {!comparison && " Для этой позиции надёжное сравнение с другими предложениями недоступно."}
              </p>
              <details style={{ marginTop: 10, fontSize: 13 }}>
                <summary style={{ cursor: "pointer", fontWeight: 600 }}>Цены по датам</summary>
                <div style={{ maxHeight: 260, overflow: "auto", marginTop: 8 }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                    <thead><tr><th style={th}>Дата</th><th style={th}>Выбранная, BYN</th>{comparison && <th style={th}>Минимальная, BYN</th>}</tr></thead>
                    <tbody>{[...points].reverse().map(p => <tr key={p.at}><td style={td}>{formatDate(p.at)}</td><td style={td}>{money(p.selected_byn)}</td>{comparison && <td style={td}>{money(p.minimum_byn)}</td>}</tr>)}</tbody>
                  </table>
                </div>
              </details>
            </section>
            {isAdmin && Array.isArray(result.admin_series) && result.admin_series.length > 0 && <AdminHistory key={period} list={result.admin_series} />}
          </>}
      </div>
    </dialog>
  );
}
