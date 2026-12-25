import { normalizedRpcArgs } from './normalizedSearch.mjs';

export function groupedRpcArgs(plan,brand,filters,offset,limit,key=null) {
  const args=normalizedRpcArgs(plan,brand,filters,offset,limit);
  return {...args,p_patterns:args.p_patterns||[],p_hints:args.p_hints||[],p_group_key:key};
}

export function unwrapGroupedOffers(data) {
  if(!Array.isArray(data)) throw Error('Invalid grouped search response');
  return data.map(item=>{
    const n=Number(item?.offer_count);
    if(!item?.offer || item.offer.id==null || typeof item.group_key!=='string' || !Number.isSafeInteger(n) || n<1) throw Error('Invalid grouped offer');
    return {...item.offer, group_key:item.group_key, offer_count:n};
  });
}

// The parent already shows the selected offer; keep it out of expanded rows.
// A duplicate coming from an overlapping live page is not inserted twice.
export function mergeGroupDetails(previous,incoming,parentId) {
  const seen=new Set([String(parentId)]);
  return [...previous,...incoming].filter(r=>{
    const id=String(r.id);
    if(seen.has(id)) return false;
    seen.add(id);return true;
  });
}
