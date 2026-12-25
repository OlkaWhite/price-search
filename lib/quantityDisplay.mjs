import { isAvailable } from './searchFilters.mjs';

// Display-only convention. Synthetic tiers are deliberately marked separately
// from verified numeric quantities. Never use these labels for order quantities,
// availability predicates, pricing, imports or supplier rules.
const levels = new Map([
  ['*','1+'],['+','1+'],['мало','2+'],
  ['**','5+'],['++','5+'],['средне','5+'],
  ['***','10+'],['+++','10+'],['много','10+'],
  ['****','20+'],['++++','20+'],
]);
const normalize = value => String(value??'').trim().replace(/\s+/gu,' ').toLowerCase();
const result = (label,tone,hint,estimated=false) => ({label,tone,hint,estimated});
const exactNumber = /^(?:\d+|\d{1,3}(?: \d{3})+)(?:[.,]\d+)?$/u;

function numberLabel(value) {
  const [whole,fraction='']=value.replace(/ /g,'').split(/[.,]/);
  const int=whole.replace(/^0+(?=\d)/,'');
  const dec=fraction.replace(/0+$/,'');
  return int+(dec?','+dec:'');
}

export function quantityPresentation(raw) {
  const value=normalize(raw);
  if(levels.has(value)) return result(levels.get(value),'estimated','Условный уровень остатка, не подтверждённое количество. Наличие и точное количество уточняйте.',true);
  if(/^(есть|в наличии|in stock|на складе)$/u.test(value)) return result('1+','available','Поставщик указал наличие без точного остатка.');
  if(/^(нет|нет в наличии|не в наличии|отсутствует|out of stock|unavailable)$/u.test(value)) return result('Нет','unavailable','Товар не в наличии.');
  if(/^(резерв|в резерве|зарезервировано)$/u.test(value)) return result('Резерв','reserved','В резерве, не свободный складской остаток.');
  if(/^(транзит|в пути|in transit)$/u.test(value)) return result('Транзит','transit','Товар в пути.');
  if(/^(ожидается|ожидаем|ожидается поступление)$/u.test(value)) return result('Ожидается','transit','Ожидается поступление.');
  if(/^(под заказ|на заказ|заказ|предзаказ|предзаказано|поставка под заказ|backorder|preorder)$/u.test(value)) return result('Под заказ','transit','Поставка под заказ, не свободный складской остаток.');
  if(exactNumber.test(value)) {
    const label=numberLabel(value);
    if(label==='0') return result('0','unavailable','Нулевой остаток.');
    // Keep availability-filter semantics separate, including the few source
    // values containing thousands separators that the current filter omits.
    return result(label,isAvailable(value)?'available':'unknown','Количество по прайсу поставщика.');
  }
  const limit=value.match(/^([<>≥≤]=?)\s*(\d+(?:[.,]\d+)?)$/u);
  if(limit) {
    const [,op,rawNumber]=limit;const n=numberLabel(rawNumber);
    if(op==='>' || op==='>=' || op==='≥') {
      if(n==='0') return op==='>' ? result('>0','available','Поставщик указал положительный остаток без точного числа.') : result('Уточнить','unknown','Нижняя граница равна нулю; наличие не подтверждено.');
      return result(n+'+','available','Нижняя граница остатка по прайсу поставщика.');
    }
    if(n==='0') return result('Уточнить','unknown','Наличие не подтверждено.');
    return result((op==='<='||op==='≤'?'≤':'<')+n,'unknown','Верхняя граница остатка; фактическое количество уточняйте.');
  }
  const plus=value.match(/^(\d+(?:[.,]\d+)?)\s*\++$/u);
  if(plus) {const n=numberLabel(plus[1]);return n==='0'?result('Уточнить','unknown','Наличие не подтверждено.'):result(n+'+',isAvailable(value)?'available':'unknown','Нижняя граница остатка по прайсу поставщика.');}
  // Preserve explicit numeric values with a supplier annotation, rather than
  // inventing a meaning for their footnote.
  if(isAvailable(value)) return result(String(raw).trim(),'available','Количество с отметкой поставщика.');
  return result('Уточнить','unknown','Наличие или точное количество не указано.');
}

export function quantityTitle(raw, admin=false) {
  const info=quantityPresentation(raw);
  return admin?`${info.hint} Исходное значение: ${String(raw??'').trim()||'(пусто)'}.`:info.hint;
}
