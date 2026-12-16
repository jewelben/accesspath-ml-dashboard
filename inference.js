(()=>{
'use strict';

const get = id => document.getElementById(id);
const embedded = get('api-inference');
const api = window.accesspathApi;
const apiFetch = (path, options) => api ? api.request(path,options) : fetch(path,options);
const canvases = [...(embedded||document).querySelectorAll('canvas')];
const layers = [document.createElement('canvas'), document.createElement('canvas')];
const palette = [[28,25,59],[92,59,162],[184,73,149],[247,130,85],[255,242,171]];
const colours = Array.from({length:256}, (_, n) => {
 const scaled=4*n/255, first=Math.min(3,Math.floor(scaled)), fraction=scaled-first;
 return palette[first].map((v,i)=>Math.round(v*(1-fraction)+palette[first+1][i]*fraction));
});
let id, upload, run, timer, expiryTimer, grid, image, gesture;
let zoom=1, centerX=.5, centerY=.5;
let annotationPaths=[], annotationOverlays=[], annotationRead=0;
const annotationPalette=['#60f0e5','#ffd438','#ff6ba8','#76b7ff','#ff9755','#99e77a'];

function status(message){get('status').textContent=message;}
function readAnnotation(fileText, extension){
 const paths=[];
 const fallback=new Map();
 function add(points,closed,label,colour){
  if(!Array.isArray(points)||points.length<(closed?3:2)||
     !points.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])))return;
  if(!fallback.has(label))fallback.set(label,annotationPalette[fallback.size%annotationPalette.length]);
  paths.push({points,closed,label,colour:colour||fallback.get(label)});
 }
 if(extension==='xml'){
  if(/<!DOCTYPE|<!ENTITY/i.test(fileText))throw Error('Choose a standard ImageScope XML export.');
  const xml=new DOMParser().parseFromString(fileText,'application/xml');
  if(xml.querySelector('parsererror'))throw Error('The ImageScope XML could not be read.');
  for(const annotation of xml.getElementsByTagName('Annotation')){
   const attributes=[...annotation.getElementsByTagName('Attribute')];
   const label=(attributes.find(a=>a.getAttribute('Name')?.toLowerCase()==='description'&&a.getAttribute('Value')?.trim())?.getAttribute('Value')||
     attributes.find(a=>a.getAttribute('Name')&&a.getAttribute('Name').toLowerCase()!=='description')?.getAttribute('Name')||
     annotation.getAttribute('Name')||'Unspecified').trim()||'Unspecified';
   const rawColour=annotation.getAttribute('LineColor'),bgr=Number(rawColour);
   const colour=rawColour&&Number.isSafeInteger(bgr)?`rgb(${bgr&255},${(bgr>>>8)&255},${(bgr>>>16)&255})`:null;
   for(const region of annotation.getElementsByTagName('Region')){
    const vertices=[...region.getElementsByTagName('Vertex')].map(vertex=>['X','Y'].map(axis=>{
     const coordinate=vertex.getAttribute(axis);
     return coordinate?.trim()?Number(coordinate):NaN;
    }));
    add(vertices,vertices.length>=3,label,colour);
   }
  }
 }else{
  const root=JSON.parse(fileText);
  const features=Array.isArray(root)?root:root?.type==='Feature'?[root]:root?.features;
  if(!Array.isArray(features))throw Error('Choose a QuPath GeoJSON annotation export.');
  for(const feature of features){
   const props=feature?.properties||{};
   const classification=props.classification;
   const label=[classification?.name,classification,props.label,props.name,props.objectType]
    .find(value=>typeof value==='string'&&value.trim())?.trim()||'Unspecified';
   const rgb=classification?.color??props.color;
   const colour=Array.isArray(rgb)&&rgb.length>=3&&rgb.slice(0,3).every(n=>Number.isInteger(n)&&n>=0&&n<=255)
    ?`rgb(${rgb.slice(0,3).join(',')})`:null;
   const {type,coordinates}=feature?.geometry||{};
   if(!Array.isArray(coordinates))continue;
   if(type==='Polygon')coordinates.forEach(ring=>add(ring,true,label,colour));
   if(type==='MultiPolygon')coordinates.forEach(poly=>{
    if(Array.isArray(poly))poly.forEach(ring=>add(ring,true,label,colour));
   });
   if(type==='LineString')add(coordinates,false,label,colour);
   if(type==='MultiLineString')coordinates.forEach(line=>add(line,false,label,colour));
  }
 }
 if(!paths.length)throw Error('No polygon or line annotations were found.');
 return paths;
}
function annotationMessage(message){
 const el=get('annotation-status');
 el.textContent=message;
 el.hidden=!message;
}
function syncAnnotations(){
 annotationOverlays=[];
 const legend=get('annotation-legend');
 legend.replaceChildren();
 if(grid&&annotationPaths.length){
  if(!grid.native_width||!grid.native_height){
   annotationMessage('This saved result predates annotation support. Attach the annotation to a new inference run.');
  }else{
   const labels=new Map();
   const sx=grid.width/grid.native_width,sy=grid.height/grid.native_height;
   for(const item of annotationPaths){
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    const path=new Path2D();
    item.points.forEach(([x,y],i)=>{
     left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);
     if(i)path.lineTo(x*sx,y*sy);
     else path.moveTo(x*sx,y*sy);
    });
    if(right<0||bottom<0||left>grid.native_width||top>grid.native_height)continue;
    if(item.closed)path.closePath();
    annotationOverlays.push({path,colour:item.colour});
    labels.set(item.label,item.colour);
   }
   for(const [label,colour] of labels){
    const entry=document.createElement('span'),swatch=document.createElement('i');
    swatch.className='dot';
    swatch.style.backgroundColor=colour;
    entry.append(swatch,document.createTextNode(label));
    legend.append(entry);
   }
   annotationMessage(annotationOverlays.length
    ?`${annotationOverlays.length.toLocaleString()} contours ready.${annotationOverlays.length===annotationPaths.length?'':' Some contours fall outside this slide.'}`
    :'The annotation coordinates fall outside this slide. Check that the file matches the SVS.');
  }
 }
 get('annotation-controls').hidden=!annotationOverlays.length;
 legend.hidden=!annotationOverlays.length||!get('show-annotation').checked;
 paint();
}
async function selectAnnotation(){
 const tick=++annotationRead;
 const file=get('annotation').files[0];
 annotationPaths=[];
 annotationMessage('');
 syncAnnotations();
 if(!file)return;
 try{
  const extension=file.name.split('.').pop().toLowerCase();
  if(!['xml','geojson'].includes(extension))throw Error('Choose an ImageScope XML or QuPath GeoJSON file.');
  if(file.size>25*1024**2)throw Error('Choose an annotation file smaller than 25 MiB.');
  const parsed=readAnnotation(await file.text(),extension);
  if(tick!==annotationRead)return;
  if(api&&id){
   const paths=await sendAnnotation(id,file);
   if(tick!==annotationRead)return;
   annotationPaths=paths;
  }else annotationPaths=parsed;
  annotationMessage('Annotation file ready for this slide.');
  get('show-annotation').checked=true;
  syncAnnotations();
 }catch(error){
  if(tick!==annotationRead)return;
  get('annotation').value='';
  annotationMessage(error instanceof SyntaxError?'The GeoJSON file could not be read.':error.message);
 }
}
async function sendAnnotation(key,file){
 const type=file.name.toLowerCase().endsWith('.xml')?'application/xml':'application/geo+json';
 return api.json('/api/jobs/'+key+'/annotations',{method:'PUT',headers:{'Content-Type':type},body:file});
}
function forgetAnnotation(){
 ++annotationRead;
 get('annotation').value='';
 annotationPaths=[];
 annotationMessage('');
 syncAnnotations();
}

