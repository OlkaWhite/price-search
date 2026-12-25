import { exactPnPattern } from "./searchFilters.mjs";

// Search over the existing public offers view; no schema or price changes.
export function tokenizeSearch(value) {
  return [...new Set(String(value ?? '').toLowerCase().match(/[a-zа-яё0-9]+/giu) || [])]
    .filter(token => token.length >= 2 || /\d/.test(token));
}

// A deliberately small hardware vocabulary for title relevance, not a hard
// category filter: accessories and other substring matches remain searchable.
const CATEGORY_PATTERNS = [
  [/^(монитор(?:ы)?|monitor(?:s)?)$/u, '(монитор(ы)?|monitor(s)?)', '(жк|lcd|led|oled|игровой|gaming|широкоформатный|сенсорный)'],
  [/^(картридж(?:и)?|cartridge(?:s)?)$/u, '(картридж(и)?|cartridge(s)?)', '(тонер|тонер-картридж|оригинальный|совместимый|лазерный|струйный)'],
  [/^(ноутбук(?:и)?|laptop|notebook)$/u, '(ноутбук(и)?|laptop|notebook)', '(игровой|gaming|портативный)'],
  [/^(принтер(?:ы)?|printer)$/u, '(принтер(ы)?|printer)', '(лазерный|струйный|цветной|монохромный)'],
  [/^(ssd|ссд)$/u, '(ssd|твердотельн(ый|ые)[[:space:]]+накопител(ь|и)|накопител(ь|и))', '(внутренний|внешний|портативный)'],
  [/^(hdd|жесткий|жёсткий)$/u, '(hdd|ж[её]стк(ий|ие)[[:space:]]+диск(и)?|накопител(ь|и))', '(внутренний|внешний|серверный)'],
  [/^(ddr[345]|ram|оперативная)$/u, '(оперативная[[:space:]]+память|модул(ь|и)[[:space:]]+памяти|память|ram|ddr[345])', '(серверная|оперативная)'],
  [/^(сервер(?:ы)?|server)$/u, '(сервер(ы)?|server)', '(стоечный|rack|башенный|tower)'],
  [/^(процессор(?:ы)?|cpu)$/u, '(процессор(ы)?|cpu)', '(серверный|центральный)'],
  [/^(видеокарт(?:а|ы)|gpu)$/u, '(видеокарт(а|ы)|gpu)', '(игровая|профессиональная)'],
];

const rxEscape = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const logicValue = value => '"' + String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
const SEP = '[[:space:][:punct:]]';

export function createSearchPlan(query, brands = [], filters = {}) {
  const tokens = tokenizeSearch(query);
  const knownBrandTokens = new Set(brands.flatMap(tokenizeSearch));
  const brandTokens = tokens.filter(token => knownBrandTokens.has(token));
  const category = CATEGORY_PATTERNS.find(([test]) => tokens.some(token => test.test(token)));
  const directBrandPrefix = brandTokens.map(rxEscape);
  const namePriority = !filters.exactPn && category
    ? `^${SEP}*((${[category[2], ...directBrandPrefix].join('|')})${SEP}+){0,3}${category[1]}(${SEP}|$)` : null;
  // Price is always the outer group, even for an exact product description.
  const tiers = [];
  for (const priced of filters.priced ? [true] : [true, false]) {
    for (const direct of namePriority ? [true, false] : [null]) tiers.push({priced, direct});
  }
  return {query: String(query ?? '').trim(),tokens,brandTokens,namePriority,tiers};
}

export function applySmartTextSearch(req, plan) {
  if (!plan.tokens.length) {
    // Punctuation-only search must not accidentally scan the entire catalog.
    return plan.query.length >= 2 ? req.filter('pn','imatch', '^' + rxEscape(plan.query) + '$') : req;
  }
  // AND between words, OR between P/N, title and known brand. Terms can occur
  // in different fields and in any order. Avoid broad brand scans on generic terms.
  const conditions = plan.tokens.map(token => {
    const fields = ['pn', 'name'];
    if (plan.brandTokens.includes(token)) fields.push('brand');
    const alternatives = fields.map(field => `${field}.ilike.*${token}*`);
    return alternatives.length > 1 ? `or(${alternatives.join(',')})` : alternatives[0];
  });
  return req.or(conditions.length === 1 ? conditions[0].slice(3,-1) : `and(${conditions.join(',')})`);
}

export function applySearchTier(req, plan, tier) {
  req = tier.priced ? req.gt('price_byn',0) : req.or('price_byn.lte.0,price_byn.is.null');
  if (tier.direct === true) req = req.filter('name','imatch',plan.namePriority);
  if (tier.direct === false) req = req.or(`name.is.null,name.not.imatch.${logicValue(plan.namePriority)}`);
  return req.order('price_byn',{ascending:true,nullsFirst:false}).order('id',{ascending:true});
}

export const START_CURSOR = Object.freeze({tier:0,offset:0});

// The tiers are mutually exclusive and ordered globally. Fetch only the tier
// needed for the current page; a cursor avoids reordering or skipping rows when
// moving from direct matches to accessories or from priced to unpriced rows.
export async function loadRankedPage({plan,cursor=START_CURSOR,pageSize,fetchTier,signal}) {
  let {tier,offset} = cursor;
  const rows = [];
  while (tier < plan.tiers.length && rows.length < pageSize) {
    if (signal?.aborted) return null;
    const remaining = pageSize - rows.length;
    const data = await fetchTier(plan.tiers[tier],offset,remaining+1);
    if (signal?.aborted) return null;
    rows.push(...data.slice(0,remaining));
    if (data.length > remaining) { offset += remaining; break; }
    tier += 1;
    offset = 0;
  }
  return {rows,cursor:{tier,offset},hasMore:tier < plan.tiers.length};
}

// One ranked page from the read-only database function; the old tiered
// implementation remains available only as a schema-cache fallback.
export function rankedRpcArgs(plan,brandValue,filters,offset,limit) {
  const exact = (filters.exactPn && plan.query.length >= 2)
    || (!plan.tokens.length && plan.query.length >= 2);
  return {
    p_tokens: plan.tokens,
    p_brand_tokens: plan.brandTokens,
    p_exact_pattern: exact ? exactPnPattern(plan.query) : null,
    p_brand: brandValue === 'ALL' ? null : brandValue,
    p_in_stock: !!(filters.inStock || filters.stockWide),
    p_priced: !!filters.priced,
    p_name_priority: exact ? null : plan.namePriority,
    p_offset: offset,
    p_limit: limit,
  };
}
