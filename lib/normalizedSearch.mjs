import { createSearchPlan, applySmartTextSearch, rankedRpcArgs } from './smartSearch.mjs';

// Only equivalent spellings: no capacity conversion, no conflation of SATA,
// SAS, and NVMe. Boundaries prevent 32GB matching 132GB/320GB or GB/s.
const SPACE = '[[:space:]\u00a0\u202f]';
// Common price-list separators; each has a corresponding indexable literal hint.
const UNIT_SEPARATORS = ['', ' ', '\u00a0', '\u202f', '\t', '  '];
const UNIT_SPACE = '( |\u00a0|\u202f|\t|  )?';
const WORD_SEP = '[[:space:]\u00a0\u202f-]';
const WORD_LEFT = '(^|[^[:alnum:]])';
const WORD_RIGHT = '($|[^[:alnum:]])';
const NUM_LEFT = '(^|[^[:alnum:].,])';
const NUM_RIGHT = '($|[^[:alnum:]/])(?!' + SPACE + '*/)';
const literal = s => String(s).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const logicValue = s => '"' + String(s).replace(/\\/g,'\\\\').replace(/"/g,'\\"') + '"';
const word = pattern => WORD_LEFT + '(' + pattern + ')' + WORD_RIGHT;

// Matching signatures use the same Russian/English vocabulary on both the
// query and the catalog. Input expressions are Unicode-aware, while catalog
// patterns use PostgreSQL-compatible POSIX classes.
const CAPACITY = [
  ['gb','gb|gbytes?|gigabytes?|гб|гбайт|гигабайт(?:а|ов)?',['gb','gbyte','gigabyte','гб','гбайт','гигабайт']],
  ['tb','tb|tbytes?|terabytes?|тб|тбайт|терабайт(?:а|ов)?',['tb','tbyte','terabyte','тб','тбайт','терабайт']],
  ['mb','mb|mbytes?|megabytes?|мб|мбайт|мегабайт(?:а|ов)?',['mb','mbyte','megabyte','мб','мбайт','мегабайт']],
  ['kb','kb|kbytes?|kilobytes?|кб|кбайт|килобайт(?:а|ов)?',['kb','kbyte','kilobyte','кб','кбайт','килобайт']],
  ['mhz','mhz|мгц|мегагерц(?:а|ев)?',['mhz','мгц','мегагерц']],
  ['ghz','ghz|ггц|гигагерц(?:а|ев)?',['ghz','ггц','гигагерц']],
];
const UNIT_RULE = new RegExp('(?<![\\p{L}\\p{N}.,])([0-9]{1,9}(?:[.,][0-9]{1,6})?)\\s*(' + CAPACITY.map(x=>'('+x[1]+')').join('|') + ')(?![\\p{L}\\p{N}]|\\s*/)', 'giu');

const ALIAS_RULES = [
  { marker:'ssd', query:/(?<![\p{L}\p{N}])(?:ssd|ссд|solid[\s-]+state[\s-]+drive(?:s)?|твердотельн(?:ый|ые|ого|ых)[\s-]+накопител(?:ь|и|я|ей))(?![\p{L}\p{N}])/giu,
    pg:'ssd|ссд|solid'+WORD_SEP+'+state'+WORD_SEP+'+drive(s)?|твердотельн(ый|ые|ого|ых)'+WORD_SEP+'+накопител(ь|и|я|ей)' },
  { marker:'hdd', query:/(?<![\p{L}\p{N}])(?:hdd|hard[\s-]+(?:disk(?:[\s-]+drive)?|drive)(?:s)?|ж[её]стк(?:ий|ие|ого|их)[\s-]+диск(?:и|а|ов)?)(?![\p{L}\p{N}])/giu,
    pg:'hdd|hard'+WORD_SEP+'+(disk('+WORD_SEP+'+drive)?|drive)(s)?|ж[её]стк(ий|ие|ого|их)'+WORD_SEP+'+диск(и|а|ов)?' },
  { marker:'nvme', query:/(?<![\p{L}\p{N}])(?:nvme|nvm[\s-]+express|нвме)(?![\p{L}\p{N}])/giu,
    pg:'nvme|nvm'+WORD_SEP+'+express|нвме' },
];

function numberRegex(value) {
  const [whole,fraction=''] = value.split(/[.,]/);
  const normalized = String(Number(whole));
  const decimals = fraction.replace(/0+$/,'');
  return literal(normalized) + (decimals ? '[.,]'+literal(decimals)+'0*' : '([.,]0+)?');
}

export function extractSearchPatterns(query) {
  const patterns = new Set();
  const markers = new Set();
  const capacityHints = [];
  let remainder = String(query ?? '').trim();
  // Avoid transforming a single apparent P/N such as MZ-32GB or ABC_DDR5.
  // A standalone recognized spec (32GB, DDR-5, M.2, etc.) is still normalized.
  if (!/\s/u.test(remainder) && /[-_]/u.test(remainder)
      && !/^(?:ddr|ддр)-?[2-6]$/iu.test(remainder) && !/^m[-.]2$/iu.test(remainder)) {
    return {remainder,patterns:[],markers:[],capacityHints:[]};
  }
  remainder = remainder.replace(UNIT_RULE,(_match,value,unit)=>{
    const found = CAPACITY.find(([,aliases])=>new RegExp('^(?:'+aliases+')$','iu').test(unit));
    if (!found) return _match;
    patterns.add(NUM_LEFT + numberRegex(value) + UNIT_SPACE + '(' + found[1].replace(/\(\?:/g,'(') + ')' + NUM_RIGHT);
    const [whole,fraction='']=value.split(/[.,]/);
    const compact=String(Number(whole));
    const decimals=fraction.replace(/0+$/,'');
    // Every match must contain one listed literal fragment. For decimal
    // amounts, the number itself is sufficient to bound the candidate set.
    capacityHints.push(decimals ? [compact+'.'+decimals,compact+','+decimals]
      : [...UNIT_SEPARATORS.flatMap(sep=>found[2].map(root=>compact+sep+root)), compact+'.0',compact+',0']);
    return ' ';
  });
  for(const rule of ALIAS_RULES) {
    remainder = remainder.replace(rule.query,()=>{patterns.add(word(rule.pg));markers.add(rule.marker);return ' ';});
  }
  remainder = remainder.replace(/(?<![\p{L}\p{N}])(?:ddr|ддр)[\s-]*([2-6])(?![\p{L}\p{N}])/giu,(_match,generation)=>{
    patterns.add(word('(ddr|ддр)[[:space:]-]*'+generation));markers.add('ddr'+generation);return ' ';
  });
  // Only interpret compact M2 as a form factor with explicit storage context,
  // so an Apple M2 processor is not turned into an SSD search.
  const storageContext = markers.has('ssd') || markers.has('nvme') || markers.has('hdd');
  const m2Input = storageContext ? /(?<![\p{L}\p{N}])m[\s.-]*2(?![\p{L}\p{N}])/giu : /(?<![\p{L}\p{N}])m[.\s-]+2(?![\p{L}\p{N}])/giu;
  remainder = remainder.replace(m2Input,()=>{patterns.add(word(storageContext?'m[[:space:].-]*2':'m[[:space:].-]+2'));return ' ';});
  return {remainder:remainder.trim(),patterns:[...patterns],markers:[...markers],capacityHints};
}

export function createNormalizedSearchPlan(query,brands=[],filters={}) {
  const original = createSearchPlan(query,brands,filters);
  if(filters.exactPn) return {...original,semanticPatterns:[]};
  const {remainder,patterns,markers,capacityHints} = extractSearchPatterns(query);
  if(!patterns.length) return {...original,semanticPatterns:[]};
  const plain = createSearchPlan(remainder,brands,filters);
  const priority = createSearchPlan([remainder,...markers].join(' '),brands,filters);
  return {...plain,query:original.query,namePriority:priority.namePriority,tiers:priority.tiers,semanticPatterns:patterns,
    capacityHints:plain.tokens.length===0&&patterns.length===1&&capacityHints.length===1 ? capacityHints[0] : []};
}

export function applyNormalizedTextSearch(req,plan) {
  if(!plan.semanticPatterns?.length) return applySmartTextSearch(req,plan);
  if(plan.tokens.length) req=applySmartTextSearch(req,plan);
  if(plan.capacityHints?.length) req=req.or(plan.capacityHints.flatMap(hint=>["pn","name"].map(field=>`${field}.ilike.${logicValue("*"+hint+"*")}`)).join(","));
  for(const pattern of plan.semanticPatterns) {
    const value=logicValue(pattern);
    req=req.or(`pn.imatch.${value},name.imatch.${value}`);
  }
  return req;
}

export function normalizedRpcArgs(plan,brand,filters,offset,limit) {
  const args=rankedRpcArgs(plan,brand,filters,offset,limit);
  if(!plan.semanticPatterns?.length) return filters.stockWide ? {...args,p_patterns:[],p_hints:[]} : args;
  return {...args,p_exact_pattern:null,p_name_priority:plan.namePriority,p_patterns:plan.semanticPatterns,p_hints:plan.capacityHints||[]};
}
