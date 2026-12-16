'use strict';
const Q = (selector, root=document) => root.querySelector(selector);
let data = window.study;
const pagesApi = window.accesspathApi;
let pagesUser, pagesMessage = '', loadingStudySlides = false;
let local = false;
const state = {domain:'ap', model:'j22', mode:'leo', metric:'auc', sort:'', desc:true,
  heatMetric:'auc', cohort:'original_loo', cell:'2.2:2.2', probeScale:'1', probeTarget:'ap', sweepMetric:'auc'};
const icons = {
 overview:'<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
 history:'<path d="M3 4v16h18M6.5 14.5l4-5 4 2 6-7"/>',
 resolution:'<path d="m2.5 7 9.5-5 9.5 5-9.5 5zM2.5 12l9.5 5 9.5-5M2.5 17l9.5 5 9.5-5"/>',
 probes:'<path d="M9 3h6m-5 0v7l-6.4 9.2A1.2 1.2 0 0 0 4.6 21h14.8a1.2 1.2 0 0 0 1-1.8L14 10V3M7 14h10"/>',
 slides:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M7 4v16"/><circle cx="14" cy="12" r="3.3"/>',
 book:'<path d="M12 6c-3-2-6-2-10-1v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1Zm0 0v14"/>',
 lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
 info:'<circle cx="12" cy="12" r="9.2"/><path d="M12 11v5m0-9v.4"/>',
 download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
 close:'<path d="m6 6 12 12M6 18 18 6"/>',
 sort:'<path d="m8 9 4-4 4 4m-8 6 4 4 4-4"/>',
 expand:'<path d="M8 4H4v4m12-4h4v4M4 16v4h4m8 0h4v-4"/>',
 prev:'<path d="m14 6-6 6 6 6"/>', next:'<path d="m10 6 6 6-6 6"/>',
 plus:'<path d="M4 12h16M12 4v16"/>', minus:'<path d="M4 12h16"/>',
 check:'<path d="m4 12 5 5L20 6"/>'
};
const icon = name => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const domainName = {ap:'AccessPath',he:'Clinical H&E'};
const metrics = {auc:'ROC AUC', sens:'Sensitivity', spec:'Specificity',dice:'Dice',iou:'IoU',bal:'Balanced accuracy',ap:'Average precision'};
const defs = {
 auc:'ROC AUC measures how well the model ranks tumour tiles above non-tumour tiles across all cutoffs. It requires both classes.',
 sens:'The percentage of reference tumour tiles correctly detected. Sensitivity = TP / (TP + FN) × 100%.',
 spec:'The percentage of reference non-tumour tiles correctly rejected. Specificity = TN / (TN + FP) × 100%.',
 dice:'Overlap between detected and reference tumour tiles. Dice = 2TP / (2TP + FP + FN).',
 iou:'Intersection over union = TP / (TP + FP + FN).',
 bal:'The mean of sensitivity and specificity within each eligible patient.',
 ap:'Average precision summarizes the precision–recall curve.'
};
// One reference result for each major change to the cohort or training approach.
const milestones=[
 ['original','24 folds','First baseline'],
 ['september','35 folds','Larger cohort'],
 ['p22','Joint pilot','Joint resolution pilot'],
 ['e22','42 folds','Expanded cohort'],
 ['j22','44 folds','Current joint model']
];
const families=Object.fromEntries(milestones.map(([id,,label])=>[id,label]));
const dateLabel = (r,year=true)=>new Date(r.date+'T00:00:00Z').toLocaleDateString('en-US',
 {month:'short',day:'numeric',...(year?{year:'numeric'}:{}),timeZone:'UTC'});
