// The offers_view stores supplier quantities as text. Recognize only explicit
// availability, including positive quantities, >0, >50, 100+ and stock labels.
// Transit, unknown markers, zero and "on request" must not pass the filter.
export const STOCK_PATTERN = "^[[:space:]]*(есть|в[[:space:]]+наличии|in[[:space:]]+stock|>[[:space:]]*0+([.,]0+)?|([>≥]=?[[:space:]]*)?(0*[1-9][0-9]*([.,][0-9]+)?|0+[.,]0*[1-9][0-9]*)[[:space:]]*[+*]*)[[:space:]]*$";
const stockRegex = new RegExp(STOCK_PATTERN.replaceAll("[[:space:]]", "\\s"), "i");
// Optional, explicitly unverified supplier indicators, separate from the
// existing strict stock predicate. A lone + or * can be only a placeholder.
export const CONDITIONAL_STOCK_PATTERN = "^[[:space:]]*([+]{1,4}|[*]{1,4}|мало|средне|много|[<≤]=?[[:space:]]*(0*[1-9][0-9]*([.,][0-9]+)?|0+[.,]0*[1-9][0-9]*)|[1-9][0-9]{0,2}([[:space:]][0-9]{3})+([.,][0-9]+)?)[[:space:]]*$";
export const WIDE_STOCK_PATTERN = `(${STOCK_PATTERN}|${CONDITIONAL_STOCK_PATTERN})`;
const wideStockRegex = new RegExp(WIDE_STOCK_PATTERN.replaceAll("[[:space:]]", "\\s"), "i");
export function matchesWideStock(qty) { return wideStockRegex.test(String(qty ?? "")); }


export const EMPTY_FILTERS = Object.freeze({ inStock: false, stockWide: false, priced: false, exactPn: false });

export function toggleQuickFilter(filters, name) {
  const next = {...filters, [name]: !filters[name]};
  if (name === "inStock" && next.inStock) next.stockWide = false;
  if (name === "stockWide" && next.stockWide) next.inStock = false;
  return next;
}
export function isAvailable(qty) {
  return stockRegex.test(String(qty ?? ""));
}

export function exactPnPattern(value) {
  const literal = String(value ?? "").trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return `^[[:space:]]*${literal}[[:space:]]*$`;
}

// Filters are applied before range()/pagination on both result and brand queries.
export function applyQuickFilters(req, filters, query) {
  if (filters.exactPn && String(query ?? "").trim().length >= 2) {
    req = req.filter("pn", "imatch", exactPnPattern(query));
  }
  if (filters.stockWide) req = req.filter("qty", "imatch", WIDE_STOCK_PATTERN);
  else if (filters.inStock) req = req.filter("qty", "imatch", STOCK_PATTERN);
  if (filters.priced) req = req.gt("price_byn", 0);
  return req;
}

export function priceForClipboard(price) {
  const n = Number(price);
  return Number.isFinite(n) && n > 0
    ? n.toLocaleString("ru-RU", { useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : null;
}
