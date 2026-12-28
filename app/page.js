"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import TerminalLogo from "../components/TerminalLogo";
import ThemePreview from "../components/ThemePreview";
import { supabase } from "../lib/supabaseClient";
import { useAuthState } from "../components/AuthProvider";
import PriceHistoryDialog from "../components/PriceHistoryDialog";
import { getPrimaryAnalysisIndices, loadPageAnalysis } from "../lib/searchAnalysis.mjs";
import { applyQuickFilters, EMPTY_FILTERS, priceForClipboard, toggleQuickFilter } from "../lib/searchFilters.mjs";

import { applySearchTier, loadRankedPage, START_CURSOR } from "../lib/smartSearch.mjs";
import { createNormalizedSearchPlan, applyNormalizedTextSearch, normalizedRpcArgs } from "../lib/normalizedSearch.mjs";

import { groupedRpcArgs, unwrapGroupedOffers, mergeGroupDetails } from "../lib/groupedSearch.mjs";

import { quantityPresentation, quantityTitle } from "../lib/quantityDisplay.mjs";
import { brandKey, canonicalBrand, mergeBrandLabels, brandLabelMap, brandFilterPattern } from "../lib/brandCanonical.mjs";
import { brandSearchArgs, brandedGroupedArgs } from "../lib/brandSearch.mjs";
import { loadInferredBrands } from "../lib/inferredBrands.mjs";

const PAGE_SIZE = 50;