function nameOf(r){
 if(r.id==='original')return 'BCE baseline';
 if(r.id==='september')return 'September baseline';
 return r.id.startsWith('n')?'Native':'Joint';
}
const current = () => data.models.filter(r=>r.group==='current' && r.domain===state.domain);
const focusRow = () => current().find(r=>r.id==='j22');
const fmt = (k,v) => v==null?'—':(['sens','spec','bal'].includes(k)?(100*v).toFixed(1)+'%':v.toFixed(3));
const pct = v=>fmt('sens',v);
const longName = r=>nameOf(r)+' · '+r.u+' µm';
function activePage(){
 const key=location.hash.slice(1).split('/')[0];
 return key==='inference'?'slides':key==='milestones'?'history':key||'overview';
}
const options = (key,values,label,small=false) => `<select class="${small?'compact':''}" aria-label="${esc(label)}" data-key="${key}">${Object.entries(values).map(([v,t])=>`<option value="${esc(v)}" ${v===state[key]?'selected':''}>${esc(t)}</option>`).join('')}</select>`;
const tabs = (key,values,label,small=false) => `<div class="tabs ${small?'sm':''}" role="group" aria-label="${esc(label)}">${Object.entries(values).map(([v,t])=>`<button class="${state[key]===v?'on':''}" data-key="${key}" data-value="${v}" aria-pressed="${state[key]===v}">${esc(t)}</button>`).join('')}</div>`;
const modality = () => tabs('domain',domainName,'Modality');
const modelMenu = () => options('model',Object.fromEntries(current().map(r=>[r.id,longName(r)])),'Model and resolution');
const exportButton = () => `<button class="btn compact" data-action="export">${icon('download')}Export CSV</button>`;
const tipAttr = s=>`data-tip="${esc(s)}"`;
const hint = s => `<button class="inf" aria-label="${esc(s)}" ${tipAttr(s)}>${icon('info')}</button>`;
const title = (h,p,tools='') => `<div class="title"><div><h1>${h}</h1><p>${p}</p></div><div class="actions">${tools}</div></div>`;
const head = (h,p,tools='')=>`<div class="head"><div><h2>${h}</h2>${p?`<p class="sub">${p}</p>`:''}</div>${tools?`<div class="actions">${tools}</div>`:''}</div>`;
const notice = text=>`<div class="notice">${icon('info')}<span>${text}</span></div>`;
const modeNames={leo:'Retrospective Youden',fixed:'Fixed cutoff 0.5'};
const rateMenu = ()=>options('mode',modeNames,'Sensitivity and specificity method',true);
const rateKey = k=>k==='sens'||k==='spec';
const metricMode = (k,mode=state.mode)=>mode==='leo'&&!rateKey(k)?'fixed':mode;
const rateTabs = ()=>({auc:'AUC',sens:'Sensitivity',spec:'Specificity'});
const rateNote = () => state.mode==='leo'?'Retrospective Youden cutoff per patient and modality.':'Fixed cutoff of 0.5.';
const slideRates = r=>state.mode==='leo'?{...r,...r.youden}:r;
const primary={overview:'Overview',history:'Milestones',slides:'Inference'};
const pages = {...primary,resolution:'Resolution',probes:'Frozen UNI2-h',...(pagesApi?{run:'Run inference'}:{})};
function navigation(page) {
 Q('#navigation').innerHTML = `<a class="brand" href="#overview" aria-label="AccessPath overview"><img src="mark.svg" alt="">AccessPath</a>
 <nav aria-label="Study sections">${Object.entries(primary).map(([id,n])=>`<a href="#${id}" ${id===page?'class="on" aria-current="page"':''}>${n}</a>`).join('')}</nav>
 <div class="tools"><details class="more"><summary>Study details <svg class="icon" viewBox="0 0 18 18" aria-hidden="true"><path d="m5 7 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></summary>
 <div class="more-links"><a href="#resolution">${icon('resolution')}Resolution study</a><a href="#probes">${icon('probes')}Frozen UNI2-h</a><button data-action="methods">${icon('book')}Methods &amp; cutoffs</button></div></details>
 <span class="scope">${icon('lock')}${local?'Local review':'Private'}</span></div>`;
 Q('#scope').textContent=pagesApi?'Private study · Data served by AccessPath':local?'Slide data stays on this device':'Private study · Aggregate metrics';
}
function stats(){
 const r=focusRow();
 return `<section class="stats" aria-label="Current joint model">${['auc','sens','spec'].map(k=>{
  const [v,n]=r[metricMode(k)][k];
  const note=defs[k]+(rateKey(k)?' '+rateNote():'')+' '+n+' eligible patients.';
  return `<div class="metric"><div class="metricname">${metrics[k]}${hint(note)}</div><strong>${fmt(k,v)}</strong></div>`;
 }).join('')}</section>`;
}
function historyChart(){
 return `<section class="box chart">${head('Performance over time','',tabs('metric',rateTabs(),'History metric',true))}
 <div class="legend"><span><i class="dot" style="--dot:var(--purple)"></i>AccessPath</span><span><i class="dot" style="--dot:var(--teal)"></i>Clinical H&amp;E</span><span class="timeline-year">2026</span></div>
 <div class="plot" id="history-plot"></div>
 <div class="chart-foot"><span class="small">${rateKey(state.metric)?rateNote():'Patient cohorts changed over time.'}</span>
 ${activePage()==='overview'?'<a class="textlink" href="#history">View milestones →</a>':''}</div></section>`;
}
function drawHistory() {
 const target=Q('#history-plot');
 if (!target || !target.clientWidth || !target.clientHeight) return;
 const w=target.clientWidth,h=target.clientHeight,k=state.metric,mode=metricMode(k);
 const small=w<740, compact=w<460, angled=w<315;
 const items=milestones;
 const series=['ap','he'].map(d=>items.map(([id])=>data.models.find(r=>r.domain===d&&r.id===id)));
 const val=r=>r[mode][k][0];
 const all=series.flat().map(val);
 const tick=k==='auc'?.02:mode==='leo'?.05:.1,low=Math.floor((Math.min(...all)-tick*.22)/tick)*tick;
 const top=20,bottom=h-(compact&&!angled?38:54),left=compact?39:small?48:53,right=w-(angled?15:compact?23:36);
 const y=v=>top+(1-v)/(1-low)*(bottom-top),x=i=>left+(right-left)*i/(items.length-1);
 const split=mode!=='leo';
 let svg=`<svg role="group" style="width:${w}px" aria-label="${metrics[k]} by 2026 study date" viewBox="0 0 ${w} ${h}">`;
 for(let t=1;t>low-tick/2;t-=tick){
  svg+=`<text x="${left-12}" y="${y(t)+4}" text-anchor="end">${k==='auc'?t.toFixed(2):Math.round(t*100)+'%'}</text><line x1="${left}" x2="${right}" y1="${y(t)}" y2="${y(t)}" stroke="#e5e8ef" stroke-dasharray="4 4"/>`;
 }
 if(split)svg+=`<path d="M${x(1.5)} ${top-4}V${bottom+2}" stroke="#b9c0cf" stroke-dasharray="3 4"/>`;
 items.forEach(([,label],i)=>{
   const pos=angled?`transform="translate(${x(i)+4} ${bottom+16}) rotate(-43)" text-anchor="end"`:`x="${x(i)}" y="${bottom+22}" text-anchor="middle"`;
   svg+=`<text ${pos}><tspan class="date">${dateLabel(series[0][i],false)}</tspan>${compact?'':`<tspan x="${x(i)}" dy="17">${label}</tspan>`}</text>`;
 });
 series.forEach((list,j)=>{
  const color=j?'#0d9489':'#7050da';
  const point=i=>`${x(i)} ${y(val(list[i]))}`;
  const line=(from,to)=>'M'+list.slice(from,to).map((_,i)=>point(i+from)).join('L');
  svg+=`<path d="${split?line(0,2)+line(2,list.length):line(0,list.length)}" stroke="${color}" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  if(split)svg+=`<path d="${line(1,3)}" stroke="${color}" stroke-width="2" stroke-dasharray="4 5" opacity=".6" fill="none"/>`;
  list.forEach((r,i)=>{
   const cx=x(i),cy=y(val(r));
   if(i===list.length-1)svg+=`<circle cx="${cx}" cy="${cy}" r="9" fill="${color}" opacity=".15"/>`;
   svg+=`<circle cx="${cx}" cy="${cy}" r="4.3" fill="${color}" stroke="white" stroke-width="1.8"/>`;
  });
 });
 items.forEach((item,i)=>{
  const r=series[0][i];
  const tip=`${dateLabel(r)}\n${families[r.id]} · ${r.folds} folds\n${longName(r)}\n${metrics[k]}${rateKey(k)?' · '+modeNames[mode]:''}\n`+series.map(a=>{
   const [v,n]=a[i][mode][k];return `${domainName[a[i].domain]}    ${fmt(k,v)}    (n = ${n})`;
  }).join('\n');
  const dx=(right-left)/(2*(items.length-1));
  svg+=`<g class="hot" tabindex="0" role="img" aria-label="${esc(tip)}" ${tipAttr(tip)}><line class="marker" x1="${x(i)}" x2="${x(i)}" y1="${top}" y2="${bottom}" stroke="#737d95" stroke-dasharray="3 3"/><rect fill="transparent" x="${Math.max(0,x(i)-dx)}" width="${Math.min(w,x(i)+dx)-Math.max(0,x(i)-dx)}" y="4" height="${bottom+18}"/></g>`;
 });
 target.innerHTML=svg+'</svg>';
}
const colorSteps=['#f1edfc','#e4def9','#d6ccf7','#c5b6ef','#ae9be9','#967ee1','#795ed4','#6242c6','#4c2ba3','#351b78'];
function matrixRows(){return data.matrix.filter(r=>r.cohort===state.cohort&&r.domain===state.domain).map(slideRates)}
function heatmap(large=false) {
 const rows=matrixRows(),key=state.heatMetric,metricTabs=rateTabs();
 const units=[...new Set(rows.map(r=>r.u))].sort((a,b)=>a-b);
 const vals=rows.map(r=>r[key]), lo=Math.min(...vals),hi=Math.max(...vals);
 const scale=val=>Math.min(9,Math.floor((val-lo)/(hi-lo)*10));
 const label = large? 'Training × input resolution' : 'Resolution map';
 const menu = large?options('heatMetric',metricTabs,'Matrix metric',true):`<a class="solo" href="#resolution" aria-label="Explore resolutions">${icon('expand')}</a>`;
 return `<section class="box heat">${head(label,`${metricTabs[key]} · ${domainName[state.domain]} · ${rows[0].n} ${state.cohort==='new_samples'?'new':'held-out'} slides`,menu)}
 <div class="matrixwrap"><div class="matrix ${large?'large':''}">${units.map(a=>`<span>${a}</span>`+units.map(b=>{
  const r=rows.find(r=>r.train===a&&r.u===b),v=r[key],i=scale(v),id=a+':'+b;
  const details=`Trained at ${a} µm · Input ${b} µm\nROC AUC   ${fmt('auc',r.auc)}\n${metricTabs.sens}   ${pct(r.sens)}\n${metricTabs.spec}   ${pct(r.spec)}`;
  return `<button aria-label="${esc(details)}" ${tipAttr(details)} data-cell="${id}" class="cell ${large&&state.cell===id?'picked':''}" style="background:${colorSteps[i]};color:${i>5?'white':'#29204e'}">${large?(key==='auc'?v.toFixed(3).slice(1):Math.round(v*100)+'%'):''}</button>`;
 }).join('')).join('')}<span></span>${units.map(b=>`<span>${b}</span>`).join('')}</div>
 <div class="heatlegend"><span class="linekey">Train × input (µm)</span>${fmt(key,lo)}<div class="ramp" style="background:linear-gradient(to right,${colorSteps.join(',')})"></div>${fmt(key,hi)}</div></div></section>`;
}

function historyRows() {
 return milestones.map(([id])=>data.models.find(r=>r.domain===state.domain && r.id===id));
}
function ordered(list,mode) {
 if(!state.sort)return list;
 const get = r=>state.sort==='u'?Number(r.u):state.sort==='folds'?r.folds:r[metricMode(state.sort,mode)]?.[state.sort]?.[0];
 return [...list].sort((a,b)=>{
  const x=get(a),y=get(b);
  return x==null?(y==null?0:1):y==null?-1:(state.desc?y-x:x-y);
 });
}
function sortHead(text,k) {
 const sorting=state.sort===k;
 return `<th aria-sort="${sorting?state.desc?'descending':'ascending':'none'}"><button data-sort="${k}">${text} ${sorting?(state.desc?'↓':'↑'):icon('sort')}</button></th>`;
}
function milestoneTable(){
 const list=ordered(historyRows(),state.mode);
 return `<section class="box milestones">${head('Milestone results',domainName[state.domain],exportButton())}
 <div class="tablewrap"><table aria-label="Milestone results"><thead><tr><th>Milestone</th><th>Date</th>${sortHead('Folds','folds')}${sortHead('Input','u')}${['auc','sens','spec'].map(k=>sortHead(metrics[k],k)).join('')}</tr></thead>
 <tbody>${list.map(r=>`<tr><td>${families[r.id]}</td><td>${dateLabel(r,false)}</td><td>${r.folds}</td><td>${r.u} µm</td>
 ${['auc','sens','spec'].map(k=>{
  const [v,n]=r[metricMode(k)][k];
  return `<td ${tipAttr(metrics[k]+' · '+n+' eligible patients'+(rateKey(k)?' · '+modeNames[state.mode]:''))}>${fmt(k,v)}</td>`;
 }).join('')}</tr>`).join('')}</tbody></table></div></section>`;
}
function runInferenceCard(){
 const link=inferenceLink();
 return `<section class="box inference-actions"><div><h2>Run inference</h2>
 <p>Choose an SVS from your computer. View the probability map, binary mask and tumour near the tissue edge.</p>
 ${link?'':'<p class="small">Remote uploads will open here once the study machine’s private HTTPS gateway is connected.</p>'}</div>
 ${link?`<div class="actions">${link}</div>`:''}</section>`;
}
function viewerIntro(full=false){
 if(pagesApi){
  if(!full)return `<section class="box inference-actions"><div><h2>Inference</h2><p>Run a new slide or review the approved study slides.</p></div><a class="btn primary" href="#slides">Open inference</a></section>`;
  return title('Inference','Slide predictions and annotations')+`<div class="stack">${runInferenceCard()}
   ${pagesUser?.reviewer?`<section class="box inference-actions"><div><h2>Study slides</h2><p>Open the approved slide library.</p></div>
   <button class="btn" data-action="load-study-slides">${loadingStudySlides?'Loading…':'Review study slides'}</button></section>`:''}
   ${pagesMessage?`<p class="sub" role="status">${esc(pagesMessage)}</p>`:''}</div>`;
 }
 const body=`<section class="box inference-entry ${full?'full-entry':''}">
 <div class="entry-symbol" aria-hidden="true"><svg viewBox="0 0 176 104" fill="none" stroke-linejoin="round" stroke-width="1.8">
 <path d="M16 61 88 29l72 32-72 33z" fill="#e6e0fb" stroke="#9880dc"/>
 <path d="M16 49 88 17l72 32-72 33z" fill="#f0ecfd" stroke="#8466db"/>
 <path d="M16 37 88 5l72 32-72 33z" fill="#faf9ff" stroke="#7555cf"/>
 <path d="M56 34c7-7 22-12 35-9 12 2 22 0 29 8 6 7-9 9-14 15-6 5-21 5-26 0-7-6-31-5-24-14z" fill="#dad0fa" stroke="#8463d4" stroke-dasharray="3 3"/>
 <path d="M69 35c4-3 19-6 22-4s17-1 16 5-9 4-13 8c-9 3-9-3-15-3s-14-3-10-6" fill="#8766dd"/></svg></div>
 <div class="entry-content"><h2>${full?'Open local slide data':'Slide review'}</h2>
 <p>Compare annotations, tumour probabilities and binary masks side by side.</p>
 ${full?`<button class="btn primary" data-action="choose">Choose review file</button>
 <input id="review-file" type="file" accept=".apreview" hidden><p id="file-status" role="status"></p>
 <p class="small">Select <strong>AccessPath.apreview</strong> from the study machine’s <code>dashboard/private</code> folder. This browser reads the file locally. No slides are uploaded.</p>
 <details class="offline-note"><summary>Working on the study machine?</summary><p>Open <code>dashboard/private/index.html</code> and choose Inference to review slides directly.</p></details>`:
 '<a class="btn primary" href="#slides">Open inference &nbsp; →</a><div class="entry-privacy">'+icon('lock')+'Local slide data required</div>'}</div></section>`;
 return full?title('Inference','Run a new slide or review saved study slides')+`<div class="stack">${runInferenceCard()}${body}</div>`:body;
}
function inferenceLink(){
 if(pagesApi)return `<a class="btn primary" href="#run">Choose SVS</a>`;
 const configured=Q('meta[name="accesspath-inference-url"]')?.content;
 try{
  const url=new URL(configured);
  if(url.protocol==='https:'&&!url.username&&!url.password&&
     !['localhost','127.0.0.1','[::1]'].includes(url.hostname))
   return `<a class="btn primary" href="${esc(url.href)}">Choose SVS</a>`;
 }catch{}
 return '';
}
function overview(){
 const r=focusRow();
 return title('Study overview','Joint model · '+r.u+' µm · 44 patients · Breast and head &amp; neck tissue',modality())+
 stats()+`<div class="columns home">${historyChart()}${local?window.review.preview():viewerIntro()}</div>`;
}
function historyPage(){
 return title('Milestones','Five studies from August to December 2026',modality()+rateMenu())+
 `<div class="stack">${historyChart()}${milestoneTable()}</div>`;
}
function resolutionPage() {
 const c=matrixRows().find(r=>r.train+':'+r.u===state.cell);
 const k=state.sweepMetric,metricTabs=rateTabs(),pool=k==='auc'?data.sweep:data.rates.map(slideRates);
 const list=pool.filter(r=>r.domain===state.domain);
 const us=[...new Set(list.map(r=>r.u))].sort((a,b)=>a-b);
 const detail=`<section class="box pad prose"><h2>Selected resolution pair</h2>
  <p>Trained at <b>${c.train} µm</b> and evaluated at <b>${c.u} µm</b> on ${c.n} ${domainName[c.domain]} slides.</p>
  <div class="details">${['auc','sens','spec'].map(m=>`<div><div class="small">${m==="auc"?"ROC AUC":metricTabs[m]}</div><div class="bigval ${state.heatMetric===m?'ink':''}">${fmt(m,c[m])}</div></div>`).join('')}<div><div class="small">Input compared with training</div><div class="bigval">${(+c.u/+c.train).toFixed(2)}×</div></div></div>
  <h3>How to read the map</h3><p>Each row holds the training resolution fixed. Move across it to change the input. Darker cells show higher scores within this map.</p>
  <p>${state.cohort==='original_loo'?'Each original slide uses its patient’s held-out model.':'Each new slide uses the mean probability of 35 models.'} The same two-class slides were scored in all 64 cells. Coarser inputs use majority-pooled labels.</p>${state.mode==="leo"?"<p>Youden cutoffs here and in the sweep use each slide’s own labels. The model history pools slides by patient.</p>":""}</section>`;
 return title('Resolution','October 2026 · Breast and head &amp; neck tissue · Slide-level means',modality()+options('cohort',{original_loo:'Original cohort',new_samples:'New samples'},'Resolution cohort')+rateMenu())+
 `<div class="stack"><div class="columns">${heatmap(true)}${detail}</div>
 <section class="box">${head('Historical resolution sweep','September checkpoint vs. training at the input resolution · Separate historical cohort',options('sweepMetric',metricTabs,'Sweep metric',true)+exportButton())}
 <div class="tablewrap"><table><thead><tr><th>Input</th><th>September · ${metricTabs[k]}</th><th>Slides</th><th>Matched · ${metricTabs[k]}</th><th>Slides</th><th>Mean time / slide</th></tr></thead><tbody>${us.map(u=>{
  const t=data.timing.find(r=>r.domain===state.domain&&r.u===u);
  return `<tr><td>${u} µm</td>${['September','Matched'].map(tr=>{
   const r=list.find(r=>r.train===tr&&r.u===u);
   return `<td>${fmt(k,r?.[k])}</td><td>${r?.n??'—'}</td>`;
  }).join('')}<td>${t?t.seconds.toFixed(1)+' s':'—'}</td></tr>`;
 }).join('')}</tbody></table></div>
 ${notice('Historical AUC eligibility varies with resolution. Sensitivity and specificity use a fixed slide subset. Timings come from an earlier benchmark on 34 AccessPath and 74 H&E slides and exclude model loading and GPU waits.')}</section></div>`;
}
function probeRows(){
 return data.probes.filter(r=>r.scale===state.probeScale&&r.direction.endsWith('>'+state.probeTarget));
}
function probesPage(){
 const rows=probeRows(),directions=[...new Set(rows.map(r=>r.direction))];
 const sources={ap:'AccessPath',he:'Clinical H&E',both:'both modalities'};
 const inputs=[...new Set(rows.map(r=>r.u))];
 return title('Frozen UNI2-h','Breast and head &amp; neck tissue · Patient-grouped, five-fold linear probes',tabs('probeTarget',domainName,'Test modality'))+
 `<div class="stack"><section class="box">${head('Linear probe AUC',`Tested on ${domainName[state.probeTarget]} · Eligible patients follow each score`,options('probeScale',{'1':'Context 1×','2':'Context 2×','4':'Context 4×','8':'Context 8×',concat:'All scales combined'},'Feature context')+exportButton())}
 <div class="tablewrap"><table><thead><tr><th>Input</th>${directions.map(d=>`<th>Trained on ${sources[d.split('>')[0]]}</th>`).join('')}</tr></thead><tbody>${inputs.map(u=>`<tr><td>${u} µm</td>${directions.map(d=>{
 const r=rows.find(x=>x.u===u&&x.direction===d);
 return `<td>${r.auc.toFixed(3)} <span class="small"> / ${r.n}</span></td>`;
 }).join('')}</tr>`).join('')}</tbody></table></div>${notice('The encoder was frozen. A logistic regression model learned from sampled tile embeddings. This analysis reports patient-mean AUC only.')}</section>
 <div class="columns equal"><section class="box pad prose"><h2>What the probe measures</h2><p>These results show how well a linear classifier separates tumour from non-tumour using UNI2-h features from the 42-fold study. Training and testing used separate patient groups.</p><p>Changing the context changes the field of view. The combined feature set is available only at 1.1 µm. The full segmentation model uses a different head, split and tile sample.</p></section>
 <section class="box pad prose"><h2>Matched vanilla UNI2-h benchmark &nbsp; <span class="tag">To do</span></h2><p>Use the same 44 outer patient folds, strict reference tiles and inner-validation splits as the current models. Fit a linear head on frozen, single-scale features for each input resolution.</p><p>Report patient-mean AUC, sensitivity and specificity at 0.5 and at a validation-selected cutoff. Compare the same eligible patients with the segmentation head.</p></section></div></div>`;
}
function methods() {
 const dialog=Q('#dialog');
 dialog.innerHTML=`<div class="head"><h2>Study methods</h2><button class="solo" data-action="close" aria-label="Close methods">${icon('close')}</button></div>
 <div class="pad info prose"><h3>44-fold evaluation</h3><p>The study used 242 labelled slides in the training pool. Each fold excluded one patient. The 140 held-out clinical slides include 43 AccessPath and 97 clinical H&amp;E slides. Each slide uses its corresponding held-out model. The 44-member ensemble is reserved for unseen patients.</p>
 <p>Each model trained for ten epochs with 900 windows per epoch. Joint training allocated 225 per resolution. Checkpoints were selected by inner-validation ROC AUC, averaged across resolutions for the joint model.</p>
 <h3>Reading the overview</h3><p>The current joint model uses 2.2 µm inputs. The overview and milestones use the same sensitivity and specificity setting. ${rateNote()} Change it on Milestones. AUC is independent of the cutoff. Each patient contributes equally after pooling their slides within modality.</p>
 <p>The five dated milestones show the baseline, the 35-fold expansion, the first joint model and the two larger joint studies. The first two use 1.1 µm and the joint models use 2.2 µm. The plot spaces study completion dates equally. The dashed segment marks the change to strict labels for AUC and fixed-cutoff rates.</p>
 <h3>Reference labels and cutoffs</h3><p>Strict scoring requires at least 25% tumour on tissue for a positive tile and excludes ignored tiles. Historical runs counted indeterminate tissue as non-tumour during evaluation, although it was ignored in training.</p>
 <p>At the fixed cutoff, P(tumour) &gt; 0.5 counts as positive. Validation cutoffs maximize balanced accuracy on inner validation for each fold. The retrospective Youden method uses held-out labels, includes indeterminate tissue as negative and requires both classes. It selects the first ROC threshold maximizing Youden’s J (sensitivity + specificity − 1) for each patient and modality, then scores P(tumour) &gt; threshold. Patients with only one class contribute to neither Youden rate. This is a retrospective estimate, since the same labels determine and evaluate the cutoff. AUC always uses the original study’s labels. The resolution map and sweep instead use per-slide Youden cutoffs.</p>
 ${Object.entries(defs).map(([k,d])=>`<h3>${metrics[k]}</h3><p>${esc(d)}</p>`).join('')}
 <h3>Study records</h3><p>Results cover breast and head &amp; neck tissue. Saved reports supply the baseline and 35-fold results. The joint pilot used equally weighted validation AUC and Dice for checkpoint selection. The 42-fold and 44-fold studies used validation AUC. Changes in eligibility and cohort composition affect direct comparisons.</p>
 ${local?'<h3>Slide review</h3><p>The viewer uses the November specimen tracker for tissue categories and preserves the saved fold groupings. Images are reduced previews. Each overlay uses the native coordinate system. Counts cover the entire scored grid. Supplied class names are shown as recorded. Reference tiles and contours can differ because of pooling, ignored tissue and the tumour-area rule.</p>':''}</div>`;
 dialog.showModal();
}
function downloadCSV(){
 let rows, page=activePage();
 if(page==='probes') rows=probeRows().map(r=>({input_um:r.u,context:r.scale,train_to_test:r.direction,auc:r.auc,eligible_patients:r.n}));
 else if(page==='resolution'){
  const k=state.sweepMetric,metricTabs=rateTabs();
  rows=(k==='auc'?data.sweep:data.rates.map(slideRates)).filter(r=>r.domain===state.domain).map(r=>({domain:r.domain,training:r.train,input_um:r.u,metric:metricTabs[k],value:r[k],slides:r.n,rate_cutoff:k==='auc'?'':state.mode==='leo'?'Retrospective Youden per slide':'0.5',mean_seconds_separate_benchmark:data.timing.find(t=>t.u===r.u&&t.domain===r.domain)?.seconds??''}));
 } else {
  const mode=state.mode;
  rows=ordered(historyRows(),mode).map(r=>{
   const row={study:families[r.id],study_date:r.date,model:nameOf(r),domain:r.domain,input_um:r.u,folds:r.folds,selection:r.rule,labels:r.rule==='historical'?'legacy':mode==='leo'?'strict AUC, indeterminate as negative for rates':'strict',sensitivity_specificity_cutoff:mode==='leo'?'Retrospective Youden per patient and modality':modeNames[mode]};
   row.overlap_cutoff=0.5;
   for(const k of ['auc','sens','spec','dice','iou','ap']){
    const policy=metricMode(k,mode);
    row[metrics[k]]=r[policy]?.[k]?.[0]??'';row[k+'_n']=r[policy]?.[k]?.[1]??'';
   }
   return row;
  });
 }
 if(!rows.length)return;
 const asCsv=arr=>arr.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(',');
 const text=[asCsv(Object.keys(rows[0])),...rows.map(r=>asCsv(Object.values(r)))].join('\r\n');
 const a=document.createElement('a');
 a.download=`AccessPath-${page}-${page==='probes'?state.probeTarget:state.domain}.csv`;
 a.href=URL.createObjectURL(new Blob(['\ufeff',text],{type:'text/csv;charset=utf-8'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
const tip=Q('#tip');
function hideTip(){tip.hidden=true}
function showTip(el,x,y) {
 tip.textContent=el.dataset.tip;tip.hidden=false;
 const rect=el.getBoundingClientRect();
 x=x??(rect.left+rect.width/2);y=y??rect.bottom;
 tip.style.left=Math.max(8,Math.min(innerWidth-tip.offsetWidth-10,x+12))+'px';
 tip.style.top=Math.max(8,y+tip.offsetHeight+22>innerHeight?y-tip.offsetHeight-15:y+14)+'px';
}
document.addEventListener('pointermove',e=>{
 const el=e.target.closest('[data-tip]');
 if(el)showTip(el,e.clientX,e.clientY);else hideTip();
});
document.addEventListener('pointerout',e=>{if(e.target.closest('[data-tip]')) hideTip()});
document.addEventListener('focusin',e=>{if(e.target.dataset.tip) showTip(e.target)});
document.addEventListener('focusout',hideTip);
window.addEventListener('scroll',hideTip,true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'){hideTip();Q('.more').open=false}});
document.addEventListener('click',e=>{if(!e.target.closest('.more summary'))Q('.more').open=false});
let observer;
function render(){
 hideTip();
 const page=Object.hasOwn(pages,activePage())?activePage():'overview';
 document.title='AccessPath · '+pages[page];navigation(page);
 observer?.disconnect();
 if(local)window.review.cancel();
 if(pagesApi){
  Q('#api-inference').hidden=!data||page!=='run';
  Q('#main').hidden=Boolean(data&&page==='run');
  if(!data){
   const message=pagesMessage||(pagesApi.configured?'Sign in with your invited institutional account.':'The study API and institutional sign-in are awaiting configuration.');
   const heading=page==='overview'?'Study overview':pages[page];
   const description=page==='slides'||page==='run'?'Whole-slide predictions and annotation review':'AccessPath research dashboard';
   Q('#main').innerHTML=title(heading,description)+
    `<section class="box inference-actions"><div><h2>Study access</h2><p role="status">${esc(message)}</p></div>
    ${pagesApi.configured?'<button class="btn primary" data-action="study-sign-in">Sign in</button>':''}</section>`;
   return;
  }
  if(page==='run'){
   Q('#main').replaceChildren();
   return;
  }
 }
 Q('#main').innerHTML=({overview,history:historyPage,resolution:resolutionPage,probes:probesPage,slides:()=>local?window.review.page():viewerIntro(true)})[page]();
 if(Q('#history-plot')){observer=new ResizeObserver(drawHistory);observer.observe(Q('#history-plot'));drawHistory()}
 if(local)window.review.mount();
}
async function startDashboard(){
 if(pagesApi?.configured){
  try{
   if(await pagesApi.finishSignIn()){
    [pagesUser,data]=await Promise.all([pagesApi.json('/api/me'),pagesApi.json('/api/metrics')]);
    document.dispatchEvent(new Event('accesspath-api-ready'));
   }
  }catch(error){pagesMessage=error.message;}
 }
 render();
}
async function loadStudySlides(){
 if(loadingStudySlides||!pagesUser?.reviewer)return;
 loadingStudySlides=true;
 pagesMessage='';
 render();
 try{
  const {slides}=await pagesApi.json('/api/study/slides');
  if(!slides.length)pagesMessage='The study team has not granted this dashboard access to any saved slides yet.';
  else openReview(window.pagesReviewSource(slides));
 }catch(error){pagesMessage=error.message;}
 finally{loadingStudySlides=false;render();}
}
function update(key,v){
 state[key]=v;
 if(key==='mode'){state.sort='';state.desc=true}
 render();
}
document.addEventListener('change',e=>{
 if(e.target.matches('select[data-key]')) update(e.target.dataset.key,e.target.value);
});
document.addEventListener('click',e=>{
 const el=e.target.closest('button');
 if(!el)return;
 const d=el.dataset;
 if(d.key)update(d.key,d.value);
 else if(d.action==='study-sign-in')pagesApi.signIn().catch(error=>{pagesMessage=error.message;render()});
 else if(d.action==='load-study-slides')loadStudySlides();
 else if(d.action==='methods'&&data)methods();
 else if(d.action==='choose')Q('#review-file').click();
 else if(d.action==='close')Q('#dialog').close();
 else if(d.action==='export')downloadCSV();
 else if(d.sort){state.desc=state.sort===d.sort?!state.desc:true;update('sort',d.sort)}
 else if(d.cell){
  state.cell=d.cell;
  if(activePage()!=='resolution')location.hash='resolution';else render();
 }
 else if(el.classList.contains('inf'))showTip(el);
});
Q('#dialog').addEventListener('click',e=>{if(e.target===Q('#dialog'))e.target.close()});
window.addEventListener('hashchange',()=>{state.sort='';render();scrollTo(0,0)});
window.addEventListener('DOMContentLoaded',startDashboard);
