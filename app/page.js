"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../lib/supabaseClient";
import { useAuthState } from "../components/AuthProvider";
import PriceHistoryDialog from "../components/PriceHistoryDialog";
import { getPrimaryAnalysisIndices, loadPageAnalysis } from "../lib/searchAnalysis.mjs";

const PAGE_SIZE = 50;

export default function Page() {
  const router = useRouter();
  const { isAdmin, user } = useAuthState();

  const [query, setQuery] = useState("");
  const [brand, setBrand] = useState("ALL");

  const [brands, setBrands] = useState([]);
  const [searchBrands, setSearchBrands] = useState([]);
  const [rows, setRows] = useState([]);

  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingBrands, setLoadingBrands] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [message, setMessage] = useState("");
  const [addingKey, setAddingKey] = useState("");
  const [historyRow, setHistoryRow] = useState(null);
  const [analysisNotice, setAnalysisNotice] = useState("");

  useEffect(() => { setHistoryRow(null); }, [user?.id, isAdmin]);

  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const lastLoggedSearchRef = useRef("");
  const searchControllerRef = useRef(null);

  useEffect(() => () => searchControllerRef.current?.abort(), []);

  function cancelSearch() {
    searchControllerRef.current?.abort();
    searchControllerRef.current = null;
  }

  useEffect(() => {
    let cancelled = false;

    async function loadBrands() {
      setErrorText("");

      const { data, error } = await supabase.from("brands_view").select("brand");

      if (cancelled) return;

      if (error) {
        console.error("brands_view load error:", error);
        setErrorText("");
        return;
      }

      const uniq = Array.from(
        new Set((data || []).map((x) => x.brand).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b, "ru"));

      setBrands(uniq);
    }

    loadBrands();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    function handleScroll() {
      setShowScrollTop(window.scrollY > 700);
    }

    window.addEventListener("scroll", handleScroll);
    handleScroll();

    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const canSearch = useMemo(
    () => query.trim().length >= 2 || brand !== "ALL",
    [query, brand]
  );

  const visibleBrands = useMemo(() => {
    return canSearch ? searchBrands : brands;
  }, [canSearch, searchBrands, brands]);

  const primaryAnalysisIndices = useMemo(() => getPrimaryAnalysisIndices(rows), [rows]);

  function escapeForOr(value) {
    return value
      .replace(/\\/g, "\\\\")
      .replace(/,/g, "\\,")
      .replace(/"/g, '\\"');
  }

  function normalizeTextForSearch(value) {
    return (value || "")
      .toLowerCase()
      .replace(/ё/g, "е")
      .replace(/[^a-zа-я0-9]+/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function tokenizeSearch(value) {
    const normalized = normalizeTextForSearch(value);

    if (!normalized) return [];

    const rawTokens = normalized
      .split(" ")
      .map((part) => part.trim())
      .filter(Boolean);

    const seen = new Set();
    const tokens = [];

    for (const token of rawTokens) {
      const isUseful = token.length >= 2 || /\d/.test(token);

      if (!isUseful) continue;
      if (seen.has(token)) continue;

      seen.add(token);
      tokens.push(token);
    }

    return tokens;
  }

  function resetSearchState() {
    cancelSearch();
    setAnalysisNotice("");
    setHistoryRow(null);
    setLoading(false);
    setLoadingMore(false);
    setLoadingBrands(false);
    setErrorText("");
    setMessage("");
    setRows([]);
    setSearchBrands([]);
    setPage(0);
    setHasMore(false);
  }

  function formatUpdateDate(value) {
    if (!value) return "—";

    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "—";

    const day = String(d.getDate()).padStart(2, "0");
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const year = d.getFullYear();

    return `${day}.${month}.${year}`;
  }

  async function logSearchAction({ queryText, brandValue, resultsCount }) {
    const normalizedQuery = (queryText || "").trim().toLowerCase();
    const normalizedBrand =
      brandValue === "ALL" ? "" : (brandValue || "").trim().toLowerCase();
    const signature = `${normalizedQuery}__${normalizedBrand}__${resultsCount}`;

    if (!normalizedQuery && !normalizedBrand) return;
    if (lastLoggedSearchRef.current === signature) return;

    lastLoggedSearchRef.current = signature;

    try {
      await supabase.from("search_logs").insert({
        user_id: user?.id || null,
        email: user?.email || null,
        query: (queryText || "").trim() || `[brand:${brandValue}]`,
        normalized_query: normalizedQuery || `[brand:${normalizedBrand}]`,
        results_count: Number(resultsCount) || 0
      });
    } catch (e) {
      console.error("Failed to write search log", e);
    }
  }

  function applyTextSearch(req) {
    const tokens = tokenizeSearch(query);

    if (tokens.length === 0) return req;

    if (tokens.length === 1) {
      const safeToken = escapeForOr(tokens[0]);
      return req.or(`pn.ilike.*${safeToken}*,name.ilike.*${safeToken}*`);
    }

    const andParts = tokens.map((token) => {
      const safeToken = escapeForOr(token);
      return `or(pn.ilike.*${safeToken}*,name.ilike.*${safeToken}*)`;
    });

    return req.or(`and(${andParts.join(",")})`);
  }

  function buildRowsQuery(brandValue) {
    let req = supabase
      .from("offers_view")
      .select(
        isAdmin
          ? "id,brand,pn,name,qty,price_byn,pricelist_name,last_upload_at"
          : "id,brand,pn,name,qty,price_byn,last_upload_at"
      );

    req = applyTextSearch(req);

    if (brandValue !== "ALL") {
      req = req.eq("brand", brandValue);
    }

    req = req.order("price_byn", { ascending: true, nullsFirst: false })
      .order("id", { ascending: true });

    return req;
  }

  function buildBrandsQuery() {
    let req = supabase.from("offers_view").select("brand");
    req = applyTextSearch(req);
    return req;
  }

  async function loadSearchBrands(signal) {
    setLoadingBrands(true);

    try {
      const { data, error } = await buildBrandsQuery().abortSignal(signal);

      if (signal.aborted) return;
      if (error) throw error;

      const uniq = Array.from(
        new Set((data || []).map((x) => x.brand).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b, "ru"));

      setSearchBrands(uniq);
    } catch (e) {
      if (signal.aborted) return;
      console.error("Brands load failed:", e);
      setSearchBrands([]);
    } finally {
      if (!signal.aborted) setLoadingBrands(false);
    }
  }

  async function runSearch(reset, signal, brandValue) {
    if (!signal || signal.aborted) return null;
    const nextPage = reset ? 0 : page + 1;
    const from = nextPage * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    if (reset) {
      setLoading(true);
    } else {
      setLoadingMore(true);
    }

    setErrorText("");

    try {
      const req = buildRowsQuery(brandValue).range(from, to).abortSignal(signal);
      const { data, error } = await req;

      if (signal.aborted) return null;
      if (error) throw error;

      const incoming = data || [];

      // Render prices and unlock pagination without waiting for analytics.
      setRows(prev => signal.aborted ? prev : reset ? incoming : [...prev, ...incoming]);
      setPage(nextPage);
      setHasMore(incoming.length === PAGE_SIZE);

      void loadPageAnalysis({
        rows: incoming,
        signal,
        lookup: (ids, requestSignal) => supabase.rpc(
          "price_analysis_primary_offers", { p_offer_ids: ids }
        ).abortSignal(requestSignal),
        updateRows: setRows,
        onError: e => {
          console.warn("Price analysis lookup failed:", e?.code || "request");
          setAnalysisNotice("Анализ цен временно недоступен. Поиск товаров работает.");
        }
      });

      return incoming.length;
    } catch (err) {
      if (signal.aborted) return null;
      console.error("runSearch error:", err);

      setErrorText("Ничего не найдено. Попробуйте ввести без символов - / \\");
      setMessage("");

      if (reset) {
        setRows([]);
        setHasMore(false);
        setPage(0);
      }

      return 0;
    } finally {
      if (!signal.aborted) {
        if (reset) setLoading(false);
        else setLoadingMore(false);
      }
    }
  }

  async function handleSearchClick(brandValue = brand, force = false) {
    if (query.trim().length < 2 && brandValue === "ALL") {
      if (force) resetSearchState();
      return;
    }
    if (!force && (loading || loadingMore)) return;

    cancelSearch();
    const controller = new AbortController();
    searchControllerRef.current = controller;
    const { signal } = controller;

    setAnalysisNotice("");
    setHistoryRow(null);
    setErrorText("");
    setMessage("");
    setRows([]);
    setSearchBrands([]);
    setPage(0);
    setHasMore(false);
    setLoadingMore(false);

    const [foundCount] = await Promise.all([
      runSearch(true, signal, brandValue),
      loadSearchBrands(signal)
    ]);

    if (signal.aborted || foundCount === null) return;
    logSearchAction({
      queryText: query,
      brandValue,
      resultsCount: foundCount
    }).catch((e) => console.error("logSearchAction error:", e));
  }

  function handleBrandChange(value) {
    setBrand(value);
    if (rows.length || loading || loadingMore) {
      // Changing the filter starts a new search, even if the old page is pending.
      void handleSearchClick(value, true);
    }
  }

  function scrollToTop() {
    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  }

  function getDisplayPrice(r) {
    // The column is BYN with VAT. Never fall back to wholesale RUB/USD.
    const value = Number(r.price_byn);
    if (!Number.isFinite(value) || value <= 0) return "По запросу";
    return value.toLocaleString("ru-RU", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  async function handleAddToOrder(r) {
    if (!user) {
      router.push("/login");
      return;
    }

    const rowKey = String(r.id || `${r.brand}-${r.pn}`);
    setAddingKey(rowKey);
    setErrorText("");
    setMessage("");

    try {
      const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("company_name, contact_name, phone, telegram")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      const { data: existingOrders, error: ordersError } = await supabase
        .from("orders")
        .select("id")
        .eq("user_id", user.id)
        .eq("status", "new")
        .order("created_at", { ascending: false })
        .limit(1);

      if (ordersError) throw ordersError;

      let orderId = existingOrders?.[0]?.id || null;

      if (!orderId) {
        const { data: newOrder, error: createOrderError } = await supabase
          .from("orders")
          .insert({
            user_id: user.id,
            customer_name:
              profileData?.company_name ||
              profileData?.contact_name ||
              user.email ||
              "Клиент",
            customer_contact:
              profileData?.phone ||
              profileData?.telegram ||
              user.email ||
              null,
            customer_comment: null,
            status: "new",
            invoice_requested: false
          })
          .select("id")
          .single();

        if (createOrderError) throw createOrderError;
        orderId = newOrder.id;
      }

      const { data: existingItem, error: itemReadError } = await supabase
        .from("order_items")
        .select("id, order_qty")
        .eq("order_id", orderId)
        .eq("brand", r.brand || "")
        .eq("pn", r.pn || "")
        .maybeSingle();

      if (itemReadError) throw itemReadError;

      if (existingItem?.id) {
        const { error: updateItemError } = await supabase
          .from("order_items")
          .update({
            order_qty: Number(existingItem.order_qty || 0) + 1
          })
          .eq("id", existingItem.id);

        if (updateItemError) throw updateItemError;
      } else {
        const { error: insertItemError } = await supabase
          .from("order_items")
          .insert({
            order_id: orderId,
            brand: r.brand || null,
            pn: r.pn || null,
            name: r.name || null,
            order_qty: 1,
            stock_qty: r.qty || null,
            display_price: getDisplayPrice(r),
            price_byn: Number(r.price_byn) || 0,
            requested_price_byn: null
          });

        if (insertItemError) throw insertItemError;
      }

      setMessage("Товар добавлен в заявку.");
    } catch (err) {
      console.error("Add to order error:", err);
      setErrorText(err?.message || "Не удалось добавить товар в заявку.");
    } finally {
      setAddingKey("");
    }
  }

  return (
    <div
      style={{
        width: "98vw",
        boxSizing: "border-box",
        maxWidth: 2240,
        margin: "0 auto",
        padding: "20px 16px 120px"
      }}
    >
      {message && <div style={successBoxStyle}>{message}</div>}
      {analysisNotice && <div role="status" style={{ color: "#64748b", fontSize: 13, marginBottom: 8 }}>{analysisNotice}</div>}
      {errorText && rows.length > 0 && <div style={errorBoxStyle}>{errorText}</div>}

      <div style={searchHeroStyle}>
        <h2 style={searchHeroTitleStyle}>Поиск по прайсам поставщиков</h2>

        <div style={searchHeroTextStyle}>
          Введи минимум 2 символа. Поиск идёт по <b>P/N</b> и по <b>наименованию</b>.
          Можно искать по бренду через фильтр справа.
        </div>

        <div style={searchMetaRowStyle}>
          <span style={searchHintChipStyle}>Поиск по артикулу</span>
          <span style={searchHintChipStyle}>Поиск по наименованию</span>
          <span style={searchHintChipStyle}>Фильтр по бренду</span>
        </div>

        <div style={searchControlsRowStyle}>
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              resetSearchState();
              setBrand("ALL");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleSearchClick();
              }
            }}
            placeholder="Поиск: парт-номер или текст..."
            style={searchInputStyle}
          />

          <select
            value={brand}
            onChange={(e) => {
              handleBrandChange(e.target.value);
            }}
            style={searchSelectStyle}
          >
            <option value="ALL">Все бренды</option>
            {visibleBrands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <button
            onClick={() => handleSearchClick()}
            disabled={!canSearch || loading}
            style={{
              ...searchButtonStyle,
              opacity: !canSearch || loading ? 0.65 : 1,
              cursor: !canSearch || loading ? "default" : "pointer"
            }}
          >
            {loading ? "Ищу..." : "Поиск"}
          </button>
        </div>

        <div style={searchMetaRowStyle}>
          <span style={searchMetaBadgeStyle}>
            {rows.length > 0 ? `Загружено: ${rows.length}` : "Результатов пока нет"}
          </span>

          {brand !== "ALL" && (
            <span style={searchMetaBadgeStyle}>Бренд: {brand}</span>
          )}

          {loadingBrands && (
            <span style={searchMetaBadgeStyle}>Обновляю бренды...</span>
          )}
        </div>
      </div>

      <div style={{ marginTop: 16 }}>
        <div style={searchTableWrapStyle}>
          <table style={searchTableStyle}>
            <colgroup>
              <col style={{ width: "130px" }} />
              <col style={{ width: "200px" }} />
              <col style={{ width: "auto" }} />
              <col style={{ width: "90px" }} />
              <col style={{ width: "140px" }} />
              <col style={{ width: "120px" }} />
              {user ? <col style={{ width: "130px" }} /> : null}
              {isAdmin ? <col style={{ width: "180px" }} /> : null}
            </colgroup>

            <thead>
              <tr>
                {[
                  "Бренд",
                  "P/N",
                  "Наименование",
                  "Кол-во",
                  "BYN с НДС",
                  "Дата прайса",
                  ...(user ? ["Заказ"] : []),
                  ...(isAdmin ? ["Прайс"] : [])
                ].map((h) => (
                  <th
                    key={h}
                    style={{
                      ...searchThStyle,
                      whiteSpace: h === "Наименование" ? "normal" : "nowrap"
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {rows.map((r, idx) => {
                const rowKey = String(r.id || `${r.brand}-${r.pn}-${idx}`);

                return (
                  <tr
                    key={`${r.brand}-${r.pn}-${r.price_byn}-${idx}`}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = "#F8FAFF";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = "";
                    }}
                    style={{ transition: "background 0.15s ease" }}
                  >
                    <td style={brandCellStyle}>{r.brand || "—"}</td>
                    <td style={pnCellStyle}>{r.pn || "—"}</td>
                    <td style={nameCellStyle}>{r.name || "—"}</td>
                    <td style={qtyCellStyle}>{r.qty ?? "—"}</td>
                    <td style={priceCellStyle}>
                      <div>{getDisplayPrice(r)}</div>
                      {primaryAnalysisIndices.has(idx) && <button
                        type="button"
                        onClick={() => setHistoryRow(r)}
                        disabled={!r.id}
                        aria-label={`Анализ цены ${r.pn || ""}`}
                        title="Анализ цены по P/N за 6 месяцев"
                        style={{
                          display: "inline-flex", alignItems: "center", gap: 5,
                          marginTop: 6, padding: "4px 8px", fontSize: 11,
                          fontWeight: 600, color: "#1d4ed8", background: "#eff6ff",
                          border: "1px solid #bfdbfe", borderRadius: 7,
                          cursor: r.id ? "pointer" : "default"
                        }}
                      >
                        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                          <path d="M2 2v12h12M4 10l3-3 3 2 4-5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        Анализ цены
                      </button>}
                    </td>
                    <td style={dateCellStyle}>{formatUpdateDate(r.last_upload_at)}</td>

                    {user ? (
                      <td style={searchTdStyle}>
                        <button
                          onClick={() => handleAddToOrder(r)}
                          disabled={addingKey === rowKey}
                          style={{
                            ...orderButtonStyle,
                            opacity: addingKey === rowKey ? 0.7 : 1,
                            cursor: addingKey === rowKey ? "default" : "pointer"
                          }}
                        >
                          {addingKey === rowKey ? "Добавляю..." : "В заказ"}
                        </button>
                      </td>
                    ) : null}

                    {isAdmin ? (
                      <td style={searchTdStyle}>{r.pricelist_name || "—"}</td>
                    ) : null}
                  </tr>
                );
              })}

              {rows.length === 0 && (
                <tr>
                  <td
                    colSpan={6 + (user ? 1 : 0) + (isAdmin ? 1 : 0)}
                    style={{
                      ...searchTdStyle,
                      padding: "16px 12px",
                      color: "#666"
                    }}
                  >
                    {canSearch
                      ? loading
                        ? "Идёт поиск..."
                        : errorText
                        ? errorText
                        : "Ничего не найдено. Попробуйте ввести без символов - / \\"
                      : "Начни вводить запрос (минимум 2 символа) или выбери бренд."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {rows.length > 0 && hasMore && (
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            marginTop: 20
          }}
        >
          <button
            onClick={() => runSearch(false, searchControllerRef.current?.signal, brand)}
            disabled={loadingMore}
            style={{
              padding: "12px 18px",
              borderRadius: 12,
              border: "1px solid #111827",
              background: loadingMore ? "#ddd" : "#111827",
              color: loadingMore ? "#333" : "#fff",
              cursor: loadingMore ? "default" : "pointer",
              fontSize: 14,
              fontWeight: 600,
              boxShadow: "0 6px 16px rgba(17, 24, 39, 0.14)"
            }}
          >
            {loadingMore ? "Загружаю..." : "Загрузить еще"}
          </button>
        </div>
      )}

      {historyRow && (
        <PriceHistoryDialog key={`${user?.id || "guest"}-${historyRow.id}`} row={historyRow} isAdmin={isAdmin} onClose={() => setHistoryRow(null)} />
      )}

      {showScrollTop && (
        <button
          onClick={scrollToTop}
          style={{
            position: "fixed",
            right: 24,
            bottom: 24,
            zIndex: 1000,
            padding: "12px 16px",
            borderRadius: 999,
            border: "1px solid #111827",
            background: "#111827",
            color: "#fff",
            cursor: "pointer",
            fontSize: 14,
            fontWeight: 600,
            boxShadow: "0 8px 24px rgba(0,0,0,0.18)"
          }}
        >
          В начало списка
        </button>
      )}
    </div>
  );
}

const searchHeroStyle = {
  marginTop: 8,
  marginBottom: 20,
  padding: "18px 18px 16px",
  border: "1px solid #E5E7EB",
  borderRadius: 18,
  background:
    "linear-gradient(180deg, rgba(255,255,255,1) 0%, rgba(248,250,252,1) 100%)",
  boxShadow: "0 10px 30px rgba(15, 23, 42, 0.05)"
};

const searchHeroTitleStyle = {
  margin: 0,
  fontSize: 18,
  fontWeight: 700,
  color: "#111827"
};

const searchHeroTextStyle = {
  marginTop: 8,
  color: "#6B7280",
  fontSize: 14,
  lineHeight: 1.5
};

const searchControlsRowStyle = {
  display: "flex",
  gap: 12,
  alignItems: "center",
  marginTop: 18,
  flexWrap: "wrap",
  justifyContent: "flex-start"
};

const searchInputStyle = {
  width: 420,
  maxWidth: "100%",
  padding: "12px 14px",
  border: "1px solid #D1D5DB",
  borderRadius: 12,
  fontSize: 14,
  background: "#fff",
  color: "#111827",
  outline: "none",
  boxShadow: "inset 0 1px 2px rgba(15,23,42,0.03)"
};

const searchSelectStyle = {
  minWidth: 220,
  padding: "12px 14px",
  border: "1px solid #D1D5DB",
  borderRadius: 12,
  fontSize: 14,
  background: "#fff",
  color: "#111827"
};

const searchButtonStyle = {
  padding: "12px 18px",
  borderRadius: 12,
  border: "1px solid #111827",
  background: "#111827",
  color: "#fff",
  cursor: "pointer",
  fontSize: 14,
  fontWeight: 600,
  boxShadow: "0 6px 16px rgba(17, 24, 39, 0.14)"
};

const searchMetaRowStyle = {
  display: "flex",
  gap: 10,
  alignItems: "center",
  flexWrap: "wrap",
  marginTop: 14
};

const searchMetaBadgeStyle = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "8px 12px",
  borderRadius: 999,
  background: "#F3F4F6",
  color: "#374151",
  fontSize: 13,
  fontWeight: 500
};

const searchHintChipStyle = {
  display: "inline-flex",
  alignItems: "center",
  padding: "6px 10px",
  borderRadius: 999,
  background: "#EEF2FF",
  color: "#3559A8",
  fontSize: 12,
  fontWeight: 600
};

const searchTableWrapStyle = {
  overflowX: "auto",
  maxWidth: "100%",
  border: "1px solid #E5E7EB",
  borderRadius: 16,
  background: "#fff",
  boxShadow: "0 6px 20px rgba(15, 23, 42, 0.04)"
};

const searchTableStyle = {
  width: "100%",
  minWidth: 1200,
  borderCollapse: "separate",
  borderSpacing: 0,
  fontSize: 13,
  tableLayout: "fixed"
};

const searchThStyle = {
  padding: "14px 12px",
  textAlign: "left",
  background: "#F5F7FA",
  borderBottom: "1px solid #E2E8F0",
  color: "#555",
  fontSize: 12,
  fontWeight: 600,
  textTransform: "uppercase",
  letterSpacing: "0.4px",
  verticalAlign: "top"
};

const searchTdStyle = {
  padding: "12px 12px",
  borderBottom: "1px solid #EEF2F7",
  verticalAlign: "top",
  color: "#374151",
  lineHeight: 1.5,
  fontSize: 14,
  fontFamily: "inherit",
  overflowWrap: "anywhere",
  wordBreak: "break-word",
  whiteSpace: "normal"
};

const brandCellStyle = {
  ...searchTdStyle,
  color: "#4B5563",
  fontWeight: 500,
  whiteSpace: "normal",
  overflowWrap: "anywhere",
  wordBreak: "break-word"
};

const pnCellStyle = {
  ...searchTdStyle,
  color: "#4B5563",
  fontWeight: 500,
  whiteSpace: "normal",
  overflowWrap: "anywhere",
  wordBreak: "break-word"
};

const nameCellStyle = {
  ...searchTdStyle,
  color: "#1F2937",
  fontWeight: 500,
  whiteSpace: "normal",
  overflowWrap: "anywhere",
  wordBreak: "break-word"
};

const qtyCellStyle = {
  ...searchTdStyle,
  whiteSpace: "nowrap",
  textAlign: "center",
  color: "#374151"
};

const priceCellStyle = {
  ...searchTdStyle,
  fontWeight: 600,
  color: "#111827",
  whiteSpace: "nowrap"
};

const dateCellStyle = {
  ...searchTdStyle,
  color: "#6B7280",
  whiteSpace: "nowrap"
};

const orderButtonStyle = {
  padding: "8px 12px",
  borderRadius: 10,
  border: "1px solid #111827",
  background: "#111827",
  color: "#fff",
  fontSize: 13,
  fontWeight: 600,
  whiteSpace: "nowrap"
};

const successBoxStyle = {
  marginBottom: 16,
  padding: 12,
  borderRadius: 10,
  border: "1px solid #cce5cc",
  background: "#f3fff3",
  color: "#2e6b2e"
};

const errorBoxStyle = {
  marginBottom: 16,
  padding: 12,
  borderRadius: 10,
  border: "1px solid #f1b5b5",
  background: "#fff5f5",
  color: "#9b1c1c"
};