function Icon({ name }) {
  const paths = {
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4 4"/></>,
    filter: <><path d="M3 5h18M6 12h12m-9 7h6"/></>,
    chart: <><path d="M3 3v18h18M7 15l4-4 4 2 5-7"/></>,
    basket: <><path d="M2 4h3l3 13h11l3-9H6"/><circle cx="10" cy="21" r="1"/><circle cx="18" cy="21" r="1"/></>,
    message: <><path d="M21 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3l4 3v-3h7a2 2 0 0 0 2-2Z"/><path d="M7 8h10M7 12h7"/></>,
    box: <><path d="m12 2 9 5-9 5-9-5 9-5ZM3 7v10l9 5 9-5V7m-9 5v10"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    settings: <><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="18" r="2"/></>,
    user: <><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function BrandLabel({ value }) {
  const brand = String(value || "—").trim() || "—";
  const [first, ...rest] = brand.split(/\s+/);
  return rest.length ? <>{first}<br />{rest.join(" ")}</> : first;
}

export default function Page() {
  const router = useRouter();
  const { isAdmin, user, authReady } = useAuthState();

  const [query, setQuery] = useState("");
  const [brand, setBrand] = useState("ALL");
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [groupMode, setGroupMode] = useState(false);
  const [groupDetails, setGroupDetails] = useState({});
  const [copyNotice, setCopyNotice] = useState("");
  const [tableFits, setTableFits] = useState(true);
  const [headerHeight, setHeaderHeight] = useState(66);
  const [dockHeight, setDockHeight] = useState(65);

  const [brands, setBrands] = useState([]);
  const [searchBrands, setSearchBrands] = useState([]);
  const [rows, setRows] = useState([]);
  const [inferredBrands,setInferredBrands] = useState({});

  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingBrands, setLoadingBrands] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [message, setMessage] = useState("");
  const [addingKey, setAddingKey] = useState("");
  const [historyRow, setHistoryRow] = useState(null);
  const [analysisNotice, setAnalysisNotice] = useState("");

  useEffect(() => { setHistoryRow(null); }, [user?.id, isAdmin]);

  const [hasMore, setHasMore] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const lastLoggedSearchRef = useRef("");
  const searchControllerRef = useRef(null);
  const searchPlanRef = useRef(null);
  const searchGroupedRef = useRef(false);
  const groupDetailsRef = useRef({});
  const searchCursorRef = useRef(START_CURSOR);
  const rpcOffsetRef = useRef(0);
  const rpcFallbackRef = useRef(false);
  const copyTimerRef = useRef(null);
  const topRef = useRef(null);
  const searchDockRef = useRef(null);
  const tableWrapRef = useRef(null);
  const tableRef = useRef(null);

  useEffect(() => {
    const wrap = tableWrapRef.current;
    const table = tableRef.current;
    const top = topRef.current;
    const dock = searchDockRef.current;
    if (!wrap || !table || !top || !dock) return;
    function measure() {
      setHeaderHeight(Math.ceil(top.getBoundingClientRect().height));
      setDockHeight(Math.ceil(dock.getBoundingClientRect().height));
      setTableFits(table.getBoundingClientRect().width <= wrap.clientWidth + 1);
    }
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    [wrap, table, top, dock].forEach(node => observer?.observe(node));
    window.addEventListener("resize", measure);
    measure();
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  useEffect(() => () => clearTimeout(copyTimerRef.current), []);

  async function copyValue(value, label) {
    if (!value) return;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        copied = true;
      }
    } catch { /* Older browsers or denied permission: use selection fallback. */ }
    if (!copied) {
      const field = document.createElement("textarea");
      const focused = document.activeElement;
      field.value = value;
      field.setAttribute("readonly", "");
      field.style.cssText = "position:fixed;left:0;top:0;opacity:0;pointer-events:none;";
      document.body.appendChild(field);
      try {
        field.select();
        copied = document.execCommand("copy");
      } catch { /* Keep the original text selectable if copy fails. */ }
      finally {
        field.remove();
        focused?.focus?.({preventScroll:true});
      }
    }
    clearTimeout(copyTimerRef.current);
    setCopyNotice(copied ? `${label} скопирован${label === "Цена" ? "а" : ""}: ${value}` : "Не удалось скопировать. Можно скопировать значение вручную.");
    copyTimerRef.current = setTimeout(() => setCopyNotice(""), 2200);
  }

  useEffect(() => () => searchControllerRef.current?.abort(), []);

  function cancelSearch() {
    searchControllerRef.current?.abort();
    searchControllerRef.current = null;
    searchPlanRef.current = null;
    searchGroupedRef.current = false;
    groupDetailsRef.current = {};
    setGroupDetails({});
    setInferredBrands({});
    searchCursorRef.current = START_CURSOR;
    rpcOffsetRef.current = 0;
    rpcFallbackRef.current = false;
  }

  useEffect(() => {
    let cancelled = false;

    async function loadBrands() {
      setErrorText("");

      // PostgREST caps individual requests. Read the distinct brand view in
      // stable pages so all audited labels can be selected, not just the first 1000.
      const collected=[];
      const pageSize=500;
      for(let offset=0;offset<10000;offset+=pageSize) {
        const {data,error}=await supabase.from("brands_view").select("brand")
          .order("brand",{ascending:true}).range(offset,offset+pageSize-1);
        if(cancelled)return;
        if(error) {console.error("brands_view load error:",error);break;}
        const page=data||[];
        collected.push(...page.map(x=>x.brand));
        setBrands(mergeBrandLabels(collected));
        if(page.length<pageSize)break;
      }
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

  const brandNames = useMemo(() => brandLabelMap([...brands,...searchBrands]), [brands,searchBrands]);
  const visibleBrands = useMemo(() => {
    const list = query.trim().length >= 2 ? searchBrands : brands;
    const display = list.map(x=>brandNames.get(brandKey(x)) || canonicalBrand(x));
    if(brand !== "ALL" && !display.some(x=>brandKey(x)===brand)) display.push(brandNames.get(brand) || canonicalBrand(brand));
    return mergeBrandLabels(display);
  }, [query, searchBrands, brands, brand, brandNames]);

  const primaryAnalysisIndices = useMemo(() => getPrimaryAnalysisIndices(rows), [rows]);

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

  function buildRowsQuery(brandValue, quickFilters, plan, tier) {
    let req = supabase
      .from("offers_view")
      .select(
        isAdmin
          ? "id,brand,pn,name,qty,price_byn,pricelist_name,last_upload_at"
          : "id,brand,pn,name,qty,price_byn,last_upload_at"
      );

    if (!quickFilters.exactPn || query.trim().length < 2) req = applyNormalizedTextSearch(req, plan);
    req = applyQuickFilters(req, quickFilters, query);

    if (brandValue !== "ALL") {
      req = req.filter("brand", "imatch", brandFilterPattern(brandValue));
    }

    return applySearchTier(req, plan, tier);
  }

  function mergeSearchBrands(previous, values) {
    return mergeBrandLabels([...previous,...values]);
  }

  function buildBrandsQuery(quickFilters, plan) {
    let req = supabase.from("offers_view").select("brand");
    if (!quickFilters.exactPn || query.trim().length < 2) req = applyNormalizedTextSearch(req, plan);
    return applyQuickFilters(req, quickFilters, query);
  }

  async function loadSearchBrands(signal, quickFilters, plan) {
    if (signal.aborted) return;
    setLoadingBrands(true);

    try {
      const { data, error } = await buildBrandsQuery(quickFilters, plan).abortSignal(signal);

      if (signal.aborted) return;
      if (error) throw error;

      const incomingBrands = (data || []).map(x => x.brand);
      setSearchBrands(prev => signal.aborted ? prev : mergeSearchBrands(prev, incomingBrands));
    } catch (e) {
      if (signal.aborted) return;
      console.error("Brands load failed:", e);
      // Keep choices already discovered in the visible offers.
    } finally {
      if (!signal.aborted) setLoadingBrands(false);
    }
  }

  function annotateInferredBrands(incoming,signal) {
    // Separate lookup after first paint; not involved in search, ordering, cart or filters.
    void loadInferredBrands({rows:incoming,signal,
      lookup:(ids,requestSignal)=>supabase.rpc("infer_placeholder_brand_v1",{p_offer_ids:ids}).abortSignal(requestSignal),
      update:setInferredBrands,
      onFound:(labels,requestSignal)=>setSearchBrands(prev=>requestSignal.aborted?prev:mergeSearchBrands(prev,labels)),
      onError:e=>console.warn("Brand inference unavailable:",e?.code||"request")
    });
  }

  async function runSearch(reset, signal, brandValue, quickFilters = filters) {
    if (!signal || signal.aborted) return null;
    const plan = searchPlanRef.current;
    if (!plan) return null;

    if (reset) {
      setLoading(true);
    } else {
      setLoadingMore(true);
    }

    setErrorText("");

    try {
      let result;
      if (searchGroupedRef.current) {
        const offset = reset ? 0 : rpcOffsetRef.current;
        const selectedBrand=brandValue !== "ALL";
        const args = selectedBrand ? brandedGroupedArgs(plan, brandValue, quickFilters, offset, PAGE_SIZE + 1) : groupedRpcArgs(plan, brandValue, quickFilters, offset, PAGE_SIZE + 1);
        const { data, error } = await supabase.rpc(selectedBrand ? (brandValue==="brand" ? "search_offers_grouped_brand_v1" : "search_offers_grouped_inferred_brand_v1") : quickFilters.stockWide ? "search_offers_grouped_stock_v1" : "search_offers_grouped_v1", args).abortSignal(signal);
        if (signal.aborted) return null;
        if (error) throw error;
        const incoming = unwrapGroupedOffers(data || []);
        result = {rows:incoming.slice(0,PAGE_SIZE),hasMore:incoming.length > PAGE_SIZE};
        rpcOffsetRef.current = offset + result.rows.length;
      }
      if (!result && !rpcFallbackRef.current) {
        const offset = reset ? 0 : rpcOffsetRef.current;
        const selectedBrand=brandValue !== "ALL";
        const args = selectedBrand ? brandSearchArgs(plan, brandValue, quickFilters, offset, PAGE_SIZE + 1) : normalizedRpcArgs(plan, brandValue, quickFilters, offset, PAGE_SIZE + 1);
        const fields = isAdmin
          ? "id,brand,pn,name,qty,price_byn,pricelist_name,last_upload_at"
          : "id,brand,pn,name,qty,price_byn,last_upload_at";
        const { data, error } = await supabase.rpc(selectedBrand ? (brandValue==="brand" ? "search_offers_brand_v1" : "search_offers_inferred_brand_v1") : quickFilters.stockWide ? "search_offers_stock_v1" : plan.semanticPatterns?.length ? "search_offers_normalized_v2" : "search_offers_ranked_v1", args).select(fields).abortSignal(signal);
        if (signal.aborted) return null;
        if (!error) {
          const incoming = data || [];
          result = {rows:incoming.slice(0,PAGE_SIZE),hasMore:incoming.length > PAGE_SIZE};
          rpcOffsetRef.current = offset + result.rows.length;
        } else if (offset === 0 && error.code === "PGRST202" && !selectedBrand) {
          // Staged deploy: if PostgREST has not yet loaded the new function,
          // keep the existing preview search usable without mixing cursors.
          rpcFallbackRef.current = true;
        } else {
          throw error;
        }
      }
      if (!result) {
        result = await loadRankedPage({
          plan, cursor: reset ? START_CURSOR : searchCursorRef.current, pageSize: PAGE_SIZE, signal,
          fetchTier: async (tier, offset, limit) => {
            const { data, error } = await buildRowsQuery(brandValue, quickFilters, plan, tier)
              .range(offset, offset + limit - 1).abortSignal(signal);
            if (error) throw error;
            return data || [];
          }
        });
        if (result && !signal.aborted) searchCursorRef.current = result.cursor;
      }
      if (!result || signal.aborted) return null;
      const incoming = result.rows;

      // Render prices and unlock pagination without waiting for analytics.
      setRows(prev => signal.aborted ? prev : reset ? incoming : [...prev, ...incoming]);
      setSearchBrands(prev => signal.aborted ? prev : mergeSearchBrands(reset ? [] : prev, incoming.map(r => r.brand)));
      setHasMore(result.hasMore);
      annotateInferredBrands(incoming,signal);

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

      setErrorText(searchGroupedRef.current ? "Не удалось загрузить сгруппированные результаты. Повторите поиск или выключите группировку." : "Не удалось выполнить поиск. Попробуйте ещё раз или отключите фильтры.");
      setMessage("");

      if (reset) {
        setRows([]);
        setHasMore(false);
      }

      return null;
    } finally {
      if (!signal.aborted) {
        if (reset) setLoading(false);
        else setLoadingMore(false);
      }
    }
  }

  async function handleSearchClick(brandValue = brand, force = false, quickFilters = filters, grouped = groupMode) {
    if (query.trim().length < 2 && brandValue === "ALL") {
      if (force) resetSearchState();
      return;
    }
    if (!force && (loading || loadingMore)) return;

    cancelSearch();
    const controller = new AbortController();
    searchControllerRef.current = controller;
    const { signal } = controller;
    const plan = createNormalizedSearchPlan(query, [...brands, ...searchBrands], quickFilters);
    searchPlanRef.current = plan;
    searchGroupedRef.current = grouped;

    setAnalysisNotice("");
    setHistoryRow(null);
    setErrorText("");
    setMessage("");
    setRows([]);
    setSearchBrands([]);
    setHasMore(false);
    setLoadingMore(false);
    setLoadingBrands(false);

    // Prioritize the priced page. The brand query may scan many of the same
    // offers, so it must not compete with the critical initial search.
    const foundCount = await runSearch(true, signal, brandValue, quickFilters);

    if (signal.aborted || foundCount === null) return;
    if (foundCount > 0 || brandValue !== "ALL") void loadSearchBrands(signal, quickFilters, plan);
    logSearchAction({
      queryText: query,
      brandValue,
      resultsCount: foundCount
    }).catch((e) => console.error("logSearchAction error:", e));
  }

  function handleGroupMode() {
    const next = !groupMode;
    setGroupMode(next);
    if (canSearch) void handleSearchClick(brand, true, filters, next);
  }

  function updateGroupDetail(key, value) {
    groupDetailsRef.current = {...groupDetailsRef.current, [key]:value};
    setGroupDetails(groupDetailsRef.current);
  }

  async function loadGroupDetail(parent, first = false) {
    const signal = searchControllerRef.current?.signal;
    const plan = searchPlanRef.current;
    const key = parent.group_key;
    const prev = groupDetailsRef.current[key];
    if (!signal || signal.aborted || !plan || !searchGroupedRef.current || prev?.loading) return;
    const offset = first ? 0 : prev?.offset || 0;
    updateGroupDetail(key, {...prev, open:true, loading:true, error:"", rows:first ? [] : prev?.rows || [], offset});
    try {
      const selectedBrand=brand !== "ALL";
      const args = selectedBrand ? brandedGroupedArgs(plan, brand, filters, offset, PAGE_SIZE + 1,key) : groupedRpcArgs(plan, brand, filters, offset, PAGE_SIZE + 1, key);
      const {data,error} = await supabase.rpc(selectedBrand ? (brand==="brand" ? "search_offers_grouped_brand_v1" : "search_offers_grouped_inferred_brand_v1") : filters.stockWide ? "search_offers_grouped_stock_v1" : "search_offers_grouped_v1",args).abortSignal(signal);
      if (signal.aborted) return;
      if (error) throw error;
      const incoming = unwrapGroupedOffers(data || []);
      const current = groupDetailsRef.current[key];
      if (!current) return;
      updateGroupDetail(key,{...current,loading:false,loaded:true,
        rows:mergeGroupDetails(current.rows,incoming.slice(0,PAGE_SIZE),parent.id),
        offset:offset+Math.min(PAGE_SIZE,incoming.length),hasMore:incoming.length>PAGE_SIZE});
      annotateInferredBrands(incoming.slice(0,PAGE_SIZE),signal);
    } catch (error) {
      if (signal.aborted) return;
      const current=groupDetailsRef.current[key];
      if (current) updateGroupDetail(key,{...current,loading:false,error:"Не удалось загрузить предложения."});
    }
  }

  function toggleGroup(parent) {
    const key=parent.group_key;
    const prev=groupDetailsRef.current[key];
    if (prev?.open) { updateGroupDetail(key,{...prev,open:false}); return; }
    if (prev?.loaded || prev?.loading) { updateGroupDetail(key,{...prev,open:true}); return; }
    void loadGroupDetail(parent,true);
  }

  function handleQuickFilter(name) {
    if (name === "exactPn" && query.trim().length < 2) return;
    const next = toggleQuickFilter(filters, name);
    setFilters(next);
    if (canSearch) void handleSearchClick(brand, true, next);
  }

  function clearQuickFilters() {
    setFilters(EMPTY_FILTERS);
    if (canSearch) void handleSearchClick(brand, true, EMPTY_FILTERS);
  }

  function handleBrandChange(value) {
    setBrand(value);
    if (value !== "ALL" || query.trim().length >= 2 || rows.length || loading || loadingMore) {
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

  function renderOfferRow(r, renderKey, isPrimary, child = false) {
    const rowKey=String(r.id || `${r.brand}-${r.pn}`);
    const copyPrice=priceForClipboard(r.price_byn);
    const qty=quantityPresentation(r.qty);
    const inferred=brandKey(r.brand)==="brand" ? inferredBrands[String(r.id)] : null;
    const shownBrand=inferred || brandNames.get(brandKey(r.brand)) || canonicalBrand(r.brand);
    const brandHint=inferred ? `${shownBrand}: предположительный бренд по P/N и совпадению в начале названия. Производителя уточняйте.${isAdmin ? ` Исходное: ${r.brand}.` : ""}` : isAdmin && r.brand !== shownBrand ? `${shownBrand} (исходное: ${r.brand || "—"})` : shownBrand || "—";
    return (
                      <tr key={renderKey} className={child ? "terminal-group-child" : r.offer_count > 1 ? "terminal-group-parent" : undefined}>
                        <td data-label="Бренд" className={`terminal-brand-cell${inferred ? " terminal-brand-inferred" : ""}`} title={brandHint} aria-label={inferred ? brandHint : undefined}><span className="terminal-brand-label"><BrandLabel value={shownBrand} /></span></td>
                        <td data-label="P/N" className="terminal-pn-cell">{r.pn ? <button type="button" className="terminal-copy-value" aria-label={`Скопировать P/N ${r.pn}`} title="Скопировать P/N" onClick={() => copyValue(String(r.pn).trim(), "P/N")}>{r.pn}</button> : "—"}</td>
                        <td data-label="Наименование" className="terminal-name-cell">
                          {child ? <div className="terminal-group-title"><span className="terminal-group-child-marker" aria-hidden="true">↳</span><span>{r.name || "—"}</span></div> : r.offer_count > 1 ? <div className="terminal-group-title"><button type="button" className="terminal-group-toggle" aria-expanded={!!groupDetails[r.group_key]?.open} aria-label={`${groupDetails[r.group_key]?.open ? "Свернуть" : "Раскрыть"} ${r.offer_count} предложений по ${r.pn}`} title={`${r.offer_count} совпавших предложений`} onClick={()=>toggleGroup(r)}><span aria-hidden="true">{groupDetails[r.group_key]?.open ? "▾" : "▸"}</span> {r.offer_count}</button><span>{r.name || "—"}</span></div> : r.name || "—"}
                        </td>
                        <td data-label="Кол-во" className="terminal-qty-cell"><span className={`terminal-qty ${qty.tone}`} title={quantityTitle(r.qty,isAdmin)} aria-label={`${qty.label}. ${qty.hint}`}>{qty.label}</span></td>
                        <td data-label="BYN с НДС" className="terminal-price-cell">
                          <div className="terminal-price-line">
                            <div className={`terminal-price-value${isPrimary ? " terminal-price-best" : ""}`}>{copyPrice ? <button type="button" className="terminal-copy-value" aria-label={`Скопировать цену ${getDisplayPrice(r)} BYN`} title="Скопировать цену в BYN" onClick={() => copyValue(copyPrice, "Цена")}>{getDisplayPrice(r)}</button> : getDisplayPrice(r)}</div>
                            {isPrimary && <button type="button" onClick={() => setHistoryRow(r)} disabled={!r.id} aria-label={`Анализ цены ${r.pn || ""}`} title="Анализ цены по P/N за 6 месяцев" className="terminal-history-button"><Icon name="chart"/></button>}
                          </div>
                        </td>
                        <td data-label="Дата прайса" className="terminal-date-cell">{formatUpdateDate(r.last_upload_at)}</td>
                        {user && <td data-label="Заказ" className="terminal-order-cell"><button type="button" onClick={() => handleAddToOrder(r)} disabled={addingKey === rowKey} className="terminal-order-button"><Icon name="basket"/>{addingKey === rowKey ? "Добавляю..." : "В заказ"}</button></td>}
                        {isAdmin && <td data-label="Прайс" className="terminal-supplier-cell">{r.pricelist_name || "—"}</td>}
                      </tr>
    );
  }

  const hasInferredBrand=rows.some(r=>brandKey(r.brand)==="brand"&&inferredBrands[String(r.id)]) || Object.values(groupDetails).some(d=>d.open&&d.rows?.some(r=>brandKey(r.brand)==="brand"&&inferredBrands[String(r.id)]));
  const hasEstimatedQty=rows.some(r=>quantityPresentation(r.qty).estimated) || Object.values(groupDetails).some(d=>d.open && d.rows?.some(r=>quantityPresentation(r.qty).estimated));
  const groupedOfferCount=rows.reduce((n,r)=>n+Number(r.offer_count||1),0);
  const latestUpload = rows.reduce((latest, r) => {
    const time = Date.parse(r.last_upload_at);
    return Number.isFinite(time) && (!latest || time > Date.parse(latest)) ? r.last_upload_at : latest;
  }, null);
  const loadedBrandCount = new Set(rows.map(r => brandKey(inferredBrands[String(r.id)] || r.brand)).filter(Boolean)).size;
  const emptyText = canSearch
    ? loading ? "Идёт поиск..." : errorText || "Ничего не найдено. Попробуйте изменить запрос."
    : "Начните вводить запрос (минимум 2 символа) или выберите бренд.";

  return (
    <div className="terminal-shell">
      <aside className="terminal-sidebar" aria-label="Навигация по сервису">
        <TerminalLogo />
        <div className="terminal-nav-label">РАБОЧЕЕ ПРОСТРАНСТВО</div>
        <nav className="terminal-side-nav">
          <Link href="/" aria-current="page" className="terminal-nav-current"><Icon name="search" /> Поиск товаров</Link>
          {authReady && isAdmin && <Link href="/admin/analytics"><Icon name="chart" /> Аналитика</Link>}
          {authReady && user && <Link href="/account"><Icon name="basket" /> Мои заявки</Link>}
          {authReady && isAdmin && <Link href="/admin"><Icon name="settings" /> Админка</Link>}
        </nav>
        <div className="terminal-sidebar-theme"><ThemePreview /></div>
        <div className="terminal-account-badge">
          <span className="terminal-account-icon"><Icon name="user"/></span>
          <div><strong>{!authReady ? "Вход…" : isAdmin ? "Администратор" : user ? "Клиент" : "Гость"}</strong><small>{!authReady ? "Проверка доступа" : user ? "Ваш аккаунт" : "Публичный доступ"}</small></div>
        </div>
      </aside>

      <section className="terminal-workspace" style={{"--terminal-header-height": `${headerHeight}px`, "--terminal-search-height": `${dockHeight}px`}}>
        <header className="terminal-top" ref={topRef}>
          <div className="terminal-mobile-logo"><TerminalLogo /></div>
          <div className="terminal-breadcrumb">РАБОЧИЙ СТОЛ <span>/</span> <b>Поиск по прайсам</b></div>
          <nav className="terminal-top-nav" aria-label="Быстрые ссылки">
            <div className="terminal-top-theme"><ThemePreview /></div>
            <a href="https://t.me/OlkaWhite" target="_blank" rel="noopener noreferrer" aria-label="Связаться с менеджером"><Icon name="message" /><span>Менеджер</span></a>
            {authReady && user && <Link href="/account" aria-label="Мои заявки"><Icon name="basket"/><span>Заявки</span></Link>}
            {authReady && isAdmin && <Link href="/admin" className="terminal-admin-link"><Icon name="settings"/><span>Админка</span></Link>}
          </nav>
        </header>

        <div className="terminal-content">
          {message && <div role="status" className="terminal-notice terminal-success">{message}</div>}
          {analysisNotice && <div role="status" className="terminal-notice">{analysisNotice}</div>}
          {errorText && rows.length > 0 && <div role="alert" className="terminal-notice terminal-error">{errorText}</div>}

          <section className="terminal-hero" aria-labelledby="terminal-search-title">
            <div className="terminal-eyebrow"><span aria-hidden="true" /> ОБОРУДОВАНИЕ ДЛЯ БИЗНЕСА</div>
            <h1 id="terminal-search-title">Найдите лучшую цену.</h1>
            <p>Сравнивайте предложения поставщиков по парт-номеру и названию товара.</p>
          </section>
          <div className="terminal-search-dock" ref={searchDockRef} role="search" aria-label="Поиск по прайсам">
            <div className="terminal-controls">
              <label className="terminal-search-field">
                <Icon name="search"/>
                <input
                  aria-label="Поиск по парт-номеру или названию"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (e.target.value.trim().length < 2 && filters.exactPn) setFilters(prev => ({...prev, exactPn: false}));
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
                />
              </label>
              <label className="terminal-select-field">
                <Icon name="filter"/>
                <select aria-label="Бренд" aria-busy={loadingBrands} value={brand} onChange={(e) => handleBrandChange(e.target.value)}>
                  <option value="ALL">Все бренды</option>
                  {visibleBrands.map(b => <option key={brandKey(b)} value={brandKey(b)}>{b}</option>)}
                </select>
              </label>
              <button type="button" className="terminal-submit" onClick={() => handleSearchClick()} disabled={!canSearch || loading || loadingMore}>
                <Icon name="search" /> {loading ? "Ищу..." : "Поиск"}
              </button>
            </div>
          </div>
          <div className="terminal-quick-filters" role="group" aria-label="Быстрые фильтры">
              <span>Фильтры:</span>
              <button type="button" aria-pressed={filters.inStock} onClick={() => handleQuickFilter("inStock")} title="Только явно подтверждённое наличие у поставщика">В наличии</button>
              <button type="button" aria-pressed={filters.stockWide} onClick={() => handleQuickFilter("stockWide")} title="Включает подтверждённые остатки и условные отметки поставщика (в том числе +, *, мало, много). Наличие по условным отметкам уточняйте.">В наличии + условные</button>
              <button type="button" aria-pressed={filters.priced} onClick={() => handleQuickFilter("priced")}>С ценой</button>
              <button type="button" aria-pressed={filters.exactPn} onClick={() => handleQuickFilter("exactPn")} disabled={query.trim().length < 2} title="Точное совпадение парт-номера без учёта регистра">Точный P/N</button>
              <button type="button" className="terminal-group-mode" aria-pressed={groupMode} onClick={handleGroupMode} title="Одна строка на P/N; можно раскрыть все совпавшие предложения">Группировать P/N</button>
              {Object.values(filters).some(Boolean) && <button type="button" className="terminal-filter-reset" onClick={clearQuickFilters}>Сбросить</button>}
          </div>

          <div className="terminal-overview" aria-label="Сведения о результатах">
            <div className="terminal-overview-card"><span className="terminal-metric-icon"><Icon name="box"/></span><div><small>{groupMode ? "Загружено товаров" : "Загружено предложений"}</small><strong aria-live="polite">{rows.length}</strong></div></div>
            <div className="terminal-overview-card"><span className="terminal-metric-icon"><Icon name="filter"/></span><div><small>Бренды в выдаче</small><strong>{loadedBrandCount}</strong></div></div>
            <div className="terminal-overview-card"><span className="terminal-metric-icon"><Icon name="clock"/></span><div><small>Последний прайс в выдаче</small><strong>{latestUpload ? formatUpdateDate(latestUpload) : "—"}</strong></div></div>
          </div>

          <section className={`terminal-results${tableFits ? " terminal-table-fits" : ""}`} aria-label="Предложения" aria-busy={loading || loadingMore}>
            <div className="terminal-table-wrap" ref={tableWrapRef}>
              <table ref={tableRef} className={`terminal-table${isAdmin ? " terminal-table-admin" : ""}${user ? " terminal-table-user" : ""}`}>
                <colgroup>
                  <col className="terminal-col-brand" /><col className="terminal-col-pn"/><col className="terminal-col-name"/>
                  <col className="terminal-col-qty"/><col className="terminal-col-price"/><col className="terminal-col-date"/>
                  {user && <col className="terminal-col-order"/>}{isAdmin && <col className="terminal-col-supplier"/>}
                </colgroup>
                <thead><tr>{["Бренд","P/N","Наименование","Кол-во","BYN с НДС","Дата прайса",...(user ? ["Заказ"] : []),...(isAdmin ? ["Прайс"] : [])].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
                <tbody>
                  {rows.map((r,idx)=>{
                    const detail=groupDetails[r.group_key];
                    return <Fragment key={r.group_key || `${r.id || r.pn}-${idx}`}>
                      {renderOfferRow(r,`parent-${r.id}-${idx}`,primaryAnalysisIndices.has(idx))}
                      {detail?.open && detail.rows?.map(child=>renderOfferRow(child,`child-${child.id}`,false,true))}
                      {detail?.open && (detail.loading || detail.error || detail.hasMore || (detail.loaded && !detail.rows?.length)) && <tr className="terminal-group-status"><td colSpan={6+(user ? 1 : 0)+(isAdmin ? 1 : 0)}>
                        {detail.loading ? <span role="status">Загружаю предложения…</span> : detail.error ? <><span role="alert">{detail.error}</span> <button type="button" onClick={()=>loadGroupDetail(r,!detail.loaded)}>Повторить</button></> : detail.hasMore ? <button type="button" onClick={()=>loadGroupDetail(r)}>Ещё предложения</button> : <span>Других совпавших предложений нет.</span>}
                      </td></tr>}
                    </Fragment>;
                  })}
                  {rows.length === 0 && <tr className="terminal-empty-row"><td colSpan={6 + (user ? 1 : 0) + (isAdmin ? 1 : 0)}><span className="terminal-empty-icon"><Icon name="search"/></span><strong>{emptyText}</strong></td></tr>}
                </tbody>
              </table>
            </div>
            <footer className="terminal-results-footer"><span>{groupMode ? `Товаров: ${rows.length} · предложений: ${groupedOfferCount}` : `Показано: ${rows.length}`}{hasMore ? " · есть ещё" : ""}</span>{(hasEstimatedQty || (filters.stockWide && rows.length > 0)) && <span className="terminal-qty-legend" title="Условные уровни остатка не гарантируют наличие и точное количество. Подробности в подсказке остатка.">{filters.stockWide ? "Условные остатки требуют уточнения" : "Часть остатков условная, наличие уточняйте"}</span>}{hasInferredBrand && <span className="terminal-brand-legend" title="Бренд определён по точному P/N и началу названия; поиск по выбранному бренду учитывает такие совпадения.">Подчёркнутые бренды требуют уточнения</span>}<span>Все цены с НДС · BYN</span></footer>
          </section>
          {rows.length > 0 && hasMore && <div className="terminal-more-wrap"><button type="button" className="terminal-more-button" onClick={() => runSearch(false, searchControllerRef.current?.signal, brand)} disabled={loadingMore}>{loadingMore ? "Загружаю..." : "Загрузить еще"}</button></div>}
          <footer className="terminal-footer"><strong>b2b<span>part</span>.ru</strong><span>Поиск поставщиков компьютерного оборудования</span></footer>
        </div>
      </section>

      {historyRow && <PriceHistoryDialog key={`${user?.id || "guest"}-${historyRow.id}`} row={historyRow} isAdmin={isAdmin} onClose={() => setHistoryRow(null)} />}
      {copyNotice && <div role="status" className="terminal-copy-notice">{copyNotice}</div>}
      {showScrollTop && <button className="terminal-scroll-top" onClick={scrollToTop} type="button">В начало списка</button>}
    </div>
  );
}
