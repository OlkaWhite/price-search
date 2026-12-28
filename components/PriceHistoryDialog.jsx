"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabaseClient";

const PERIODS = [
  ["7d", "7 дней"],
  ["30d", "30 дней"],
  ["90d", "90 дней"],
  ["6m", "6 месяцев"]
];
const COLORS = ["var(--terminal-chart-blue, #86adff)", "var(--terminal-green, #69dbad)", "var(--terminal-chart-purple, #c5a6ff)", "var(--terminal-amber, #ffc974)", "var(--terminal-chart-cyan, #6dd5ed)", "var(--terminal-chart-pink, #f7a7d6)"];
const button = {
  border: "1px solid var(--terminal-border, #d1d5db)", borderRadius: 9, padding: "8px 12px",
  background: "var(--terminal-raised, #fff)", color: "var(--terminal-text, #111827)", fontSize: 13, cursor: "pointer", fontWeight: 600
};
const panel = { border: "1px solid var(--terminal-border, #e5e7eb)", borderRadius: 12, padding: 14, marginTop: 16 };
const th = { textAlign: "left", padding: "9px 10px", background: "var(--terminal-raised, #f8fafc)", borderBottom: "1px solid var(--terminal-border, #e5e7eb)", whiteSpace: "nowrap" };
const td = { padding: "8px 10px", borderBottom: "1px solid var(--terminal-border, #e5e7eb)", whiteSpace: "nowrap" };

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
    <div style={{ padding: "28px 12px", textAlign: "center", color: "var(--terminal-muted, #6b7280)" }}>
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
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--terminal-border, #e5e7eb)" />
              <text x={L - 9} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--terminal-muted, #6b7280)">{money(v)}</text>
            </g>;
          })}
          {(xmin === xmax ? [xmin] : Array.from({ length: 5 }, (_, i) => xmin + (xmax - xmin) * i / 4)).map((time, i) => (
            <text key={i} x={x(time)} y={H - 12} textAnchor="middle" fontSize="11" fill="var(--terminal-muted, #6b7280)">{formatDate(time, true)}</text>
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
                {circles.map((p, i) => <circle key={i} cx={x(p.t)} cy={y(p.val)} r="3" fill="var(--terminal-surface, #fff)" stroke={s.color} strokeWidth="1.8" />)}
              </g>
            );
          })}
          {shown !== null && <line x1={x(shown)} x2={x(shown)} y1={T} y2={H - B} stroke="var(--terminal-muted, #64748b)" strokeDasharray="4 4" />}
        </svg>
      </div>
      {shown !== null ? (
        <div style={{ background: "var(--terminal-raised, #f8fafc)", padding: "9px 12px", borderRadius: 8, fontSize: 13, display: "flex", gap: "8px 16px", flexWrap: "wrap" }}>
          <strong>{formatDate(shown)}</strong>
          {series.map(s => {
            const p = s.points.filter(p => Date.parse(p.at) <= shown).at(-1);
            return <span key={s.key} style={{ color: s.color }}>{s.label}: {money(p?.value)} {unit}</span>;
          })}
        </div>
      ) : <div style={{ minHeight: 34, color: "var(--terminal-muted, #6b7280)", fontSize: 12 }}>Наведите на график, чтобы увидеть цену на дату.</div>}
    </div>
  );
}

function Metric({ label, value, accent = false }) {
  return (
    <div style={{ flex: "1 1 190px", border: "1px solid var(--terminal-border, #e5e7eb)", padding: "12px 14px", borderRadius: 12 }}>
      <div style={{ fontSize: 13, color: "var(--terminal-muted, #64748b)" }}>{label}</div>
      <div style={{ margin: "5px 0", fontSize: 21, fontWeight: 700, color: accent ? "var(--terminal-green, #0f766e)" : "var(--terminal-text, #111827)" }}>
        {numeric(value) === null ? "—" : money(value) + " BYN"}
      </div>
    </div>
  );
}

