export const QUOTE_PRICE = "По запросу";

const QUOTE_MARKERS = new Set([
  "позапросу",
  "ценапозапросу",
  "уточнитеуменеджера",
  "уточняйтеуменеджера",
  "уточнитьуменеджера",
  "уточнитецену",
  "договорная",
  "договорнаяцена",
  "ценадоговорная",
  "договорнаястоимость",
  "call"
]);

export function isQuotePrice(value) {
  // The legacy Excel parser removes spaces before validation.
  const key = String(value ?? "").toLowerCase().replace(/[\s\u200b]+/g, "").replace(/[.!?;:]+$/, "");
  return QUOTE_MARKERS.has(key);
}

export function validateRows(normalizedRows) {
  const valid = [];
  let skipped = 0, quoteRows = 0;
  for (const [index, raw] of normalizedRows.entries()) {
    const row = Object.fromEntries(["brand","pn","name","qty","price_rub","price_usd"].map(k => [k,String(raw[k] ?? "").trim()]));
    if (!row.pn) { skipped++; continue; }
    for (const field of ["price_rub","price_usd"]) {
      if (isQuotePrice(row[field])) {
        row[field] = QUOTE_PRICE;
        continue;
      }
      const price = row[field].replace(",",".");
      if (price && (!/^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(price) || !Number.isFinite(Number(price)) || Number(price)<0)) {
        throw new Error(`Некорректная цена ${field}, позиция ${row.pn} (строка данных ${index+1}). Проверьте файл.`);
      }
      row[field] = price;
    }
    // Preserve rows with empty prices when allowed by the supplier's rule.
    if (row.price_rub === QUOTE_PRICE || row.price_usd === QUOTE_PRICE) quoteRows++;
    valid.push(row);
  }
  if (!valid.length) throw new Error("Нет строк с артикулом. Старый прайс сохранён.");
  if (!valid.some(row => Number(row.price_rub)>0 || Number(row.price_usd)>0)) throw new Error("Нет ни одной положительной цены. Старый прайс сохранён.");
  return { valid, skipped, quoteRows };
}

export function needsReview(oldRows, newRows, allowed) {
  return !allowed && oldRows > 0 && newRows < oldRows * 0.5;
}
