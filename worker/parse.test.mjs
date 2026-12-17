import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { parseSourceFile, normalizeRowsByRule } from "./parse.mjs";
import { validateRows, needsReview } from "./validation.mjs";
const rule = {header_row:1,data_start_row:2,pn_column:"PN",name_column:"Name",qty_column:"Stock",brand_mode:"fixed",brand_fixed:"LG",price_currency:"rub",price_column:"Price",trim_values:true,replace_comma_in_price:true,skip_empty_pn:true,qty_trim_zero_decimals:true};
test("CSV: preserves supplier rules and normalizes prices and stocks", async () => {
  const parsed=await parseSourceFile({name:"sample.csv",text:async()=> 'PN;Name;Stock;Price\nA-1;Monitor;больше 5;1 234,50\n;Empty;0;0'},rule);
  const rows=normalizeRowsByRule(parsed.rows,rule,[]);
  assert.deepEqual(rows,[{brand:"LG",pn:"A-1",name:"Monitor",qty:">5",price_rub:"1234.50",price_usd:""}]);
  assert.equal(validateRows(rows).valid.length,1);
});
test("XLSX uses the configured sheet/header row and column index", async()=>{
  const workbook=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([["ignore"]]),"Other");
  XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([["title"],["metadata"],["Article","Description","Price"],["X-5","Server",100]]),"Actual");
  const buffer=XLSX.write(workbook,{bookType:"xlsx",type:"array"});
  const cfg={...rule,sheet_name:"Actual",header_row:3,data_start_row:4,pn_column_index:1,name_column:"Description",qty_mode:"fixed",qty_fixed:"транзит"};
  const parsed=await parseSourceFile({name:"sample.xlsx",arrayBuffer:async()=>buffer},cfg);
  assert.equal(normalizeRowsByRule(parsed.rows,cfg,[])[0].qty,"транзит");
  await assert.rejects(()=>parseSourceFile({name:"sample.xlsx",arrayBuffer:async()=>buffer},{...cfg,sheet_name:"Missing"}),/лист не найден/);
});
test("aliases, invalid prices, empty input and reduced price lists",()=>{
  const cfg={...rule,pn_column:"Not here"};
  const rows=normalizeRowsByRule([{Article:"P",Name:"Name",Stock:"2",Price:"10"}],cfg,[{field_name:"pn",source_header:"Article"}]);
  assert.equal(rows[0].pn,"P");
  assert.throws(()=>validateRows([{pn:"P",price_rub:"invalid"}]),/Некорректная цена/);
  assert.throws(()=>validateRows([]),/Нет строк/);
  assert.throws(()=>validateRows([{pn:"P",price_rub:"0"}]),/положительной цены/);
  assert.equal(needsReview(100,49,false),true);
  assert.equal(needsReview(100,49,true),false);
  assert.equal(needsReview(100,50,false),false);
});