// Average across available offer groups at each time, weighted by the
// length of time that average held. Unobserved and unavailable periods
// do not count as zero. On daily resolution this is an approximation.
function periodMetrics(points) {
  const values = points.map(p => numeric(p.minimum_byn)).filter(v => v !== null);
  let duration = 0, weighted = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const average = numeric(points[i].average_byn);
    const delta = Date.parse(points[i + 1].at) - Date.parse(points[i].at);
    if (average !== null && Number.isFinite(delta) && delta > 0) {
      weighted += average * delta;
      duration += delta;
    }
  }
  const first = values[0], last = numeric(points.at(-1)?.minimum_byn);
  const knownAverage = points.map(p => numeric(p.average_byn)).filter(v => v !== null);
  return {
    minimum: values.length ? Math.min(...values) : null,
    average: duration > 0 ? weighted / duration : knownAverage.at(-1) ?? null,
    change: first > 0 && last !== null ? 100 * (last - first) / first : null
  };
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
              onClick={() => setCurrency(c)} style={{ ...button, background: chosenCurrency === c ? "var(--terminal-accent, #111827)" : "var(--terminal-raised, #fff)", color: chosenCurrency === c ? "var(--terminal-accent-text, #fff)" : "var(--terminal-text, #111827)", opacity: available ? 1 : 0.45 }}>{c}</button>;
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
      <p style={{ fontSize: 12, color: "var(--terminal-muted, #64748b)", marginBottom: 0 }}>«В прайсе» означает наличие позиции в прайс-листе, а не физический остаток на складе.</p>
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
        if (!data || !Array.isArray(data.points) || !data.current) throw new Error("Invalid response");
        setResult(data);
      } catch (e) {
        if (cancelled) return;
        console.warn("Price history request failed:", e?.code || "request");
        setErrorText(e?.code === "P0002" ? "Прайс обновился. Закройте окно и выполните поиск заново."
          : e?.code === "42501" ? "Доступ к истории цен временно ограничен."
          : "Не удалось получить историю цен. Попробуйте ещё раз.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    run();
    return () => { cancelled = true; };
  }, [row.id, period, request]);

  const points = result?.points || [];
  const current = result?.current || {};
  const metrics = periodMetrics(points);
  const series = [
    { key: "minimum", color: "var(--terminal-green, #0f8b70)", label: "Минимальная", points: points.map(p => ({ at: p.at, value: p.minimum_byn })) },
    { key: "average", color: "var(--terminal-chart-blue, #86adff)", dashed: true, label: "Средняя", points: points.map(p => ({ at: p.at, value: p.average_byn })) },
    { key: "maximum", color: "var(--terminal-amber, #d97706)", label: "Максимальная", points: points.map(p => ({ at: p.at, value: p.maximum_byn })) }
  ];

  return (
    <dialog className="terminal-history-dialog" ref={ref} aria-labelledby="price-history-title" onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => { if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose(); } }}
      style={{ width: "min(900px, calc(100vw - 24px))", maxWidth: "none", maxHeight: "calc(100dvh - 24px)", padding: 0, border: "1px solid var(--terminal-border, #dbe3ee)", borderRadius: 16, color: "var(--terminal-text, #111827)", background: "var(--terminal-surface, #fff)", boxShadow: "0 18px 70px #0f172a40" }}>
      <style>{'dialog.terminal-history-dialog::backdrop { background: rgba(4,10,19,.72); backdrop-filter: blur(2px); }'}</style>
      <div style={{ padding: 20 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <h2 id="price-history-title" style={{ margin: 0, fontSize: 21 }}>Анализ цены</h2>
            <div style={{ fontWeight: 600, fontSize: 14, marginTop: 7, overflowWrap: "anywhere" }}>P/N: {row.pn}</div>
            <div style={{ fontSize: 13, color: "var(--terminal-muted, #64748b)", marginTop: 4, overflowWrap: "anywhere" }}>{row.name} <span style={{ fontSize: 11 }}>(описание лучшего предложения)</span></div>
          </div>
          <button autoFocus type="button" onClick={onClose} aria-label="Закрыть анализ цены" style={{ ...button, fontSize: 19, padding: "3px 11px" }}>×</button>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "18px 0 14px" }}>
          {PERIODS.map(([id, label]) => <button key={id} type="button" onClick={() => setPeriod(id)} aria-pressed={period === id}
            style={{ ...button, background: period === id ? "var(--terminal-accent, #111827)" : "var(--terminal-raised, #fff)", color: period === id ? "var(--terminal-accent-text, #fff)" : "var(--terminal-text, #111827)" }}>{label}</button>)}
        </div>
        {loading ? <div role="status" style={{ padding: 30, textAlign: "center", color: "var(--terminal-muted, #64748b)" }}>Загружаем анализ цены…</div>
          : errorText ? <div role="alert" style={panel}><div>{errorText}</div><button style={{ ...button, marginTop: 10 }} onClick={() => setRequest(n => n + 1)} type="button">Повторить</button></div>
          : <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))", gap: 10 }}>
              <Metric label="Лучшая цена сейчас" value={current.minimum_byn} accent />
              <Metric label="Максимальная сейчас" value={current.maximum_byn} />
              <Metric label="Минимум за период" value={metrics.minimum} />
              <Metric label="Средняя за период" value={metrics.average} />
            </div>
            <section style={panel}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                <h3 style={{ fontSize: 15, margin: 0 }}>Динамика цены · BYN с НДС</h3>
                {metrics.change !== null && <span style={{ fontSize: 12, color: metrics.change < 0 ? "var(--terminal-green, #0f766e)" : metrics.change > 0 ? "var(--terminal-amber, #b45309)" : "var(--terminal-muted, #64748b)", fontWeight: 600 }}>
                  Изменение минимума: {metrics.change > 0 ? "+" : ""}{metrics.change.toFixed(2).replace(".", ",")}%
                </span>}
              </div>
              {points.length ? <HistoryChart series={series} unit="BYN" /> : <div style={{ padding: 18, color: "var(--terminal-muted, #64748b)" }}>История по P/N пока не накоплена.</div>}
              <p style={{ color: "var(--terminal-muted, #64748b)", fontSize: 12, margin: "10px 0 0" }}>
                {result.resolution === "daily" ? "При большом числе изменений показаны дневные срезы. " : ""}Сравнение по совпадающему P/N. Названия и бренды могут различаться; одинаковые строки одного прайса сгруппированы по минимальной цене. Средняя за период взвешена по времени наблюдения. Отсутствие цены не считается нулём.
              </p>
              <details style={{ marginTop: 10, fontSize: 13 }}>
                <summary style={{ cursor: "pointer", fontWeight: 600 }}>Цены по датам</summary>
                <div style={{ maxHeight: 260, overflow: "auto", marginTop: 8 }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                    <thead><tr><th style={th}>Дата</th><th style={th}>Минимальная, BYN</th><th style={th}>Средняя, BYN</th><th style={th}>Максимальная, BYN</th></tr></thead>
                    <tbody>{[...points].reverse().map(p => <tr key={p.at}><td style={td}>{formatDate(p.at)}</td><td style={td}>{money(p.minimum_byn)}</td><td style={td}>{money(p.average_byn)}</td><td style={td}>{money(p.maximum_byn)}</td></tr>)}</tbody>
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
