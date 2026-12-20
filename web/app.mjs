import {STATUS,frequency,dateText,ageDays,resourceCounts,needsReview,changes,filterRows,safeUrl,evidenceCsv,reportText,linkTotals} from './model.mjs?v=watchlist2';
const $=id=>document.getElementById(id);
let manifest,snapshot,selectedId,visible=[],currentIndex=0,showAll=false,renderVersion=0;
const cache=new Map();
const node=(tag,text,className)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(className)e.className=className;return e;};
const append=(parent,...children)=>{parent.append(...children);return parent;};
function link(text,url){const a=node('a',text);const safe=safeUrl(url);if(safe){a.href=safe;a.rel='noopener noreferrer';a.target='_blank';}return a;}
function rawLink(text,file){const a=node('a',text);if(/^\.\/data\/snapshots\/[A-Za-z0-9]+\/[a-z0-9-]+\.json$/.test(file))a.href=file;return a;}
function download(content,name,type='text/plain;charset=utf-8'){const url=URL.createObjectURL(new Blob([content],{type}));const a=node('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function load(index){if(!manifest.captures[index])return null;const c=manifest.captures[index];if(cache.has(c.id))return cache.get(c.id);if(!/^\.\/data\/snapshots\/[A-Za-z0-9]+\/snapshot\.json$/.test(c.file))throw Error('Invalid capture path');const response=await fetch(c.file);if(!response.ok)throw Error(`Capture request failed (${response.status})`);const value=await response.json();if(value.schema_version!==1||!Array.isArray(value.datasets))throw Error('Unsupported capture format');cache.set(c.id,value);return value;}
function threshold(){return Number($('threshold').value);}
function signal(row){
 const c=resourceCounts(row);
 if(row.state==='not_found')return 'Catalogue returned Not Found';
 if(c.unavailable)return c.unavailable+' '+(c.unavailable===1?'URL':'URLs')+' not found';
 if(threshold()&&ageDays(row.metadata_modified,snapshot.captured_at)>threshold())return 'Metadata exceeds your age threshold';
 const uncertain=(c.blocked||0)+(c.inconclusive||0);
 if(uncertain)return uncertain+(uncertain===1?' check':' checks')+' inconclusive';
 if(!c.reachable)return 'No URLs checked';
 return c.reachable+(c.reachable===1?' checked URL reachable':' checked URLs reachable');
}
const narrowScreen=matchMedia('(max-width:780px)');
narrowScreen.addEventListener('change',()=>{
 if(snapshot && Object.keys(historyIndex).length)renderTrend();
});
function renderTrend(){
 const chart=$('trend');
 chart.replaceChildren();
 const count=narrowScreen.matches?5:9;
 const start=Math.max(0,Math.min(currentIndex-Math.floor(count/2),manifest.captures.length-count));
 // Show the oldest capture on the left. Each light is one sampled URL.
 const shown=manifest.captures.slice(start,start+count).map((capture,offset)=>[start+offset,capture]).reverse();
 for(const [i,capture] of shown){
   const {reached,checked}=linkTotals(historyIndex,capture.id);
   const b=node('button');
   b.type='button';
   b.dataset.capture=i;
   b.setAttribute('aria-pressed',String(i===currentIndex));
   b.setAttribute('aria-label',dateText(capture.captured_at)+' · '+reached+' of '+checked+' checked URLs reached');
   b.title=b.getAttribute('aria-label');
   const instant=new Date(capture.captured_at);
   const date=instant.toLocaleDateString('en-CA',{month:'short',timeZone:'UTC'}).slice(0,3)+' '+instant.getUTCDate();
   const stamp=node('span',date,'when');
   stamp.append(node('small',capture.captured_at.slice(11,16)));
   const track=node('span',undefined,'track');
   track.setAttribute('aria-hidden','true');
   for(let n=0;n<checked;n++)track.append(node('span',undefined,n<reached?'on':'other'));
   const total=node('strong',checked?String(reached):'—');
   if(checked)total.append(node('small','/'+checked));
   append(b,stamp,track,total);
   b.onclick=async()=>{
     if(i===currentIndex&&$('capture').value===String(i))return;
     $('capture').value=String(i);
     await chooseCapture(i);
     if(document.activeElement===document.body||document.activeElement===b){
       chart.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
     }
   };
   chart.append(b);
 }
 $('chart-note').textContent='Choose a date. Each light represents one URL.';
}
function renderList(){
 const q=$('search').value.trim();
 $('active-query').hidden=!q;
 $('clear-query').textContent='Clear search “'+q+'” ×';
 visible=filterRows(snapshot.datasets,{query:q,theme:$('theme').value,state:$('state').value,asOf:snapshot.captured_at,threshold:threshold()});
 if(!visible.some(r=>r.id===selectedId))selectedId=visible[0]?.id;
 const list=$('dataset-list');
 list.replaceChildren();
 for(const row of visible){
   const b=node('button',undefined,'dataset-button');
   b.type='button';b.setAttribute('aria-pressed',String(row.id===selectedId));
   b.setAttribute('aria-controls','detail');
   const counts=resourceCounts(row);
   const color=needsReview(row,snapshot.captured_at,threshold())?' warning':(counts.blocked||counts.inconclusive?' caution':'');
   append(b,node('span',row.label,'name'),node('span',row.theme+' · '+frequency(row.frequency),'meta'),node('span',signal(row),'signal'+color));
   b.addEventListener('click',()=>{
     selectedId=row.id;showAll=false;
     for(const button of list.children)button.setAttribute('aria-pressed',String(button===b));
     renderDetail();
     const panel=$('detail');
     if(matchMedia('(max-width:780px)').matches)panel.focus({preventScroll:true});
     if(panel.getBoundingClientRect().top<0||panel.getBoundingClientRect().top>innerHeight*.55)panel.scrollIntoView({block:'start'});
   });
   list.append(b);
 }
 $('status').textContent=visible.length+' of '+snapshot.datasets.length+' datasets · observed '+dateText(snapshot.captured_at);
 $('empty').hidden=visible.length>0;
 $('export-csv').disabled=!visible.length;
}
function refreshFilters(){
 if(!snapshot)return;
 showAll=false;
 renderList();renderDetail();
}
$('reset').onclick=()=>{
 for(const id of ['search','theme','state'])$(id).value='';
 $('threshold').value='0';refreshFilters();
};
$('clear-query').onclick=()=>{
 $('search').value='';refreshFilters();$('theme').focus({preventScroll:true});
};
$('find').onsubmit=e=>{
 e.preventDefault();
 $('watchlist').focus({preventScroll:true});$('watchlist').scrollIntoView();
};
function pair(label,value){return append(node('div'),node('dt',label),node('dd',value));}
async function renderDetail(){const version=++renderVersion;const row=snapshot.datasets.find(r=>r.id===selectedId),detail=$('detail');detail.replaceChildren();if(!row){detail.append(node('p','Choose a different filter to inspect a dataset.'));return;}
 const back=node('a','↑ Back to watchlist','return');
 back.href='#watchlist';detail.append(back);
 append(detail,node('p',row.theme.toUpperCase(),'eyebrow'),node('h3',row.title||row.label),node('p',row.publisher||'Publisher not supplied','publisher'),node('p',row.id,'record-id'));
 const info=historyIndex[row.id];
 if(info){
   const nav=node('p',undefined,'connections');
   append(nav,Object.assign(node('a','Full download history'),{href:'./'+info.path}),' · ',link(info.action,info.tool));
   detail.append(node('p',info.role+' · '+info.note),nav);
 }
 const permalink=node('a','Link to this check');
 permalink.href='?dataset='+encodeURIComponent(row.id)+'&capture='+manifest.captures[currentIndex].id+'#detail';
 detail.append(permalink);
 const actions=node('div',undefined,'actions');append(actions,link('Official record',row.source_url),rawLink('Raw metadata',row.raw_file));const evidence=node('button','Save evidence note');evidence.id='save-evidence';evidence.type='button';evidence.disabled=true;actions.append(evidence);detail.append(actions);
 detail.append(node('p',signal(row)+'. '+(row.state==='present'?'Source metadata and resource responses are assessed separately.':'Only a successful CKAN Not Found response produces this flag.'),'lead-status'));
 const age=ageDays(row.metadata_modified,snapshot.captured_at),grid=node('dl',undefined,'record-grid');append(grid,pair('Portal metadata modified',dateText(row.metadata_modified)),pair('Publisher modification date',dateText(row.dataset_modified)),pair('Declared frequency',frequency(row.frequency)),pair('Metadata age at capture',age===null?'Not available':`${age.toLocaleString()} days${threshold()?` · your threshold: ${threshold()} days`: ' · no threshold set'}`));detail.append(grid);
 detail.append(node('h4','Resource observations'));const counts=resourceCounts(row),checked=(row.resources||[]).filter(r=>r.check?.status!=='not_checked');detail.append(node('p',`${checked.length} of ${row.resources.length} resource URLs checked. No file contents downloaded or validated.`,'publisher'));
 const resources=node('div',undefined,'resource-list');for(const resource of (showAll?row.resources:checked)){const box=node('div',undefined,'resource'),head=node('div',undefined,'resource-head'),status=resource.check?.status||'not_checked';append(head,node('span',`${resource.format||'LINK'} / ${resource.name||resource.id}`,'resource-title'),node('span',STATUS[status],`badge ${status}`));append(box,head,link(resource.url,resource.url));if(resource.check?.checked_at)box.append(node('small',`${resource.check.method} · ${resource.check.http_status?'HTTP '+resource.check.http_status+' · ':''}${dateText(resource.check.checked_at)}`));if(resource.check?.detail)box.append(node('small',resource.check.detail));resources.append(box);}detail.append(resources);
 if((counts.not_checked||0)>0){const toggle=node('button',showAll?'Show sampled URLs only':`Show all ${row.resources.length} resource URLs`);toggle.id='toggle-resources';toggle.type='button';toggle.addEventListener('click',()=>{showAll=!showAll;renderDetail();});detail.append(toggle);}
 detail.append(node('h4','Observation timeline'));const timeline=node('ol',undefined,'timeline');detail.append(timeline);const loading=node('li','Loading retained observations…');timeline.append(loading);const current=snapshot,index=currentIndex;
 try{const captures=await Promise.all(Array.from({length:Math.min(7,manifest.captures.length-index)},(_,i)=>load(index+i)));if(version!==renderVersion)return;timeline.replaceChildren();for(let i=0;i<Math.min(6,captures.length);i++){const snap=captures[i],item=snap.datasets.find(r=>r.id===row.id);if(!item)continue;const prior=captures[i+1]?.datasets.find(r=>r.id===row.id);const eventList=changes(prior,item);const li=node('li');li.append(node('time',dateText(snap.captured_at)));if(!prior){li.append(node('p','No matching record in the preceding capture.'));}else if(!eventList.length){li.append(node('p','No compared metadata, resource URLs or check classifications changed.'));}else{for(const event of eventList){li.append(node('p',event.text));if(event.before)li.append(node('p',`Previous URL: ${event.before}`));if(event.after)li.append(node('p',`Observed URL: ${event.after}`));}}timeline.append(li);}if(manifest.captures.length-index>6)detail.append(node('p','Showing six observations up to this capture. Use the dated capture selector for older records.','publisher'));
 const diff=changes(captures[1]?.datasets.find(r=>r.id===row.id),row);evidence.disabled=false;evidence.onclick=()=>download(reportText(row,current,diff,threshold()),`govdatagaps-${row.id}-${current.captured_at.slice(0,10)}.txt`);
 }catch(error){loading.textContent='Earlier history could not be loaded. The selected capture is still available.';evidence.disabled=false;evidence.onclick=()=>download(reportText(row,current,[{text:'Previous capture could not be loaded; no comparison available.'}],threshold()),`govdatagaps-${row.id}.txt`);}
}
let historyIndex={},captureRequest=0;
function showBoard(){
 const panel=$('overview');
 panel.replaceChildren();
 if(!snapshot || !Object.keys(historyIndex).length)return;
 renderTrend();
 const observations=snapshot.datasets.map(row=>{
   const info=historyIndex[row.id];
   const item=info?.entries.find(e=>e.id===manifest.captures[currentIndex].id);
   return {row,info,item};
 }).filter(x=>x.item);
 const flagged=({item})=>!['Reached','Untested'].includes(item.state);
 const changed=x=>x.item.events.length>0;
 const count=fn=>observations.filter(fn).length;
 append(panel,node('h2','Which downloads need a look?'),
   node('p',count(flagged)+' datasets with a missing or uncertain response · '+count(changed)+' with changes since the preceding check. Selecting a row clears the watchlist search, subject and observation filters.'),
   node('p','Bars show the fraction of sampled URLs reached. Dots show up to eight checks, oldest first. A streak describes the dataset’s overall result. Sampled files can change. Blue means all sampled links responded, orange means uncertain, red means missing and grey means untested.','publisher'));
 const choices=node('div',undefined,'scope-buttons');
 const groupButtons=[];
 for(const role of ['All records','CoolCode source','Related topic']){
   const matches=role==='All records'?observations:observations.filter(x=>x.info.role===role);
   const b=node('button',role+' ('+matches.length+')');
   b.type='button';b.setAttribute('aria-pressed',String(role==='All records'));
   b.onclick=()=>{
     for(const button of groupButtons)button.setAttribute('aria-pressed',String(button===b));
     for(const row of panel.querySelectorAll('.overview-row'))row.hidden=role!=='All records'&&row.dataset.role!==role;
   };
   groupButtons.push(b);choices.append(b);
 }
 panel.append(choices);
 const cols=node('div',undefined,'columns');
 for(const text of ['Dataset','Reached / sampled','Recent checks','Change since last check'])cols.append(node('span',text));
 panel.append(cols);
 observations.sort((a,b)=>Number(flagged(b))-Number(flagged(a))||Number(changed(b))-Number(changed(a)));
 for(const {row,info,item} of observations){
   const button=node('button',undefined,'overview-row');
   button.type='button';
   const marks=node('span',undefined,'marks');
   const history=info.entries.filter(e=>e.date<=item.date).slice(0,8).reverse();
   for(const e of history){
     const dot=node('span','●',e.state==='Reached'?'ok':e.state==='Unclear'?'uncertain':e.state==='Untested'?'unchecked':'missing');
     dot.title=e.date+' · '+e.state+' · '+e.ratio;
     dot.setAttribute('aria-label',dot.title);
     dot.setAttribute('role','img');
     marks.append(dot);
   }
   const [n,total]=item.ratio.split('/').map(Number);
   const measure=node('span',item.state+' · '+item.ratio);
   const run=history.slice().reverse().findIndex(e=>e.state!==item.state);
   const repeats=run===-1?history.length:run;
   if(flagged({item}) && repeats>1)measure.append(node('small',' · '+repeats+' checks in a row'));
   if(total){const meter=node('progress');meter.max=total;meter.value=n;meter.setAttribute('aria-label','Sampled links reached');measure.append(meter);}
   button.dataset.role=info.role;
   const label=node('strong',row.label);
   label.append(node('small',info.role));
   append(button,label,measure,marks,node('span',[flagged({item})?item.codes:'',item.events.join(' · ')||(!item.compared?'First or unpaired check':'No tracked change')].filter(Boolean).join(' · ')));
   button.onclick=()=>{
     for(const id of ['search','theme','state'])$(id).value='';
     selectedId=row.id;showAll=false;renderList();renderDetail();
     $('detail').focus();$('detail').scrollIntoView({block:'start'});
   };
   panel.append(button);
 }
}

async function chooseCapture(index){const ticket=++captureRequest;$('status').textContent='Loading selected capture…';try{const data=await load(index);if(ticket!==captureRequest)return;currentIndex=index;snapshot=data;const total=snapshot.datasets.reduce((a,r)=>{for(const [s,n]of Object.entries(resourceCounts(r)))a[s]=(a[s]||0)+n;return a;},{});$('metric-records').textContent=snapshot.datasets.length;$('metric-checked').textContent=Object.entries(total).filter(([s])=>s!=='not_checked').reduce((n,[,v])=>n+v,0);$('metric-unavailable').textContent=total.unavailable||0;$('metric-history').textContent=manifest.captures.length;$('capture-date').textContent=dateText(snapshot.captured_at);$('baseline-note').textContent=manifest.captures.length===1?'Baseline established. This first capture preserves what was observed; changes will appear after the next successful weekly collection.':`Comparisons use consecutive retained captures. ${manifest.captures.length} observations are available. A missing file response is not proof of permanent deletion.`;const old=$('theme').value;$('theme').replaceChildren(new Option('All subjects',''));[...new Set(snapshot.datasets.map(r=>r.theme))].sort().forEach(t=>$('theme').append(new Option(t,t)));$('theme').value=old;showAll=false;showBoard();renderList();renderDetail();}catch(error){if(ticket!==captureRequest)return;$('capture').value=String(currentIndex);$('status').textContent=`Unable to load data: ${error.message}. Try reloading or open the source repository.`;}}
for(const id of ['search','theme','state','threshold'])$(id).addEventListener(id==='search'?'input':'change',refreshFilters);
$('capture').addEventListener('change',()=>chooseCapture(Number($('capture').value)));
$('export-csv').addEventListener('click',()=>download(evidenceCsv(visible,snapshot.captured_at,threshold()),`govdatagaps-${snapshot.captured_at.slice(0,10)}.csv`,'text/csv;charset=utf-8'));
try{const response=await fetch('./data/manifest.json');if(!response.ok)throw Error(`Manifest request failed (${response.status})`);manifest=await response.json();if(!manifest.captures?.length)throw Error('No validated captures available');manifest.captures.forEach((c,i)=>$('capture').append(new Option(dateText(c.captured_at),String(i))));const query=new URLSearchParams(location.search);
selectedId=query.get('dataset');
const index=Math.max(0,manifest.captures.findIndex(c=>c.id===query.get('capture')));
$('capture').value=String(index);
await chooseCapture(index);
if(location.hash==='#detail')$('detail').focus();
try{
 const r=await fetch('./data/history.json');
 if(!r.ok)throw Error('Missing index');
 historyIndex=await r.json();showBoard();if(snapshot)renderDetail();if(location.hash==='#detail')$('detail').scrollIntoView();
 else if(['#overview','#watchlist','#method'].includes(location.hash))$(location.hash.slice(1)).scrollIntoView();
}catch{$('overview').textContent='The comparison overview could not load. Individual checks are available in the watchlist.';$('chart-note').textContent='Download history is unavailable.'}}catch(error){$('status').textContent=`Data could not be loaded: ${error.message}. Open the source repository for retained files.`;$('baseline-note').textContent='Saved data is unavailable in this view.';$('capture-date').textContent='Capture unavailable';}
