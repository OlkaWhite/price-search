import {brandFilterPattern} from './brandCanonical.mjs';
import {normalizedRpcArgs} from './normalizedSearch.mjs';
export function brandSearchArgs(plan,brand,filters,offset,limit) {
 if(brand==='ALL')throw new Error('Brand required');
 const args=normalizedRpcArgs(plan,brand,filters,offset,limit);
 return {...args,p_brand:brandFilterPattern(brand),p_patterns:args.p_patterns||[],p_hints:args.p_hints||[],p_include_conditional:!!filters.stockWide};
}
export function brandedGroupedArgs(plan,brand,filters,offset,limit,key=null) {
 return {...brandSearchArgs(plan,brand,filters,offset,limit),p_group_key:key};
}