function duration(seconds){
 const minutes=Math.floor(seconds/60);
 if(minutes>=60)return Math.floor(minutes/60)+' hr '+minutes%60+' min';
 return minutes?minutes+' min '+Math.floor(seconds%60)+' sec':Math.round(seconds)+' sec';
}
async function hardware(){
 const indicator=get('hardware');
 try{
  const response=await apiFetch('/api/hardware');
  if(!response.ok)throw Error();
  const {available,total}=await response.json();
  if(available===null||!total){
   indicator.dataset.state='unknown';
   indicator.textContent='GPU availability unavailable. The worker checks again before inference.';
  }else{
   indicator.dataset.state=available?'gpu':'cpu';
   indicator.textContent=available
    ? `${available} of ${total} GPUs available · GPU inference if available when the slide is ready`
    : 'No GPUs available · Inference will use CPU if none free up during preparation';
  }
 }catch{
  indicator.dataset.state='unknown';
  indicator.textContent='GPU availability unavailable';
 }
}
function showStage(stage){
 const bar=get('stage-progress'),note=get('stage-detail');
 bar.hidden=!stage;
 note.hidden=!stage;
 if(!stage)return;
 if(!stage.total){
  bar.removeAttribute('value');
  note.textContent=stage.mode||'';
  return;
 }
 bar.max=stage.total;
 bar.value=stage.done;
 const counts=`${stage.done.toLocaleString()} of ${stage.total.toLocaleString()} ${stage.unit}`;
 const eta=stage.eta_seconds===null?'Estimating stage ETA…':`Stage ETA ${duration(stage.eta_seconds)}`;
 note.textContent=[stage.mode,counts,eta].filter(Boolean).join(' · ');
}
function active(running, label='Cancel job'){
 get('submit').disabled=running;
 get('slide').disabled=running;
 get('cancel').hidden=!running;
 get('cancel').textContent=label;
 if(!running||label==='Delete result')showStage(null);
}
function clearResult(){
 clearTimeout(expiryTimer);
 get('result').hidden=true;
 grid=image=null;
 canvases.forEach(c=>c.getContext('2d').clearRect(0,0,c.width,c.height));
 layers.forEach(layer=>{layer.width=0;layer.height=0});
}
function expire(){
 id=null;
 clearResult();
 forgetAnnotation();
 active(false);
 status('The result has expired.');
}
function handleStatus(job, response){
 if(response.status===410||job.stage==='expired'){expire();return false;}
 if(!response.ok)throw Error(job.error||'Unable to read job status.');
 const descriptions={uploading:'Receiving the slide…',queued:'Waiting in the inference queue…',preprocessing:'Preparing the slide…',
  cleaning:'Removing job files…',cancelling:'Cancelling the upload…',
  selecting_hardware:'Checking which GPUs can be reserved…',checking_model:'Verifying model weights…',
  resampling:'Resampling the slide to 2.2 µm…',loading_backbone:'Loading the UNI2-h encoder…',
  embedding:'Encoding slide tiles…',ensemble:'Combining predictions from the ensemble…',
  rendering:'Preparing probability and mask views…',running:'Running the joint ensemble…'};
 let message=descriptions[job.stage]||'';
 if(job.stage==='preprocessing'){
  const elapsed=Math.max(0,Math.floor((Date.now()/1000-(job.expires-86400))/60));
  message='Decoding the slide at full resolution. Large SVS slides can take several minutes.';
  if(elapsed)message+=` · ${elapsed} min since upload started`;
 }
 status(message);
 showStage(job.progress);
 if(job.stage==='failed'||job.stage==='cancelled'){
  active(false);id=null;
  status(job.error||'Job cancelled.');
  return false;
 }
 return true;
}
async function poll(jobId){
 if(id!==jobId)return;
 try{
  const response=await apiFetch('/api/jobs/'+jobId);
  const job=await response.json();
  if(id!==jobId||!handleStatus(job,response))return;
  if(job.stage==='ready')await showResult(jobId,job.expires);
  else timer=setTimeout(()=>poll(jobId),1700);
 }catch(error){
  if(id!==jobId)return;
  status('The connection was interrupted. Checking this job again…');
  timer=setTimeout(()=>poll(jobId),4000);
 }
}
function sendSlide(file){
 return new Promise((resolve,reject)=>{
  upload=new XMLHttpRequest();
  upload.open('POST',api?api.apiURL('/api/jobs'):'/api/jobs');
  if(api)upload.setRequestHeader('Authorization',api.authorization());
  upload.setRequestHeader('Content-Type','application/octet-stream');
  upload.upload.onprogress=e=>{
   if(e.lengthComputable)get('progress').value=100*e.loaded/e.total;
  };
  upload.onload=()=>{
   try{
    const response=JSON.parse(upload.responseText);
    if(upload.status!==202)throw Error(response.error);
    resolve(response.id);
   }catch(error){reject(Error(upload.status===413?'The slide exceeds the upload limit.':error.message));}
  };
  upload.onerror=()=>reject(Error('Upload interrupted. Select the slide to try again.'));
  upload.onabort=()=>reject(Error('Upload cancelled.'));
  upload.send(file);
 });
}
async function resumeJob(){
 const response=await apiFetch('/api/jobs');
 if(!response.ok)return;
 const job=await response.json();
 if(!job.id||id||upload)return;
 id=job.id;
 active(true);
 poll(id);
}
(embedded||document).querySelector('form').addEventListener('submit', async event=>{
 event.preventDefault();
 const file=get('slide').files[0];
 if(!file||!/\.svs$/i.test(file.name)){status('Choose an SVS file.');return;}
 if(upload||run)return;
 clearResult();clearTimeout(timer);id=null;
 active(true,'Cancel upload');
 get('progress').hidden=false;get('progress').value=0;
 status('Uploading to the study machine…');
 try{
  id=await sendSlide(file);
  active(true);
  if(api&&get('annotation').files[0]&&annotationPaths.length){
   const key=id,tick=annotationRead;
   sendAnnotation(key,get('annotation').files[0]).then(paths=>{
    if(key===id&&tick===annotationRead){annotationPaths=paths;syncAnnotations();}
   }).catch(error=>{if(key===id&&tick===annotationRead)annotationMessage(error.message);});
  }
  poll(id);
 }catch(error){
  active(false);status(error.message);
 }finally{
  upload=null;
  get('progress').hidden=true;
  get('slide').value='';
  if(!id)resumeJob().catch(()=>{});
 }
});
get('cancel').addEventListener('click', async ()=>{
 if(upload){upload.abort();return;}
 if(run){run.abort();run=null;}
 if(!id)return;
 const key=id;
 clearTimeout(timer);
 try{
  const response=await apiFetch('/api/jobs/'+key,{method:'DELETE'});
  if(!response.ok)throw Error();
  const job=await response.json();
  if(job.stage!=='cancelled'){
   clearResult();
   status('Removing job files…');
   timer=setTimeout(()=>poll(key),1700);
   return;
  }
  id=null;clearResult();forgetAnnotation();active(false);status('Job files deleted.');
 }catch{
  status('The delete request failed. Try again.');
  if(get('result').hidden)timer=setTimeout(()=>poll(key),1800);
 }
});
async function showResult(key,expires){
 const controller=new AbortController();
 run=controller;
 try{
  const endpoint='/api/jobs/'+key;
  const responses=await Promise.all(['grid','image'].map(k=>apiFetch(endpoint+'/'+k,{signal:controller.signal})));
  if(responses.some(r=>r.status===410)){expire();return;}
  if(responses.some(r=>!r.ok))throw Error('Unable to load the result.');
  const [data,blob]=await Promise.all([responses[0].json(),responses[1].blob()]);
  const preview=new Image();
  const url=URL.createObjectURL(blob);
  try{preview.src=url;await preview.decode();}finally{URL.revokeObjectURL(url);}
  if(id!==key||controller.signal.aborted)return;
  grid=data;image=preview;
  zoom=1;centerX=centerY=.5;
  get('result').hidden=false;
  get('expiry').textContent='Available until '+new Date(expires*1000).toLocaleString();
  expiryTimer=setTimeout(expire,Math.max(0,expires*1000-Date.now()));
  controls();syncAnnotations();status('');active(true,'Delete result');
  if(api&&!annotationPaths.length){
   const tick=annotationRead;
   api.json(endpoint+'/annotations').then(paths=>{
    if(key===id&&tick===annotationRead){annotationPaths=paths;syncAnnotations();}
   }).catch(error=>{if(key===id&&tick===annotationRead)annotationMessage(error.message);});
  }
 }finally{
  if(run===controller)run=null;
 }
}

