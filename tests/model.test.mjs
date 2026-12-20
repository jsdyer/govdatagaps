import test from 'node:test';
import assert from 'node:assert/strict';
import {changes,needsReview,filterRows,evidenceCsv,safeUrl,ageDays,resourceCounts,reportText,linkTotals} from '../web/model.mjs';
const row={id:'a',state:'present',title:'Contracts',label:'Contracts',theme:'Spending',publisher:'Treasury Board',metadata_modified:'2026-01-01T00:00:00',frequency:'P3M',source_url:'https://open.canada.ca/data/en/dataset/a',resources:[{id:'r',name:'File',url:'https://example.com/data.csv',check:{status:'reachable',http_status:200,checked_at:'2026-11-23T00:00:00Z'}}]};
const at='2026-11-23T00:00:00Z';
test('first actual observation is a baseline, never a list of new or missing resources',()=>{assert.equal(changes(undefined,row)[0].kind,'baseline');assert.equal(changes(row,structuredClone(row)).length,0);});
test('ambiguous identities suppress file comparisons in either capture and preserve metadata changes',()=>{
 const file=row.resources[0];
 for(const resources of [undefined,[{}],[{id:' '}],[{id:null}],[file,{...file,url:'https://example.com/another.csv'}]]){
  const invalid={...row,resources,title:'Edited'};
  for(const diff of [changes(invalid,row),changes(row,invalid)]){
   assert.deepEqual(diff.map(d=>d.kind),['metadata','unmatched']);
   assert.match(diff[1].text,/could not be compared/);
  }
 }
});
test('export row order and _id cannot change the matched file',()=>{
 const a={...row.resources[0],_id:1}, b={id:'s',url:'https://example.com/second.csv',_id:2};
 assert.deepEqual(changes({...row,resources:[a,b]},{...row,resources:[{...b,_id:1},{...a,_id:2}]}),[]);
});
test('catalogue Not Found is distinct from a confirmed deletion',()=>{const missing={...row,state:'not_found',resources:[]};const diff=changes(row,missing);assert.equal(diff[0].kind,'missing');assert.match(diff[0].text,/does not establish why/);assert.equal(changes(missing,row)[0].kind,'returned');});
test('blocked checks do not count as missing files; optional age is analyst supplied',()=>{const blocked={...row,resources:[{check:{status:'blocked'}}]};assert.equal(needsReview(blocked,at,0),false);assert.equal(needsReview(blocked,at,90),true);assert.equal(needsReview({...row,resources:[{check:{status:'unavailable'}}]},at),true);});
test('changes track removed resource metadata and changed URLs without claiming body differences',()=>{const next=structuredClone(row);next.resources[0].url='https://example.com/new.csv';assert.equal(changes(row,next)[0].before,row.resources[0].url);const removed=changes(row,{...row,resources:[]});assert.match(removed[0].text,/File deletion has not been established/);});
test('unchecked and newly checked resources do not manufacture availability changes',()=>{const old=structuredClone(row);old.resources[0].check.status='not_checked';assert.deepEqual(changes(old,row),[]);});
test('filters combine institution search, theme and response states',()=>{assert.equal(filterRows([row],{query:'treasury',theme:'Spending',state:'reachable'}).length,1);assert.equal(filterRows([row],{query:'does not exist'}).length,0);assert.equal(filterRows([row],{state:'missing'}).length,0);assert.equal(resourceCounts(row).reachable,1);});
test('spreadsheet exports quote embedded lines and neutralize formulas',()=>{const csv=evidenceCsv([{...row,title:'=HYPERLINK("bad")'}],at);assert.match(csv,/"'=HYPERLINK\(""bad""\)"/);assert.match(csv,/"reachable","200"/);assert.match(csv,/capture_utc/);});
test('unsafe source links are not made clickable',()=>{assert.equal(safeUrl('javascript:alert(1)'),null);assert.equal(safeUrl('https://user:secret@example.com'),null);assert.equal(safeUrl('https://open.canada.ca/'),'https://open.canada.ca/');});
test('age follows capture date rather than today and missing timestamps stay unknown',()=>{assert.equal(ageDays('2026-11-01T00:00:00',at),22);assert.equal(ageDays(null,at),null);assert.equal(ageDays('not a date',at),null);});
test('evidence note carries observed time and limits',()=>{const report=reportText(row,{captured_at:at},changes(undefined,row));assert.match(report,/2026-11-23T00:00:00Z/);assert.match(report,/not a whole-of-government audit/);assert.match(report,/First observation/);});

test('capture bars count individual tested URLs including partially reachable datasets',()=>{
 const records={
   a:{entries:[{id:'current',ratio:'1/2'},{id:'prior',ratio:'0/1'}]},
   b:{entries:[{id:'current',ratio:'0/0'}]},
   c:{entries:[{id:'current',ratio:'2/2'}]},
   d:{entries:[{id:'prior',ratio:'2/2'}]}
 };
 assert.deepEqual(linkTotals(records,'current'),{reached:3,checked:4});
 assert.deepEqual(linkTotals(records,'prior'),{reached:2,checked:3});
});
