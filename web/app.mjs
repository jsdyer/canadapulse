import {isLanguageProject,isCountryArticle,articleURL,articleKey,topicMetrics,countryRows,rankedChanges,reportSteps,topicRows,csv,sparkSegments} from './model.mjs';
import {validateManifest,neededMonths,archiveSnapshot} from './archive.mjs';
const $=s=>document.querySelector(s), NS='coolcode:canadapulse:followed';
const state={mode:'country',snapshot:null,latest:null,activeDate:null,archiveManifest:null,archiveCache:new Map(),historyRequest:0,rows:[],limit:24,saved:new Set()};
let linkedRanking = null;
try {const saved=JSON.parse(localStorage.getItem(NS)||'[]');if(Array.isArray(saved))state.saved=new Set(saved.filter(x=>typeof x==='string').slice(0,300));}catch{}
const number=n=>Math.round(n).toLocaleString();
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
function option(value,label){const o=el('option',label);o.value=value;return o;}
function showFollowed(){const box=$('#followed-links');box.replaceChildren();for(const key of state.saved){const split=key.indexOf('|'),project=key.slice(0,split),title=key.slice(split+1);try{const p=el('p'),a=el('a',`${title} (${project.split('.')[0]})`);a.href=articleURL(title,project);a.rel='noopener noreferrer';a.target='_blank';const b=el('button','Check views','secondary');b.type='button';b.style.marginLeft='1rem';b.onclick=()=>{$('#article').value=title;$('#language').value=project.split('.')[0];$('#lookup').requestSubmit();$('#lookup').scrollIntoView({block:'center'});};p.append(a,b);box.append(p);}catch{}}}
function save(){showFollowed();try{localStorage.setItem(NS,JSON.stringify([...state.saved]));}catch{$('#status').textContent='Browser storage is unavailable. Followed articles will last only for this visit.';}}
function follow(row){const b=el('button','', 'follow');b.type='button';const key=articleKey(row);function paint(){const on=state.saved.has(key);b.textContent=on?'Following':'Follow article';b.setAttribute('aria-pressed',String(on));}paint();b.onclick=()=>{if(state.saved.has(key))state.saved.delete(key);else state.saved.add(key);save();paint();if($('#saved-only').checked)render();};return b;}
function card(row,country){const article=el('article',undefined,'card'),meta=el('p',country?`${row.project.split('.')[0].toUpperCase()} Wikipedia · source rank ${row.rank}`:`${row.group||'Your lookup'} · ${row.project.split('.')[0].toUpperCase()} Wikipedia`,'meta');if(country) {
    const rank=el('span',String(row.rank).padStart(2,'0'),'rank');
    rank.setAttribute('aria-hidden','true');
    article.append(rank);
  }
  article.append(meta);const h=el('h3'),a=el('a',row.title);a.href=articleURL(row.title,row.project);a.target='_blank';a.rel='noopener noreferrer';h.append(a);article.append(h);const metric=el('div',undefined,'metric');metric.append(el('span',country?`≤ ${number(row.views_ceil)}`:number(row.views)));metric.append(el('small',country?' view upper bound':' worldwide views'));article.append(metric);
  if(country){let text=row.rankDate===null?'No earlier country ranking is archived.':row.previousRank===null?'Not present in the saved ranking on '+row.rankDate+'.':row.previousRank===row.rank?'Same source rank as the previous saved date.':`${row.previousRank>row.rank?'Up':'Down'} ${Math.abs(row.previousRank-row.rank)} source ranks since ${row.rankDate}.`;const detail=el('p',text,'detail');
    if(row.previousRank!==null&&row.previousRank!==row.rank)detail.classList.add(row.previousRank>row.rank?'climb':'drop');
    article.append(detail);
    const link=el('a','Track rank','track');
    link.href='?'+new URLSearchParams({date:state.activeDate,view:'country',language:row.project.split('.')[0],q:row.title});
    link.setAttribute('aria-label','Track rank for '+row.title+' ('+row.project.split('.')[0]+')');
    link.onclick=event=>{
      if(event.altKey||event.ctrlKey||event.shiftKey||event.metaKey||event.button!==0||!state.archiveManifest)return;
      event.preventDefault();
      linkedRanking={title:row.title,project:row.project};
      $('#movement').value='all';
      $('#saved-only').checked=false;
      setFilters();
      historyNote();
      $('#tracking').focus({preventScroll:true});
      $('.edition-bar').scrollIntoView({block:'start'});
    };
    article.append(link);}
  else {const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('spark');svg.setAttribute('viewBox','0 0 300 58');svg.setAttribute('role','img');svg.setAttribute('aria-label',`Daily pageviews from ${row.history[0]?.date} through ${row.history.at(-1)?.date}; missing dates leave gaps`);for(const points of sparkSegments(row.history)){const poly=document.createElementNS(svg.namespaceURI,points.includes(' ')?'polyline':'circle');if(points.includes(' '))poly.setAttribute('points',points);else{const [x,y]=points.split(',');poly.setAttribute('cx',x);poly.setAttribute('cy',y);poly.setAttribute('r','2');}svg.append(poly);}article.append(svg);article.append(el('p',row.ratio===null?`A complete ${row.baselineDays}-day baseline is unavailable or zero (${row.baselineCount} observed days).`:`${row.ratio.toFixed(2)}× the previous ${row.baselineCount}-day mean (${number(row.average)} views/day).`,'detail'));}
  article.append(follow(row));return article;
}
function setFilters(keepSelection=false) {
  const previous=keepSelection?$('#filter').value:'all';
  const country = state.mode === 'country';
  $('#country-tab').setAttribute('aria-pressed',String(country));
  $('#topics-tab').setAttribute('aria-pressed',String(!country));
  $('#sort-wrap').hidden = country;
  $('#movement-wrap').hidden = !country;
  $('#results').classList.toggle('rankings',country);
  $('#filter-label').textContent = country ? 'Language' : 'Topic group';
  const values = new Set(country ?
    state.snapshot.country_days.flatMap(d => d.articles.filter(isCountryArticle).map(a => a.project)) :
    state.snapshot.topics.map(t => t.group));
  if (country && linkedRanking) values.add(linkedRanking.project);
  if (previous && previous!=='all')values.add(previous);
  $('#filter').replaceChildren(option('all',country ? 'All languages' : 'All topic groups'),
    ...[...values].sort().map(v => option(v,country ? v.split('.')[0].toUpperCase() : v)));
  $('#filter').value = previous||'all';
  if (country && linkedRanking) {
    $('#filter').value = linkedRanking.project;
    $('#search').value = linkedRanking.title;
  }
  $('#measure').textContent = country ?
    'Views from Canada are privacy-protected upper bounds. Source ranks retain their original numbers after utility pages are removed.' :
    'Worldwide user views for an expandable list of Canadian topics. Ratios use the preceding days, excluding the selected day.';
  updateSteps();
  state.limit=24;
  render();
}
function updateSteps(){
  const bar=$('.arrows');
  bar.hidden=!state.archiveManifest;
  if(bar.hidden)return;
  const steps=reportSteps(state.archiveManifest.months.flatMap(m=>m.dates),state.activeDate,state.mode==='country');
  for(const [id,next] of Object.entries(steps)){
    const b=$('#'+id);
    b.disabled=!next||$('#date').disabled;
    b.title=next?'Open '+next:'';
    b.onclick=()=>{if(next)openDate(next);};
  }
}

