import {brandKey, canonicalBrand} from './brandCanonical.mjs';

// Display annotation only. The original offer object is deliberately untouched.
export async function loadInferredBrands({rows,signal,lookup,update, onFound=()=>{}, onError=()=>{}}) {
  if(signal.aborted)return;
  const ids=[...new Set(rows.filter(r=>brandKey(r.brand)==='brand'&&/^\d+$/.test(String(r.id??''))).map(r=>String(r.id)))].slice(0,51);
  if(!ids.length)return;
  try {
    const {data,error}=await lookup(ids,signal);
    if(signal.aborted)return;
    if(error)throw error;
    if(!Array.isArray(data))throw new Error('Invalid inferred brand response');
    const allowed=new Set(ids),found={};
    for(const entry of data) {
      const id=String(entry?.offer_id??'');
      if(!allowed.has(id)||typeof entry?.inferred_brand!=='string')continue;
      const label=canonicalBrand(entry.inferred_brand);
      if(label&&label.length<=96&&brandKey(label)!=='brand')found[id]=label;
    }
    if(Object.keys(found).length){
      update(prev=>signal.aborted?prev:{...prev,...found});
      if(!signal.aborted)onFound(Object.values(found),signal);
    }
  }catch(error){if(!signal.aborted)onError(error)}
}
