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

test("recognizes four supplier quote markers through the XLSX parser without losing products",async()=>{
  const workbook=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([
    ["PN","Name","Stock","Price","USD"],
    ["302NT93094_TechPack","Fuser","*","По запросу",""],
    ["MG09SCA16TE_Q","HDD","много","Уточните у менеджера","Уточните у менеджера"],
    ["AQ- N3000-24P4Y2Q","Switch","1","","Договорная"],
    ["4Y37A09728 / 03LC344w/oBBU","RAID","16","Call",""],
    ["numeric","Normal","2","1 234,50",10]
  ]),"Price");
  const buffer=XLSX.write(workbook,{bookType:"xlsx",type:"array"});
  const cfg={...rule,price_usd_column:"USD",skip_empty_price:true};
  const parsed=await parseSourceFile({name:"sample.xlsx",arrayBuffer:async()=>buffer},cfg);
  const {valid,skipped,quoteRows}=validateRows(normalizeRowsByRule(parsed.rows,cfg,[]));
  assert.equal(valid.length,5);
  assert.equal(skipped,0);
  assert.equal(quoteRows,4);
  assert.deepEqual(valid.map(r=>[r.price_rub,r.price_usd]),[
    ["По запросу",""],["По запросу","По запросу"],["","По запросу"],["По запросу",""],["1234.50","10"]
  ]);
  assert.throws(()=>validateRows([{pn:"A",price_rub:"По запросу"}]),/положительной цены/);
  assert.throws(()=>validateRows([{pn:"A",price_rub:"42"},{pn:"B",price_rub:"10? по запросу"}]),/Некорректная цена/);
});