function openDate(date){
  $('#month').value=date.slice(0,7);
  monthDates($('#month').value,date);
  return selectHistoryDate(date);
}

function showRank(date,missing){
  const active=state.mode==='country'&&!!linkedRanking;
  $('#tracking').hidden=!active;
  if(!active)return;
  // Track the published source rank even if a secondary filter hides the result row.
  const {project,title}=linkedRanking;
  const row=countryRows(state.snapshot,date,title,project).find(r=>r.title===title);
  const note=missing?'No country ranking saved.':!row?'Absent from the saved ranking. Views unknown.':
    'Source rank '+row.rank+' · ≤ '+number(row.views_ceil)+' views'+
    (row.previousRank===null?'':' · rank '+row.previousRank+' on '+row.rankDate);
  $('#rank-reading').replaceChildren(el('strong',title),
    el('span',project.split('.')[0].toUpperCase()+' Wikipedia · '+date+' · '+note));
}
function render(){
  if(!state.snapshot)return;
  const date=state.activeDate, query=$('#search').value, filter=$('#filter').value;
  const saved=$('#saved-only').checked?state.saved:null, country=state.mode==='country';
  const missing=country && !state.snapshot.country_days.some(d=>d.date===date);
  showRank(date,missing);
  $('#country-source').hidden = !country||missing;
  if(country)$('#country-report').href='https://wikimedia.org/api/rest_v1/metrics/pageviews/top-per-country/CA/all-access/'+date.replaceAll('-','/');
  const list=country ? countryRows(state.snapshot,date,query,filter,saved)
    : topicRows(state.snapshot,date,query,filter,$('#sort').value,saved);
  const movement=$('#movement').value;
  state.rows=country?rankedChanges(list,movement):list;
  if(country && linkedRanking)state.rows=state.rows.filter(row=>row.title===linkedRanking.title);
  const asOf=new Date(date+'T00:00:00Z').toLocaleDateString('en-CA',{weekday:'short',month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
  $('#edition').textContent=asOf+' · UTC';
  const rows=state.rows.slice(0,state.limit);
  $('#results').replaceChildren(...rows.map(row=>card(row,country)));
  if(!rows.length){
    let message='No articles match these filters. Try another date or reset the filters.';
    if(missing)message='Only worldwide topic data is available for this date.';
    else if(country && list.length && movement!=='all' && !list[0].rankDate)message='There is no earlier saved ranking to compare.';
    else if(country && linkedRanking && !list.some(r=>r.title===linkedRanking.title) && !saved)
      message='This article is absent from the saved ranking. Its view count is unknown.';
    const empty=el('div',undefined,'empty');
    const button=el('button',missing?'Show worldwide topics':'Reset filters','secondary');
    button.type='button';
    button.onclick=()=>{if(missing){$('#topics-tab').click();$('#topics-tab').focus();}else resetFilters();};
    empty.append(el('p',message),button);
    $('#results').append(empty);
  }
  $('#result-count').textContent=state.rows.length+' '+(state.rows.length===1?'article':'articles')+' · '+date;
  $('#more').hidden=state.rows.length<=state.limit;
  $('#export').disabled=!state.rows.length;
}

function resetFilters(){
  linkedRanking=null;
  $('#search').value='';
  $('#movement').value='all';
  $('#sort').value='ratio';
  $('#saved-only').checked=false;
  setFilters();
  historyNote();
  $('#search').focus();
}
$('#reset').onclick=resetFilters;
$('#stop-tracking').onclick=resetFilters;
for(const id of ['search','filter','sort','saved-only','movement'])$('#'+id).addEventListener(id==='search'?'input':'change',()=>{
  if (linkedRanking && (id==='search' || id==='filter')) {
    linkedRanking=null;
    historyNote();
  }
  state.limit=24;
  render();
});
$('#country-tab').onclick=()=>{state.mode='country';setFilters();historyNote();};$('#topics-tab').onclick=()=>{if(linkedRanking){linkedRanking=null;$('#search').value='';}state.mode='topics';setFilters();historyNote();};$('#more').onclick=()=>{
  const index=state.limit;
  state.limit+=24;
  render();
  $('#results').children[index]?.querySelector('h3 a')?.focus();
};
$('#clear-saved').onclick=()=>{state.saved.clear();save();render();$('#lookup-result').replaceChildren();};
$('#export').onclick=()=>{const data=csv(state.rows.map(r=>({...r,date:state.activeDate||$('#date').value})),state.mode==='country'),url=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));const a=el('a');a.href=url;a.download=`canadapulse-${state.mode}-${state.activeDate}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('#lookup').onsubmit=async event=>{event.preventDefault();const title=$('#article').value.trim(),language=$('#language').value.trim().toLowerCase();if(!title)return;if(!isLanguageProject(language+'.wikipedia')){$('#lookup-status').textContent='Enter a Wikipedia language code such as en, fr or simple.';return;}const button=$('#lookup button');button.disabled=true;$('#lookup-status').textContent='Checking worldwide daily pageviews…';$('#lookup-result').replaceChildren();try{const end=state.snapshot.report_date,start=new Date(end+'T00:00:00Z');start.setUTCDate(start.getUTCDate()-28);const format=s=>s.replaceAll('-','')+'00';const project=language+'.wikipedia',url=`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/${project}/all-access/user/${encodeURIComponent(title.replaceAll(' ','_'))}/daily/${format(start.toISOString().slice(0,10))}/${format(end)}`;const response=await fetch(url,{signal:AbortSignal.timeout(20000)});if(!response.ok)throw new Error(response.status===404?'No pageview series found. Use the exact Wikipedia article title.':`Wikimedia returned ${response.status}. Please try later.`);const data=await response.json();if(!Array.isArray(data.items)||data.items.length>100)throw new Error('Unexpected response.');const history=data.items.map(p=>{const s=String(p.timestamp);if(!/^\d{10}$/.test(s)||!Number.isSafeInteger(p.views)||p.views<0)throw new Error('Invalid source count.');return{date:`${s.slice(0,4)}-${s.slice(4,6)}-${s.slice(6,8)}`,views:p.views};});const row=topicMetrics({title,project,group:'Your lookup',history},end,28);if(row.views===null)throw new Error('The selected reporting day is not available.');$('#lookup-result').append(card(row,false));$('#lookup-status').textContent=`Worldwide views through ${end}. This custom lookup is not part of the published Canadian-topic catalogue.`;}catch(error){$('#lookup-status').textContent=error.message||'The lookup could not be completed.';}finally{button.disabled=false;}};
function historyNote(){
  const meta=state.snapshot?.archive_meta;
  if(!meta)return;
  const date=state.activeDate,time=state.mode==='country'?meta.country_saved_at:meta.first_saved_at;
  $('#history-status').textContent=state.mode==='country'&&!meta.has_country?`No Canadian-country ranking was archived for ${date}. The Canadian topics worldwide tab has saved observations for this date.`:`Viewing ${date} · first saved ${new Date(time||meta.first_saved_at).toLocaleString()} · archived values and topic selection are retained.`;
  const u=new URL(location.pathname,location.origin);
  u.searchParams.set('date',date);
  u.searchParams.set('view',state.mode);
  if(linkedRanking && state.mode==='country'){
    u.searchParams.set('language',linkedRanking.project.split('.')[0]);
    u.searchParams.set('q',linkedRanking.title);
  }
  history.replaceState(null,'',u);
}
function monthDates(month,selected){
  const item=state.archiveManifest.months.find(m=>m.month===month);
  $('#date').replaceChildren(...item.dates.map(d=>option(d.date,d.date+(d.country?'':' · topics only'))));
  $('#date').value=item.dates.some(d=>d.date===selected)?selected:item.dates[0].date;
}
async function selectHistoryDate(selected){
  if(!state.archiveManifest){state.activeDate=selected;render();return;}
  const request=++state.historyRequest;
  $('#history-status').textContent=`Loading saved observations for ${selected}…`;
  $('#date').disabled=true;$('#month').disabled=true;
  updateSteps();
  try{
    const entries=neededMonths(state.archiveManifest,selected),months=[];
    for(const entry of entries){
      if(!state.archiveCache.has(entry.month)){
        const response=await fetch(entry.path,{signal:AbortSignal.timeout(20000)});
        if(!response.ok)throw new Error(`Archive month ${entry.month} is unavailable (${response.status}).`);
        const text=await response.text();
        if(new TextEncoder().encode(text).length!==entry.bytes)throw new Error('Archive file size does not match its manifest. Please retry after publication finishes.');
        if(globalThis.crypto?.subtle){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));const hash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');if(hash!==entry.sha256)throw new Error('Archive checksum does not match its manifest. Please retry after publication finishes.');}
        const data=JSON.parse(text);
        if(data.month!==entry.month)throw new Error('Archive month mismatch.');
        state.archiveCache.set(entry.month,data);if(state.archiveCache.size>8)state.archiveCache.delete(state.archiveCache.keys().next().value);
      }
      months.push(state.archiveCache.get(entry.month));
    }
    if(request!==state.historyRequest)return;
    state.snapshot=archiveSnapshot(months,selected);state.activeDate=selected;setFilters(true);historyNote();
  }catch(error){if(request===state.historyRequest){
      if(state.archiveManifest.months.some(m=>m.dates.some(d=>d.date===state.activeDate))){$('#month').value=state.activeDate.slice(0,7);monthDates($('#month').value,state.activeDate);}
      else{state.archiveManifest=null;$('#month-wrap').hidden=true;state.snapshot=state.latest;state.activeDate=state.latest.report_date;$('#date').replaceChildren(...state.latest.country_days.map(d=>option(d.date,d.date)));$('#date').value=state.activeDate;setFilters();}
      $('#history-status').textContent=error.message+' Previous results have been retained.';
    }}
  finally{if(request===state.historyRequest){$('#date').disabled=false;$('#month').disabled=false;updateSteps();}}
}
$('#date').onchange=()=>selectHistoryDate($('#date').value);
$('#month').onchange=()=>{monthDates($('#month').value);selectHistoryDate($('#date').value);};
$('#copy-date').onclick=async()=>{try{const u=new URL(location.pathname,location.origin);u.searchParams.set('date',state.activeDate);u.searchParams.set('view',state.mode);await navigator.clipboard.writeText(u.href);$('#history-status').textContent='Date link copied. It includes only the report date and view, not your searches or followed articles.';}catch{$('#history-status').textContent='Clipboard is unavailable. Copy the current address bar to share this date.';}};
try{
  const response=await fetch('./data/snapshot.json');if(!response.ok)throw new Error('Published data is unavailable.');
  const snapshot=await response.json();if(snapshot.schema_version!==1||!snapshot.country_days?.length||!snapshot.topics?.length)throw new Error('The published snapshot is not valid.');
  state.latest=snapshot;state.snapshot=snapshot;state.activeDate=snapshot.report_date;
  $('#date').replaceChildren(...snapshot.country_days.map(d=>option(d.date,d.date)));$('#date').value=snapshot.report_date;
  const age=Math.floor((Date.now()-Date.parse(snapshot.report_date+'T00:00:00Z'))/86400000);
  $('#status').textContent=`Latest report date ${snapshot.report_date} (UTC) · ${snapshot.topics.length} Canadian topics · sources checked ${new Date(snapshot.retrieved_at).toLocaleString()}${age>4?' · This latest snapshot is older than expected; its original dates are retained.':''}`;
  setFilters();
  try{
    const r=await fetch('./data/history/manifest.json');if(!r.ok)throw new Error('History manifest unavailable.');
    state.archiveManifest=validateManifest(await r.json());const manifest=state.archiveManifest;
    $('#month').replaceChildren(...manifest.months.map(m=>option(m.month,m.month)));$('#month-wrap').hidden=false;
    const params=new URL(location.href).searchParams,requested=params.get('date');
    const allDates=manifest.months.flatMap(m=>m.dates.map(d=>d.date)),selected=allDates.includes(requested)?requested:manifest.latest_date;
    if(params.get('view')==='topics'){
      state.mode='topics';
      $('#search').value=(params.get('topic')||'').slice(0,200);
    } else if (selected === requested) {
      const title = (params.get('q') || '').trim();
      const project = (params.get('language') || '').trim() + '.wikipedia';
      if (title && title.length <= 255 && isLanguageProject(project)) {
        linkedRanking = {title,project};
      }
    }
    $('#month').value=selected.slice(0,7);monthDates($('#month').value,selected);
    const countryDates=manifest.months.flatMap(m=>m.dates.filter(d=>d.country).map(d=>d.date)).sort();
    $('#status').textContent+=` · ${number(manifest.day_count)} dates since ${manifest.earliest_date} · ${number(manifest.country_days)} rankings${countryDates.length?' since '+countryDates[0]:''}`;
    await selectHistoryDate(selected);
  }catch(error){$('#history-status').textContent=error.message+' The recent verified snapshot is still available.';}
}catch(error){$('#status').textContent=error.message+' Please try again later; no live data has been substituted.';$('#export').disabled=true;$('#lookup button').disabled=true;$('#copy-date').disabled=true;}
showFollowed();
