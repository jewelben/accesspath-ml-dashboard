'use strict';
// A local file or the offline viewer provides the data. No slide paths are hosted.
function openReview(source){
 const {slides}=source;
 const types={anno:'Annotation overlay',prob:'Probability map',pred:'Binary mask',truth:'Reference mask',error:'Classification errors',base:'Tissue image'};
 const colors=['#00907b','#dc4550','#386eae','#ffab30'], codes=['TP','FP','TN','FN'];
 const phrases=['True positive','False positive','True negative','False negative'];
 const binary=['#cc3e73','#33699d'];
 const stop=[[23,18,54],[67,49,154],[150,59,156],[227,84,104],[255,153,73],[255,241,160]];
 const palette=Array.from({length:256},(_,i)=>{
   const f=i/255*5,a=Math.min(4,Math.floor(f));
   return 'rgb('+stop[a].map((v,k)=>Math.round(v+(stop[a+1][k]-v)*(f-a))).join(',')+')';
 });
 let chosen=slides.find(s=>s.domain==='ap'&&s.annotated&&s.results.j22.leo)||slides[0];
 if(source.remote&&!slides.some(s=>s.domain===state.domain))state.domain=chosen.domain;
 let fitOnLoad=true;
 let generation=0, loaded, observer, thumbnailObserver, raf, expanded=-1, hidden=new Set(), lastDomain, savedList=0;
 const thumbnails=new Map();
 let cx=.5,cy=.5,zoom=1,threshold=.5,opacity=.73,pan=null,tile=null,leoSlide=false;
 let search='', tissue='', sort='fold', annotation='', previewMode='prob';
 const panels=['anno','prob','pred'];
 const norm=(val,lo,hi)=>Math.max(lo,Math.min(hi,val));
 const annotateColor=(i,text)=>`<span><i style="background:${i}"></i>${text}</span>`;
 const viewKey=()=>state.model;
 const summary=s=>s.results[viewKey()];
 const shortDomain=s=>s.domain==='ap'?'AccessPath':'Clinical H&E';
 const num=n=>n.toLocaleString('en-US');
 const strRate=(n,d)=>d?pct(n/d):'—';
 const slidesInDomain=()=>slides.filter(s=>s.domain===state.domain);
 function sync(){
  if(source.remote&&!slides.some(s=>s.domain===state.domain))state.domain=chosen.domain;
  if(lastDomain!==state.domain || chosen.domain!==state.domain){
   const list=slidesInDomain();
   chosen=list.find(s=>s.patient===chosen.patient&&s.annotated) || list.find(s=>s.annotated) || list[0];
   search='';tissue='';annotation='';savedList=0;lastDomain=state.domain;fitOnLoad=true;hidden.clear();zoom=1;cx=cy=.5;
  }
 }
 function filtered(){
  const q=search.trim().toLowerCase();
  const list=slidesInDomain().filter(s=>(!tissue||s.tissue===tissue)&&(!q||(s.name+' '+s.patient).toLowerCase().includes(q))&&
    (!annotation || (annotation==='present'?s.annotated:!s.annotated)));
  if(sort==='low')list.sort((a,b)=>(summary(a).auc??2)-(summary(b).auc??2));
  if(sort==='fp')list.sort((a,b)=>summary(b).counts[1]-summary(a).counts[1]);
  if(sort==='fn')list.sort((a,b)=>summary(b).counts[3]-summary(a).counts[3]);
  return list;
 }
 function nextButtons(list){
  const i=list.indexOf(chosen);
  return `<button class="solo" data-review="prev" aria-label="Previous slide" ${i<=0?'disabled':''}>${icon('prev')}</button><button class="solo" data-review="next" aria-label="Next slide" ${i<0||i===list.length-1?'disabled':''}>${icon('next')}</button>`;
 }
 function canvas(type){
  return `<div class="stage"><canvas aria-label="${types[type]} for ${esc(chosen.name)}" data-layer="${type}"></canvas><span class="cross" hidden></span></div>`;
 }
 function preview(){
  sync();
  const list=slidesInDomain();
  return `<section class="box peek">${head('Slide review',`${esc(chosen.patient)} · ${esc(chosen.tissue)} tissue · ${chosen.domain==='ap'?'AP':'H&E'}`,nextButtons(list))}
   ${canvas(previewMode)}<div class="panel-legend preview-legend" data-legend="${previewMode}"></div>
   <div class="row spread"><div class="tabs sm">${Object.entries({prob:'Probability',anno:'Contours',pred:'Mask'}).map(([k,v])=>`<button data-peek="${k}" class="${k===previewMode?'on':''}">${v}</button>`).join('')}</div><a href="#slides" class="textlink">Open inference →</a></div></section>`;
 }
 function choices(values,v){
  return Object.entries(values).map(([key,t])=>`<option value="${esc(key)}" ${v===key?'selected':''}>${esc(t)}</option>`).join('');
 }
 function sidebar(){
  return `<aside class="box"><div class="find">
   <div class="row spread"><h3>Slide library</h3><span class="small" id="matches"></span></div>
   <input type="search" id="findslide" aria-label="Search patient or slide" placeholder="Patient or slide ID" value="${esc(search)}">
   <details class="filters" ${tissue||annotation||sort!=='fold'?'open':''}><summary>Filter &amp; sort</summary>
   <select class="compact" id="tissue" aria-label="Filter tissue">${choices({'':'All tissues',Breast:'Breast','Head and neck':'Head and neck'},tissue)}</select>
   <select class="compact" id="annotated" aria-label="Supplied contours">${choices({'':'All annotations',present:'With contours',missing:'No contours'},annotation)}</select>
   <select class="compact" id="order" aria-label="Sort slides">${choices({fold:'Patient order',low:'Lowest AUC first',fp:'Most false positives (0.5)',fn:'Most false negatives (0.5)'},sort)}</select>
   </details></div><div class="slide-list" aria-label="Matching slides"></div></aside>`;
 }
 function showList(restore=false) {
  const list=filtered(), el=Q('.slide-list');
  if(!el)return;
  Q('#matches').textContent=list.length+' / '+slidesInDomain().length;
  el.innerHTML=list.length?list.map(s=>`<button class="case ${s===chosen?'on':''}" data-slide="${s.id}" title="${esc(s.name)}" aria-pressed="${s===chosen}">
   <img loading="lazy" ${source.remote?'data-thumb="'+esc(s.id)+'"':'src="'+source.image(s,'thumb')+'"'} alt=""><span><span class="case-id"><strong>${esc(s.patient)}</strong><small>AUC ${fmt('auc',summary(s).auc)}</small></span>
   <small>${esc(s.tissue)} tissue</small><small>${esc(s.name)}</small></span></button>`).join(''):'<p class="pad sub">No matching slides. <button class="textlink" data-review="clear">Clear filters</button></p>';
  if(source.remote){
   thumbnailObserver?.disconnect();
   thumbnailObserver=new IntersectionObserver(entries=>{
    for(const entry of entries){
     if(!entry.isIntersecting)continue;
     const img=entry.target,id=img.dataset.thumb;
     thumbnailObserver?.unobserve(img);
     if(!thumbnails.has(id)){
      thumbnails.set(id,source.thumbnail(list.find(s=>s.id===id)).then(blob=>URL.createObjectURL(blob))
       .catch(()=>{thumbnails.delete(id);return '';}));
     }
     thumbnails.get(id).then(url=>{if(url&&img.isConnected)img.src=url});
    }
   },{root:el,rootMargin:'120px'});
   el.querySelectorAll('[data-thumb]').forEach(img=>thumbnailObserver.observe(img));
  }
  const bar=Q('#move');
  bar.innerHTML=nextButtons(list.includes(chosen)?list:[]);
  el.scrollTop=restore?savedList:0;el.scrollLeft=restore?savedList:0;
  const active=Q('.case.on');
  if (restore && active){
   const rect=active.getBoundingClientRect(),pane=el.getBoundingClientRect();
   if(el.scrollHeight>el.clientHeight && (rect.top<pane.top || rect.bottom>pane.bottom))el.scrollTop+=rect.top-pane.top-pane.height/2+rect.height/2;
   if(el.scrollWidth>el.clientWidth && (rect.left<pane.left || rect.right>pane.right))el.scrollLeft+=rect.left-pane.left-pane.width/2+rect.width/2;
  }
 }
 function cells() {
  return panels.map((k,i)=>expanded!==-1&&expanded!==i?'':`<section class="tile-panel">
    <div class="panel-tools"><select aria-label="Panel ${i+1} layer" data-panel="${i}">${choices(types,k)}</select>
    <button class="solo" data-expand="${i}" aria-label="${expanded===i?'Restore three panels':'Enlarge '+types[k]}">${icon(expanded===i?'close':'expand')}</button></div>
    ${canvas(k)}<div class="panel-legend" data-legend="${k}"></div></section>`).join('');
 }
 function page(){
  sync();
  const point=summary(chosen).leo;
  if(!point)leoSlide=false;
  return title('Inference','44-fold study · '+slides.length+' held-out slides',modality()+modelMenu()+(source.file?'<button class="btn" data-review="disconnect">Close file</button>':'')+inferenceLink())+
   `<div class="review-shell">${sidebar()}<div class="review-work">
   <section class="box"><div class="review-top"><div>
   <div class="row"><h2>${esc(chosen.patient)} · ${esc(chosen.tissue)} tissue</h2><span class="tag">${shortDomain(chosen)}</span></div>
   <p class="sub">${esc(chosen.name)} · Epoch ${summary(chosen).epoch}</p></div><div class="actions" id="move"></div></div>
   <div class="review-controls"><div class="row">
    <button class="solo" data-review="minus" aria-label="Zoom out">${icon('minus')}</button><span class="small" id="zoom">${Math.round(zoom*100)}%</span><button class="solo" data-review="plus" aria-label="Zoom in">${icon('plus')}</button>
    <button class="btn compact" data-review="fit">Fit slide</button><button class="btn compact" data-review="bounds">Fit tissue</button></div>
    <label>Overlay <input type="range" id="opacity" value="${Math.round(opacity*100)}" min="0" max="100" step="1"><output id="opacityOut">${Math.round(opacity*100)}%</output></label>
    ${leoSlide?`<span class="small">Cutoff ${point[0].toFixed(5)} · per slide</span>`:`<label>Cutoff <input type="range" id="threshold" min="0" max="1" step=".01" value="${threshold}"><output id="thresholdOut">${threshold.toFixed(2)}</output></label>`}
    <button class="btn compact" data-review="leo" aria-pressed="${leoSlide}" ${point?'':'disabled'} ${tipAttr(point?'Retrospective Youden cutoff for this slide. Indeterminate tissue counts as non-tumour. Click again to restore the slider.':'Youden requires both tumour and non-tumour tiles.')}>Auto cutoff${point?'':' · unavailable'}</button>
    <button class="textlink" data-review="reset">Reset</button>
   </div>
   <div class="panels ${expanded>=0?'full':''}">${cells()}</div><div class="tracker" id="tracker">Loading slide…</div></section>
   <section class="box" id="scores"></section>
   </div></div>`;
 }
 function cancel(){
  generation++;observer?.disconnect();thumbnailObserver?.disconnect();cancelAnimationFrame(raf);pan=null;tile=null;
  const list=Q('.slide-list');
  if(list)savedList=list.scrollTop||list.scrollLeft;
 }
 function isPreview(){return !!Q('.peek')}
 function useLeo(){return !isPreview() && leoSlide && !!summary(chosen).leo}
 async function mount(){
  if(!Q('canvas[data-layer]'))return;
  showList(true);
  const token=generation,s=chosen,key=viewKey(),withIgnored=useLeo();
  try {
   if(!loaded||loaded.s!==s||loaded.key!==key||loaded.withIgnored!==withIgnored){
    const image=new Image();
    const decode=async()=>{
     if(!source.remote){image.src=source.image(s,'slide');await image.decode();return;}
     const url=URL.createObjectURL(await source.preview(s));
     try{image.src=url;await image.decode();}finally{URL.revokeObjectURL(url);}
    };
    const [,annotationData,g]=await Promise.all([decode(),source.contours(s),source.grid(s,key)]);
    if(token!==generation)return;
    const paths=annotationData.map(group=>{
     const path=new Path2D();
     for(const [closed,xy] of group.paths){
      path.moveTo(xy[0],xy[1]);
      for(let i=2;i<xy.length;i+=2)path.lineTo(xy[i],xy[i+1]);
      if(closed)path.closePath();
     }
     return {path,color:group.color,label:group.label};
    });
    if(withIgnored){
     g.tiles=g.tiles.concat(g.ignored);
     g.scores=g.scores.concat(g.ignoredScores);
    }
    loaded={s,key,withIgnored,image,paths,g,lookup:new Map(g.tiles.map((n,i)=>[Math.abs(n)-1,i]))};
   }
   if(token!==generation)return;
   refreshMaps();
   legends();
   if(!isPreview()){
    if(fitOnLoad){[cx,cy,zoom]=bounds(Q('canvas'));fitOnLoad=false}
    tracker();
   }
   observer=new ResizeObserver(schedule);
   document.querySelectorAll('.stage').forEach(c=>observer.observe(c));
   paint();
  } catch(e) {
   if(token===generation) document.querySelectorAll('.stage').forEach(c=>c.innerHTML='<p class="pad">Unable to load this local slide. Check the review bundle.</p>');
   console.error(e);
  }
 }
 const currentThreshold=()=>isPreview()?.5:useLeo()?summary(chosen).leo[0]:threshold;
 const thresholdLabel=()=>currentThreshold().toFixed(useLeo()?5:2);
 function refreshMaps(){
  if (!loaded || loaded.s!==chosen || loaded.key!==viewKey()) return;
  const {g}=loaded;
  const layers={};
  for(const k of ['truth','pred','prob','error']){
   const c=document.createElement('canvas');c.width=g.cols;c.height=Math.ceil(chosen.height/g.step);
   layers[k]=c.getContext('2d');
  }
  const counts=[0,0,0,0],t=currentThreshold();
  let minx=g.cols,maxx=0,miny=1e6,maxy=0;
  for(let i=0;i<g.tiles.length;i++){
   const idx=Math.abs(g.tiles[i])-1, x=idx%g.cols, y=Math.floor(idx/g.cols);
   const ref=g.tiles[i]>0,p=g.scores[i],pred=p>t,code=pred?(ref?0:1):(ref?3:2);
   counts[code]++; minx=Math.min(minx,x);miny=Math.min(miny,y);maxx=Math.max(maxx,x+1);maxy=Math.max(maxy,y+1);
   const ink=[binary[ref?0:1],binary[pred?0:1],palette[Math.round(p*255)],colors[code]];
   let j=0;
   for(const k in layers){const ctx=layers[k];ctx.fillStyle=ink[j++];ctx.fillRect(x,y,1,1)}
  }
  loaded.maps=layers;loaded.bounds=[minx*g.step,miny*g.step,maxx*g.step,maxy*g.step];
  if(!isPreview())scores(counts);
 }
 function scores([tp,fp,tn,fn]){
  const vals=[fmt('auc',summary(chosen).auc),strRate(tp,tp+fn),strRate(tn,tn+fp),2*tp+fp+fn?(2*tp/(2*tp+fp+fn)).toFixed(3):'—'];
  const fields=['Slide AUC','Sensitivity','Specificity','Dice'];
  const policy=useLeo()?' · retrospective per-slide Youden · indeterminate tissue counted as non-tumour':threshold===.5?' · strict labels':' · exploratory cutoff · strict labels';
  Q('#scores').innerHTML=`<div class="slide-scores">${fields.map((name,i)=>`<div><div class="small">${name}</div><strong>${vals[i]}</strong></div>`).join('')}</div>
  <div class="scorecounts"><span>${num(tp+tn+fp+fn)} scored tiles</span>${[tp,fp,tn,fn].map((v,i)=>`<span><i class="dot" style="--dot:${colors[i]}"></i>${codes[i]} ${num(v)}</span>`).join('')}<span class="muted">P(tumour) &gt; ${currentThreshold().toFixed(useLeo()?5:2)}${policy}</span></div>`;
 }
 function legends(){
  document.querySelectorAll('[data-legend]').forEach(box=>{
   const k=box.dataset.legend;
   const legend={
    anno:loaded.paths.length?loaded.paths.map((a,i)=>`<button data-contour="${i}" aria-pressed="${!hidden.has(i)}" class="${hidden.has(i)?'off':''}"><i style="background:${a.color}"></i>${esc(a.label)}</button>`).join(''):'No supplied contours',
    prob:'<span>0</span><div class="prob-bar"></div><span>1</span><span>P(tumour)</span>',
    error:codes.map((v,i)=>annotateColor(colors[i],v)).join('')+'<span>Cutoff '+thresholdLabel()+'</span>',
    truth:annotateColor(binary[0],'Tumour')+annotateColor(binary[1],'Non-tumour'),
    base:'Tissue preview · No overlays'
   };
   legend.pred=legend.truth+'<span>Cutoff '+thresholdLabel()+'</span>';
   box.innerHTML=legend[k];
  });
 }
 function bounds(canvas){
  const [x1,y1,x2,y2]=loaded.bounds;
  if(x2<=x1 || y2<=y1)return [.5,.5,1];
  const w=canvas.clientWidth,h=canvas.clientHeight,s=chosen;
  const z=.91*Math.min(w/(x2-x1),h/(y2-y1))/Math.min(w/s.width,h/s.height);
  return [(x1+x2)/2/s.width,(y1+y2)/2/s.height,Math.max(1,z)];
 }
 function paint(){
  if(!loaded || loaded.s!==chosen || loaded.key!==viewKey())return;
  const {s,image,g,paths,maps}=loaded;
  document.querySelectorAll('canvas[data-layer]').forEach(canvas=>{
   const k=canvas.dataset.layer,w=canvas.clientWidth,h=canvas.clientHeight;
   if (!w || !h)return;
   const d=Math.min(devicePixelRatio||1,2);
   canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
   const ctx=canvas.getContext('2d'),[mx,my,z]=isPreview()?bounds(canvas):[cx,cy,zoom];
   const scale=Math.min(w/s.width,h/s.height)*z,ox=w/2-mx*s.width*scale,oy=h/2-my*s.height*scale;
   canvas.view={scale,ox,oy};
   ctx.setTransform(scale*d,0,0,scale*d,ox*d,oy*d);
   ctx.imageSmoothingQuality='high';ctx.drawImage(image,0,0,s.width,s.height);
   ctx.globalAlpha=isPreview()?.76:opacity;
   if(k==='anno'){
    ctx.lineJoin='round';ctx.lineCap='round';
    paths.forEach((a,i)=>{
     if(hidden.has(i))return;
     ctx.lineWidth=3/scale;ctx.strokeStyle='rgba(25,25,34,.55)';ctx.stroke(a.path);
     ctx.lineWidth=1.7/scale;ctx.strokeStyle=a.color;ctx.stroke(a.path);
    });
   } else if(maps[k]){
    const layer=maps[k].canvas;
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(layer,0,0,layer.width*g.step,layer.height*g.step);
   }
  });
  if(Q('#zoom'))Q('#zoom').textContent=Math.round(zoom*100)+'%';
  highlight();
 }
 function schedule(){cancelAnimationFrame(raf);raf=requestAnimationFrame(paint)}
 function tracker(){
  const el=Q('#tracker');if(!el)return;
  if(!tile){el.textContent='Drag to pan · Scroll to zoom · Hover over a tile to inspect all panels';return}
  const {g,lookup}=loaded,i=lookup.get(tile.y*g.cols+tile.x);
  const base=`Column ${tile.x+1} · Row ${tile.y+1}`;
  if(i===undefined){el.textContent=base+' · Outside scored tissue';return}
  const gt=g.tiles[i]>0,p=g.scores[i],pred=p>currentThreshold(),code=pred?(gt?0:1):(gt?3:2);
  const label=gt?'tumour':loaded.withIgnored&&i>=g.tiles.length-g.ignored.length?'non-tumour (indeterminate)':'non-tumour';
  el.innerHTML=`${base} &nbsp; · &nbsp; Reference <b>${label}</b> &nbsp; · &nbsp; P(tumour) <b>${p.toFixed(5)}</b> &nbsp; · &nbsp; <i class="dot" style="--dot:${colors[code]}"></i>${phrases[code]} · cutoff ${thresholdLabel()}`;
 }
 function highlight(){
  document.querySelectorAll('.cross').forEach(c=>{
   const view=c.previousElementSibling.view;
   c.hidden=!tile||!view;
   if(c.hidden)return;
   const step=loaded.g.step*view.scale;
   Object.assign(c.style,{width:step+'px',height:step+'px',left:view.ox+tile.x*step+'px',top:view.oy+tile.y*step+'px'});
  });
 }
 function changeZoom(value,c,px,py){
  const z=norm(value,1,24);
  if(c&&c.view){
   const f=(1-zoom/z)/c.view.scale;
   cx=norm(cx+f*(px-c.clientWidth/2)/chosen.width,0,1);
   cy=norm(cy+f*(py-c.clientHeight/2)/chosen.height,0,1);
  }
  zoom=z;if(z===1)cx=cy=.5;
  tile=null;tracker();schedule();
 }
 function openSlide(s){
  if(!s)return;
  chosen=s;fitOnLoad=true;hidden.clear();cx=cy=.5;zoom=1;
  render();
 }
 document.addEventListener('input',e=>{
  const el=e.target;
  if(el.id==='findslide'){search=el.value;showList()}
  if(el.id==='opacity'){opacity=+el.value/100;Q('#opacityOut').textContent=el.value+'%';schedule()}
  if(el.id==='threshold'){
   threshold=+el.value;Q('#thresholdOut').textContent=threshold.toFixed(2);
   if(loaded?.s===chosen && loaded.key===viewKey() && !loaded.withIgnored){refreshMaps();legends();tracker();schedule()}
  }
 });
 document.addEventListener('change',e=>{
  const el=e.target;
  if(el.id==='tissue'){tissue=el.value;showList()}
  if(el.id==='annotated'){annotation=el.value;showList()}
  if(el.id==='order'){sort=el.value;showList()}
  if(el.dataset.panel!=null){panels[+el.dataset.panel]=el.value;render()}
 });
 document.addEventListener('click',e=>{
  if(e.target.closest('.peek .stage')){location.hash='slides';return}
  const btn=e.target.closest('button');if(!btn)return;
  const d=btn.dataset;
  if(d.slide){openSlide(slides.find(s=>s.id===d.slide));return}
  if(d.peek){previewMode=d.peek;render();return}
  if(d.expand!=null){expanded=expanded===+d.expand?-1:+d.expand;render();return}
  if(d.contour!=null){
   const i=+d.contour;
   if(hidden.has(i))hidden.delete(i);else hidden.add(i);
   legends();schedule();return;
  }
  if(!d.review)return;
  const list=isPreview()?slidesInDomain():filtered(),index=list.indexOf(chosen);
  switch(d.review){
   case 'prev':openSlide(list[index-1]);break;
   case 'next':openSlide(list[index+1]);break;
   case 'plus':changeZoom(zoom*1.45);break;
   case 'minus':changeZoom(zoom/1.45);break;
   case 'fit':changeZoom(1);break;
   case 'bounds':if(loaded?.s===chosen){[cx,cy,zoom]=bounds(Q('canvas'));schedule()}break;
   case 'leo':leoSlide=!leoSlide;render();break;
   case 'disconnect':location.reload();break;
   case 'reset':fitOnLoad=true;leoSlide=false;zoom=1;cx=cy=threshold=.5;opacity=.73;expanded=-1;hidden.clear();panels.splice(0,3,'anno','prob','pred');render();break;
   case 'clear':tissue=search=annotation='';render();break;
  }
 });
 const isCanvas=e=>e.target.matches('.panels canvas')&&e.target.view&&loaded?.s===chosen;
 document.addEventListener('wheel',e=>{
  if(!isCanvas(e))return;
  e.preventDefault();changeZoom(zoom*Math.exp(-norm(e.deltaY,-120,120)*.003),e.target,e.offsetX,e.offsetY);
 },{passive:false});
 document.addEventListener('pointerdown',e=>{
  if(!isCanvas(e))return;
  pan={x:e.clientX,y:e.clientY,cx,cy};e.target.setPointerCapture(e.pointerId);e.target.classList.add('moving');
 });
 for(const name of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(name,e=>{
  if(!pan)return;
  pan=null;e.target.classList.remove('moving');
 });
 document.addEventListener('pointermove',e=>{
  if(!isCanvas(e))return;
  const {scale,ox,oy}=e.target.view;
  if(pan){
   cx=norm(pan.cx-(e.clientX-pan.x)/scale/chosen.width,0,1);
   cy=norm(pan.cy-(e.clientY-pan.y)/scale/chosen.height,0,1);
   tile=null;schedule();
  } else {
   const g=loaded.g,x=Math.floor((e.offsetX-ox)/scale/g.step),y=Math.floor((e.offsetY-oy)/scale/g.step);
   tile=x>=0&&x<g.cols&&y>=0&&y*g.step<chosen.height?{x,y}:null;
   highlight();
  }
  tracker();
 });
 document.addEventListener('pointerout',e=>{
  if(!isCanvas(e))return;tile=null;tracker();highlight();
 });
 window.review={preview,page,cancel,mount};
 local=true;
}
