import test from 'node:test';
import assert from 'node:assert/strict';
import {quantityPresentation,quantityTitle} from '../lib/quantityDisplay.mjs';
import {isAvailable,applyQuickFilters,EMPTY_FILTERS} from '../lib/searchFilters.mjs';

test('supplier qualitative labels use the approved visual scale without approximation sign or fake confirmed status',()=>{
 for(const [raw,label] of [['*','1+'],['+','1+'],['Мало','2+'],['**','5+'],['++','5+'],['Средне','5+'],['***','10+'],['+++','10+'],['Много','10+'],['****','20+'],['  МНОГО  ','10+']]){
  const r=quantityPresentation(raw);assert.equal(r.label,label);assert.equal(r.estimated,true);assert.equal(r.tone,'estimated');assert.match(r.hint,/не подтверждённое количество/);assert.equal(isAvailable(raw),false);
 }
 assert.equal(quantityPresentation('Есть').label,'1+');assert.equal(quantityPresentation('Есть').tone,'available');
 assert.match(quantityTitle('+++',true),/Исходное значение: \+\+\+/);assert.doesNotMatch(quantityTitle('+++',false),/Исходное значение/);
});
test('exact quantities, lower and upper bounds remain coherent and input is not modified',()=>{
 for(const [raw,label] of [['13','13'],['1 006','1006'],['0005','5'],['0,50','0,5'],['>50','50+'],['>100','100+'],['100+','100+'],['<10','<10'],['5*','5*'],['≥ 1','1+']]){const r=quantityPresentation(raw);assert.equal(r.label,label);assert.equal(r.estimated,false);}
 assert.equal(quantityPresentation('<10').tone,'unknown');assert.equal(quantityPresentation('0').tone,'unavailable');
});
test('unavailable, preorder, reserve and transit never become synthetic available quantities',()=>{
 for(const [raw,label,tone] of [['В резерве','Резерв','reserved'],['Резерв','Резерв','reserved'],['Предзаказ','Под заказ','transit'],['Под заказ','Под заказ','transit'],['Транзит','Транзит','transit'],['В пути','Транзит','transit'],['Нет в наличии','Нет','unavailable'],['','Уточнить','unknown'],[null,'Уточнить','unknown'],['???','Уточнить','unknown'],['-1','Уточнить','unknown'],['Call','Уточнить','unknown'],['Уточните у менеджера','Уточнить','unknown']]){const r=quantityPresentation(raw);assert.equal(r.label,label);assert.equal(r.tone,tone);assert.equal(r.estimated,false);}
});