function controls(){
 if(!grid)return;
 const cutoff=Number(get('cutoff').value), edge=get('edge').checked, distance=Number(get('distance').value);
 get('cutoff-value').value=cutoff.toFixed(2);
 get('distance-value').value=distance.toFixed(1)+' mm';
 get('distance-control').hidden=get('edge-note').hidden=get('masked-legend').hidden=!edge;
 get('mask-title').textContent=edge?'Tumour near visible tissue edge':'Binary tumour mask';
 const rows=Math.floor(grid.height/grid.step);
 const buffers=layers.map(layer=>{
  layer.width=grid.cols;layer.height=rows;
  return layer.getContext('2d').createImageData(grid.cols,rows);
 });
 for(let i=0;i<grid.indices.length;i++){
  const index=grid.indices[i]*4,p=grid.probability[i];
  buffers[0].data.set([...colours[Math.round(p*255)],215],index);
  if(!edge||grid.edge_mm[i]<=distance){
   buffers[1].data.set(p>cutoff?[198,50,114,225]:[52,107,157,200],index);
  }
 }
 layers.forEach((layer,i)=>layer.getContext('2d').putImageData(buffers[i],0,0));
 paint();
}
function paint(){
 if(!image)return;
 canvases.forEach((canvas,i)=>{
  const {width,height}=canvas.getBoundingClientRect();
  if(!width||!height)return;
  const pixelRatio=Math.min(devicePixelRatio,2);
  canvas.width=Math.round(width*pixelRatio);canvas.height=Math.round(height*pixelRatio);
  const ctx=canvas.getContext('2d');
  const scale=Math.min(width/grid.width,height/grid.height)*zoom;
  ctx.setTransform(scale*pixelRatio,0,0,scale*pixelRatio,
                   (width/2-centerX*grid.width*scale)*pixelRatio,
                   (height/2-centerY*grid.height*scale)*pixelRatio);
  ctx.drawImage(image,0,0,grid.width,grid.height);
  ctx.imageSmoothingEnabled=false;
  if(i)ctx.drawImage(layers[i-1],0,0,layers[i-1].width*grid.step,layers[i-1].height*grid.step);
  if(!i&&get('show-annotation').checked&&annotationOverlays.length){
   ctx.save();
   ctx.beginPath();
   ctx.rect(0,0,grid.width,grid.height);
   ctx.clip();
   ctx.lineJoin='round';
   for(const {path,colour} of annotationOverlays){
    ctx.strokeStyle='rgba(0,0,0,.72)';
    ctx.lineWidth=4/scale;
    ctx.stroke(path);
    ctx.strokeStyle=colour;
    ctx.lineWidth=2/scale;
    ctx.stroke(path);
   }
   ctx.restore();
  }
  canvas.scale=scale;
 });
}
function zoomBy(factor){
 zoom=Math.max(1,Math.min(24,zoom*factor));
 if(zoom===1)centerX=centerY=.5;
 paint();
}
function startInferencePage(){
 resumeJob().catch(()=>{});
 hardware();
 setInterval(hardware,8000);
}
if(api)document.addEventListener('accesspath-api-ready',startInferencePage,{once:true});
else startInferencePage();
for(const id of ['cutoff','edge','distance'])get(id).addEventListener('input',controls);
get('zoom-in').onclick=()=>zoomBy(1.4);
get('zoom-out').onclick=()=>zoomBy(1/1.4);
get('fit').onclick=()=>zoomBy(0);
get('annotation').addEventListener('change',selectAnnotation);
get('show-annotation').addEventListener('change',()=>{
 get('annotation-legend').hidden=!get('show-annotation').checked;
 paint();
});
canvases.forEach(canvas=>{
 new ResizeObserver(paint).observe(canvas);
 canvas.addEventListener('wheel',event=>{
  if(!grid)return;
  event.preventDefault();zoomBy(Math.exp(-Math.sign(event.deltaY)*.21));
 },{passive:false});
 canvas.onpointerdown=event=>{
  if(!grid)return;
  canvas.setPointerCapture(event.pointerId);
  gesture=[event.clientX,event.clientY,centerX,centerY];
 };
 canvas.onpointermove=event=>{
  if(!gesture||!grid)return;
  const [x,y,cx,cy]=gesture;
  centerX=Math.max(0,Math.min(1,cx-(event.clientX-x)/canvas.scale/grid.width));
  centerY=Math.max(0,Math.min(1,cy-(event.clientY-y)/canvas.scale/grid.height));
  paint();
 };
 canvas.onlostpointercapture=()=>{gesture=null;};
});


})();
