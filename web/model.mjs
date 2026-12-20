export const STATUS = {reachable:'Reachable', unavailable:'HTTP 404 / 410', blocked:'Blocked / rate limited', inconclusive:'Inconclusive', not_checked:'Not checked'};
export const FREQUENCY = {P1D:'Daily',P1W:'Weekly',P1M:'Monthly',P3M:'Quarterly',P6M:'Every six months',P1Y:'Yearly',continual:'Continual',as_needed:'As needed',not_planned:'No update planned',unknown:'Not specified',irregular:'Irregular'};
export function frequency(value){return FREQUENCY[value]||value||'Not specified';}
export function dateText(value){if(!value)return 'Not supplied';const d=new Date(value.endsWith('Z')||/[+-]\d\d:\d\d$/.test(value)?value:`${value}Z`);return Number.isNaN(d.getTime())?String(value):d.toLocaleString('en-CA',{timeZone:'UTC',year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})+' UTC';}
export function ageDays(modified,asOf){if(!modified)return null;const n=Date.parse(modified.endsWith('Z')?modified:modified+'Z'),t=Date.parse(asOf);return Number.isFinite(n)&&Number.isFinite(t)?Math.max(0,Math.floor((t-n)/86400000)):null;}
export function resourceCounts(row){return (row.resources||[]).reduce((a,r)=>{const s=r.check?.status||'not_checked';a[s]=(a[s]||0)+1;return a;},{});}
export function needsReview(row,asOf,threshold=0){const c=resourceCounts(row);return row.state==='not_found'||Boolean(c.unavailable)||(threshold>0 && ageDays(row.metadata_modified,asOf)>threshold);}
function resourceIndex(resources){
 if(!Array.isArray(resources))return null;
 const byId=new Map();
 for(const resource of resources){
  const id=resource?.id;
  if(typeof id!=='string'||!id||id.trim()!==id||byId.has(id))return null;
  byId.set(id,resource);
 }
 return byId;
}
export function changes(previous,current){
 if(!previous)return [{kind:'baseline',text:'First observation or no matching record in the preceding capture.'}];
 if(previous.state==='present'&&current.state==='not_found')return [{kind:'missing',text:'CKAN returned an explicit Not Found response for this previously observed record. This does not establish why it is unavailable.'}];
 if(previous.state==='not_found'&&current.state==='present')return [{kind:'returned',text:'Record is available again in the catalogue.'}];
 if(current.state!=='present')return [];
 const out=[];
 for(const [key,label] of [['title','Title'],['publisher','Publisher'],['metadata_modified','Portal metadata timestamp'],['dataset_modified','Publisher modification date'],['frequency','Declared update frequency'],['license','Licence']])if((previous[key]||'')!==(current[key]||''))out.push({kind:'metadata',text:`${label}: ${previous[key]||'not supplied'} → ${current[key]||'not supplied'}`});
 const before=resourceIndex(previous.resources),after=resourceIndex(current.resources);
 if(!before||!after)return [...out,{kind:'unmatched',text:'File changes could not be compared. A resource list is missing or its file IDs are missing, invalid or repeated.'}];
 for(const [id,r] of after){const old=before.get(id);if(!old)out.push({kind:'resource',text:`Resource added to metadata: ${r.name||id}`});else{if(old.url!==r.url)out.push({kind:'resource',text:`Resource URL changed: ${r.name||id}`,before:old.url,after:r.url});const a=old.check?.status,b=r.check?.status;if(old.url===r.url&&a&&b&&a!==b&&a!=='not_checked'&&b!=='not_checked')out.push({kind:'availability',text:`Resource response changed: ${r.name||id} — ${STATUS[a]} → ${STATUS[b]}`});}}
 for(const [id,r] of before)if(!after.has(id))out.push({kind:'resource',text:`Resource no longer listed in metadata: ${r.name||id}. File deletion has not been established.`});
 return out;
}
export function filterRows(rows,{query='',theme='',state='',asOf,threshold=0}={}){return rows.filter(r=>{const c=resourceCounts(r);return (!query||[r.title,r.label,r.publisher,r.id,r.theme].join(' ').toLowerCase().includes(query.toLowerCase()))&&(!theme||r.theme===theme)&&(!state||(state==='review'&&needsReview(r,asOf,threshold))||(state==='blocked'&&(c.blocked||c.inconclusive))||(state==='reachable'&&c.reachable)||(state==='missing'&&r.state==='not_found'));});}
export function safeUrl(value){try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
export function csvCell(v){const text=String(v??'');return '"'+(/^[=+@\-\t\r]/.test(text)?"'"+text:text).replaceAll('"','""')+'"';}
export function evidenceCsv(rows,capturedAt,threshold=0){const fields=['capture_utc','dataset_id','title','publisher','catalogue_state','metadata_modified','declared_frequency','source_url','resource_id','resource_url','check_state','http_status','checked_at','analyst_metadata_age_threshold_days'];const values=rows.flatMap(r=>(r.resources.length?r.resources:[{}]).map(x=>[capturedAt,r.id,r.title||r.label,r.publisher,r.state,r.metadata_modified,r.frequency,r.source_url,x.id,x.url,x.check?.status||'not_checked',x.check?.http_status,x.check?.checked_at,threshold||'not set']));return [fields,...values].map(row=>row.map(csvCell).join(',')).join('\r\n');}
export function reportText(row,snapshot,history,threshold=0){const c=resourceCounts(row);return `Government Data Gap Detector — observation record\n\nDataset: ${row.title||row.label}\nPublisher: ${row.publisher||'Not supplied'}\nRecord ID: ${row.id}\nCatalogue: ${row.source_url}\nObserved: ${snapshot.captured_at}\nCatalogue response: ${row.state}\nPortal metadata modified: ${row.metadata_modified||'Not supplied'}\nPublisher modification date: ${row.dataset_modified||'Not supplied'}\nDeclared frequency: ${frequency(row.frequency)}\nAnalyst metadata-age review threshold: ${threshold?threshold+' days (not a publisher deadline)':'not set'}\nSource SHA-256: ${row.source_sha256}\n\nResource observations\n${row.resources.map(r=>`${r.name||r.id}\n${r.url}\n${STATUS[r.check?.status||'not_checked']}${r.check?.http_status?' — HTTP '+r.check.http_status:''}${r.check?.checked_at?' at '+r.check.checked_at:''}`).join('\n\n')}\n\nChanges against previous capture\n${history.length?history.map(e=>e.text).join('\n'):'No compared fields changed.'}\n\nInterpretation\nThis is a curated sample, not a whole-of-government audit. A reachable URL does not establish that its file is current or usable. Blocking or network errors are inconclusive. Metadata dates are not publication guarantees. These observations can support a request for update schedules, resource-maintenance records or explanations; they do not establish noncompliance.\n`}

// Count URLs in one retained sample. Partial responses still contribute the
// links reached, and untested records (0/0) contribute no observations.
export function linkTotals(index,id){
 let reached=0,checked=0;
 for(const info of Object.values(index)){
   const entry=info.entries.find(e=>e.id===id);
   if(!entry)continue;
   const [n,total]=entry.ratio.split('/').map(Number);
   reached+=n;
   checked+=total;
 }
 return {reached,checked};
}
