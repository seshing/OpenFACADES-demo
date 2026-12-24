'use strict';
const $ = id => document.getElementById(id);
const emptyCollection = () => ({type:'FeatureCollection',features:[]});
const COLORS = ['#77decc','#f7b889','#b6a1e5','#80bbed','#e9a4c7'];
let data, globe, cityMap, city, pano, building, detected = false;
let globeMarkers=[], pointMarkers=[], buildingMarkers=[], cityRequest=0;
let cityMapReady;
let mapAttribute='';
let globePauseUntil=0,globeReady=false;
const TYPE_COLORS={Residential:'#72bfa9',Commercial:'#daa471',Office:'#82a8d6',Public:'#a397d0',Industrial:'#a8b478',Unknown:'#8c97a1'};
// The experimental GLB is attached to this OSM building across street views.
const BUILDING_MODELS = {
  'zurich:277071803': {mapPlacement:'assets/models/zurich-277071803-map.json',src:'assets/models/zurich-277071803-trellis.glb',poster:'assets/models/zurich-277071803-poster.png',cameraOrbit:'315deg 55deg 3.2m',alt:'Interactive 3D reconstruction of Zürich building OSM 277071803'},
  'zurich:33806998': {mapPlacement:'assets/models/zurich-33806998-map.json',src:'assets/models/zurich-33806998-trellis.glb',poster:'assets/models/zurich-33806998-poster.webp'}
};
let modelPreviewModule;
function buildingModelFor(id){return BUILDING_MODELS[`${city?.id}:${id}`];}
function addBuildingModel(host,model){
  const modelKey=`${city.id}:${building.id}`;
  if(!modelPreviewModule)modelPreviewModule=import('./building-model.js?v=10').catch(error=>{modelPreviewModule=null;throw error;});
  modelPreviewModule.then(module=>{if(host.isConnected)module.mountBuildingModel(host,model,{isApplied:()=>!!mapModels.get(modelKey)?.applied,toggleMap:()=>toggleBuildingOnMap(modelKey,model)});}).catch(error=>{
    console.warn('Building preview unavailable:',error);
    if(!host.isConnected)return;
    const note=document.createElement('p');note.className='building-model-status';note.textContent='3D model unavailable';host.append(note);
  });
}
let mapModelModule;
const mapModels = new Map();
function clearMapBuildings(){
  for(const entry of mapModels.values())if(cityMap?.getLayer(entry.layerId))cityMap.removeLayer(entry.layerId);
  mapModels.clear();
  $('city-view').classList.remove('has-map-model');
}
async function toggleBuildingOnMap(key,model){
  const old=mapModels.get(key);
  if(old?.applied){cityMap.removeLayer(old.layerId);mapModels.delete(key);setSelectedFootprint();return false;}
  if(old?.pending)return old.pending;
  const map=cityMap,cityId=city.id;
  const entry={layerId:`ai-model-${key.replace(':','-')}`,applied:false};
  mapModels.set(key,entry);
  entry.pending=(async()=>{
    try{
      if(!mapModelModule)mapModelModule=import('./map-building-model.js?v=5').catch(error=>{mapModelModule=null;throw error;});
      const module=await mapModelModule;
      const loaded=await module.loadMapBuilding(model,entry.layerId);
      if(mapModels.get(key)!==entry||city?.id!==cityId){loaded.dispose();return false;}
      map.addLayer(loaded.layer);
      entry.applied=true;setSelectedFootprint();
      const portrait=matchMedia('(max-width:700px) and (orientation:portrait)').matches;
      const padding=portrait?{left:24,right:24,top:90,bottom:Math.max($('inspector').offsetHeight,innerHeight/2)+80}:{left:40,right:$('inspector').offsetWidth+60,top:110,bottom:70};
      const camera=map.cameraForBounds(loaded.placement.bounds,{padding,maxZoom:19.5,bearing:25});
      map.easeTo({...camera,pitch:60,bearing:25,padding:{left:0,right:0,top:0,bottom:0},duration:900});
      return true;
    }catch(error){
      if(map.getLayer(entry.layerId))map.removeLayer(entry.layerId);
      if(mapModels.get(key)===entry)mapModels.delete(key);
      setSelectedFootprint();throw error;
    }finally{entry.pending=null;}
  })();
  return entry.pending;
}

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// The original PNG/JPG files stay in place; the page shows their lighter WebP copies and falls back to the originals.
const webImage=src=>String(src).replace(/\.(png|jpe?g)$/i,'.webp');
document.addEventListener('error',event=>{const image=event.target;if(image.tagName!=='IMG'||!image.dataset.original)return;image.src=image.dataset.original;delete image.dataset.original;},true);
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const pause=duration=>new Promise(resolve=>setTimeout(resolve,duration));
function showMapLoading(text){$('map-loading-text').textContent=text||'';$('map-loading').hidden=!text;}
// The globe is drawn larger away from the equator, so correct the zoom to keep one size on screen.
const HOME_LATITUDE=28,cosine=degrees=>Math.cos(degrees*Math.PI/180);
const worldZoom=(latitude=HOME_LATITUDE)=>Math.log2(Math.min(innerWidth,innerHeight)/220)+Math.log2(cosine(latitude)/cosine(HOME_LATITUDE));
let globeFlying=false;
// Fly from the globe toward a city while its street map loads underneath.
async function flyToCity(selected,request){
  globeFlying=true;
  globe.setMaxZoom(12);
  globe.flyTo({center:[(selected.bbox[0]+selected.bbox[2])/2,(selected.bbox[1]+selected.bbox[3])/2],zoom:7,duration:2200,curve:1.25,essential:true});
  // The street map starts to fade in while the globe is still approaching.
  await pause(1650);
  return request===cityRequest;
}
function resetGlobe(from){
  globeFlying=false;
  if(!globe)return;
  globe.stop();
  globe.resize();
  if(from&&!reducedMotion.matches){
    globe.jumpTo({center:from,zoom:4.5});
    const latitude=Math.max(-30,Math.min(40,from[1]));
    globe.easeTo({center:[from[0],latitude],zoom:worldZoom(latitude),duration:1500});
    globe.once('moveend',()=>{if(!globeFlying)globe.setMaxZoom(4.5);});
  }else{const center=from?[from[0],Math.max(-30,Math.min(40,from[1]))]:globe.getCenter().toArray();globe.jumpTo({center,zoom:worldZoom(center[1])});globe.setMaxZoom(4.5);}
}
function makeMap(container,options){const map = new maplibregl.Map({container,style:'map-style.json?v=13',attributionControl:{compact:true},...options});map.addControl(new maplibregl.NavigationControl({showCompass:false}), container==='city-map'?'bottom-left':'bottom-right');map.once('load',()=>setTimeout(()=>{const credit=map.getContainer().querySelector('.maplibregl-ctrl-attrib');credit?.classList.remove('maplibregl-compact-show');credit?.removeAttribute('open');},6000));map.on('error',()=>{if(!document.querySelector(`#${container} .map-fallback`)){const note=document.createElement('div');note.className='map-fallback';note.textContent='Basemap unavailable. Sample locations remain interactive.';$(container).append(note);}});return map;}
function showWorld(){const from=city&&[(city.bbox[0]+city.bbox[2])/2,(city.bbox[1]+city.bbox[3])/2];clearMapBuildings();cityRequest++;showMapLoading();$('city-view').classList.remove('arriving');$('inspector').hidden=true;$('sightline-pulses').replaceChildren();$('world-view').hidden=false;$('city-view').hidden=true;city=null;pano=null;building=null;detected=false;history.replaceState(null,'',location.pathname);resetGlobe(from);}
async function selectCity(id,{fly=false}={}){clearMapBuildings();const selected=data.cities.find(c=>c.id===id);if(!selected)throw Error('Unknown city');const request=++cityRequest;city=selected;mapAttribute='';$('distribution-label').textContent='Map view';$('distribution-picker').open=false;$('distribution-picker').hidden=!city.panoramas.length;document.querySelectorAll('[data-attribute]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.attribute==='')));$('type-legend').hidden=true;pano=null;building=null;detected=false;fly=fly&&globeReady&&!reducedMotion.matches&&!$('world-view').hidden;$('city-view').classList.toggle('arriving',fly);$('world-view').hidden=!fly;$('city-view').hidden=false;$('sightline-pulses').replaceChildren();$('city-title').textContent=city.name;$('inspector').hidden=true;$('city-notice').hidden=city.panoramas.length>0;$('city-list').hidden=true;$('choose-city').setAttribute('aria-expanded','false');
history.replaceState(null,'',`#${city.id}`);
resetPanorama();const arrival=fly?flyToCity(city,request):null;showMapLoading(fly?'':'Loading street map');if(!cityMap){cityMap=makeMap('city-map',{center:[(city.bbox[0]+city.bbox[2])/2,(city.bbox[1]+city.bbox[3])/2],zoom:16});cityMapReady=new Promise(resolve=>cityMap.once('style.load',resolve)).then(()=>{cityMap.addSource('footprints',{type:'geojson',data:emptyCollection()});cityMap.addLayer({id:'footprints-fill',type:'fill',source:'footprints',paint:{'fill-color':['case',['==',['get','selected'],true],'#77decc','#3d5665'],'fill-opacity':['case',['==',['get','selected'],true],.65,.32]}});cityMap.addLayer({id:'footprints-line',type:'line',source:'footprints',paint:{'line-color':'#668292','line-width':1}});cityMap.on('move',updatePulses);cityMap.addSource('sightlines',{type:'geojson',data:emptyCollection()});cityMap.addLayer({id:'sightlines',type:'line',source:'sightlines',paint:{'line-color':['get','color'],'line-width':1,'line-opacity':0}});cityMap.on('click','footprints-fill',event=>{const id=event.features?.[0]?.properties.building_id;openMappedBuilding(String(id));});cityMap.on('mouseenter','footprints-fill',()=>cityMap.getCanvas().style.cursor='pointer');cityMap.on('mouseleave','footprints-fill',()=>cityMap.getCanvas().style.cursor='');});}
await cityMapReady;if(request!==cityRequest)return;cityMap.resize();const bounds=[[city.bbox[0],city.bbox[1]],[city.bbox[2],city.bbox[3]]];
// While the globe is flying, wait slightly further out and settle into the area on arrival.
if(fly){const camera=cityMap.cameraForBounds(bounds,{padding:35});cityMap.jumpTo({...camera,zoom:camera.zoom-2.2,pitch:0,bearing:0});}else cityMap.fitBounds(bounds,{padding:35,duration:600,pitch:0,bearing:0});
pointMarkers.forEach(m=>m.remove());pointMarkers=city.panoramas.map((p,i)=>{const btn=document.createElement('button');btn.className='view-marker';btn.setAttribute('aria-label','Open street view');btn.dataset.pid=p.id;btn.onclick=()=>selectPanorama(p.id);return new maplibregl.Marker({element:btn}).setLngLat(p.location).addTo(cityMap);});cityMap.getSource('sightlines').setData(emptyCollection());$('sightline-pulses').replaceChildren();clearBuildingMarkers();let footprints=emptyCollection();if(city.footprints){try{const response=await fetch(city.footprints);if(!response.ok)throw Error('Footprints could not be loaded');footprints=await response.json();}catch(error){console.warn(error.message);}}if(request!==cityRequest)return;city._footprints=footprints;setSelectedFootprint();renderTypeMap();
if(!fly){showMapLoading();return;}
if(!await arrival)return;
$('city-view').classList.remove('arriving');
cityMap.fitBounds(bounds,{padding:35,duration:1500,pitch:0,bearing:0});
await pause(900);
if(request===cityRequest){globeFlying=false;$('world-view').hidden=true;}}

function resetPanorama(){$('panorama-view').hidden=false;$('return-panorama').hidden=true;$('panorama-wrap').replaceChildren();$('image-credit').replaceChildren();$('detect').disabled=true;$('detect').textContent='Detect buildings';$('building-panel').hidden=true;$('building-panel').replaceChildren();}
function focusStreetView(duration=400){
  if(!pano)return;
  const portrait=matchMedia('(max-width:700px) and (orientation:portrait)').matches;
  const padding=portrait
    ? {left:24,right:24,top:90,bottom:Math.max($('inspector').offsetHeight,innerHeight/2)+80}
    : {left:24,right:$('inspector').offsetWidth+48,top:90,bottom:48};
  const bounds=new maplibregl.LngLatBounds();
  for(const point of [pano.location,...pano.buildings.map(b=>b.location)])bounds.extend(point);
  const camera=cityMap.cameraForBounds(bounds,{padding,maxZoom:18});
  cityMap.easeTo({...camera,padding:{left:0,right:0,top:0,bottom:0},duration});
}
function openInspector(){
  $('inspector').hidden=false;$('inspector').scrollTop=0;
}
function closeInspector(){
  $('inspector').hidden=true;
}
window.addEventListener('resize',()=>{if(!$('inspector').hidden&&!mapModels.size)focusStreetView(0);});
function selectPanorama(id){const selected=city.panoramas.find(p=>p.id===id);if(!selected)throw Error('Unknown street view');pano=selected;building=null;detected=false;history.replaceState(null,'',`#${city.id}`);resetPanorama();$('panorama-title').textContent='Street view';openInspector();$('panorama-wrap').innerHTML=`<img src="${escapeHtml(webImage(pano.image))}" data-original="${escapeHtml(pano.image)}" alt="Original Mapillary panorama in ${escapeHtml(city.name)}" width="2048" height="1024">`;$('image-credit').innerHTML=`<span>© ${escapeHtml(pano.creator)} / Mapillary · ${escapeHtml(pano.capturedAt)}</span><a href="${escapeHtml(pano.sourceUrl)}" target="_blank" rel="noopener">View source ↗</a>`;$('detect').disabled=pano.status!=='ready'||!pano.buildings.length;document.querySelectorAll('[data-pid]').forEach(el=>{el.classList.toggle('active',el.dataset.pid===pano.id);el.classList.toggle('selected',el.dataset.pid===pano.id);});cityMap.getSource('sightlines').setData(emptyCollection());$('sightline-pulses').replaceChildren();clearBuildingMarkers();setSelectedFootprint();focusStreetView();}
let revealing=false;
function clearBuildingMarkers(){buildingMarkers.forEach(m=>m.remove());buildingMarkers=[];}
function revealDetections(){if(!pano||pano.status!=='ready'||!pano.buildings.length)return;detected=true;$('detect').textContent='Original';
  // Each box appears together with its line on the map; both sides carry the same number.
  revealing=true;renderBoxes();renderLines();revealing=false;for(const b of pano.buildings)new Image().src=webImage(b.image);clearBuildingMarkers();buildingMarkers=pano.buildings.map((b,i)=>{const btn=document.createElement('button');btn.className='building-marker is-revealed';btn.style.setProperty('--order',i);btn.textContent=i+1;btn.title=`Building ${i+1}`;btn.dataset.bid=b.id;btn.setAttribute('aria-label',`Select building ${i+1}`);btn.onclick=()=>selectBuilding(b.id);return new maplibregl.Marker({element:btn}).setLngLat(b.location).addTo(cityMap);});$('building-panel').hidden=true;}

function renderBoxes(){document.querySelectorAll('.detection-box').forEach(el=>el.remove());if(!detected)return;pano.buildings.forEach((b,i)=>{const [cx,cy,w,h]=b.box;let left=cx-w/2;const top=100*(cy-h/2);const pieces=[];if(left<0){pieces.push([0,left+w],[1+left,-left]);}else if(left+w>1){pieces.push([left,1-left],[0,left+w-1]);}else{pieces.push([left,w]);}pieces.forEach(([x,width])=>{if(width<=0)return;const btn=document.createElement('button');btn.className=`detection-box${building?.id===b.id?' selected':''}`;btn.style.cssText=`left:${x*100}%;top:${top}%;width:${width*100}%;height:${h*100}%;--order:${i}`;btn.classList.toggle('is-revealed',revealing);btn.setAttribute('aria-label',`Select building ${i+1}, ${Math.round(b.box[4]*100)} percent detection confidence`);btn.innerHTML=`<span class="box-tag">${i+1}</span>`;btn.onclick=()=>selectBuilding(b.id);$('panorama-wrap').append(btn);});});}
function renderLines(){const lines=pano.buildings.map((b,i)=>({type:'Feature',properties:{color:'#77decc'},geometry:{type:'LineString',coordinates:[pano.location,b.location]}}));cityMap.getSource('sightlines').setData({type:'FeatureCollection',features:lines});renderPulses();}
function renderPulses(){
  $('sightline-pulses').innerHTML=pano.buildings.map((b,i)=>`<g data-target="${escapeHtml(b.id)}" class="${revealing?'is-revealed':''}" style="--order:${i}">
    <defs><linearGradient id="line-light-${i}" gradientUnits="userSpaceOnUse" spreadMethod="pad">
      <stop offset="0" stop-color="#9cdbc9" stop-opacity="0"/>
      <stop offset=".3" stop-color="#9cdbc9" stop-opacity="0"/>
      <stop offset=".5" stop-color="#9cdbc9" stop-opacity=".65"/>
      <stop offset=".7" stop-color="#9cdbc9" stop-opacity="0"/>
      <stop offset="1" stop-color="#9cdbc9" stop-opacity="0"/>
      <animateTransform attributeName="gradientTransform" type="translate" dur="4s" repeatCount="indefinite"/>
    </linearGradient></defs>
    <path class="line-base" pathLength="1"/><path class="line-glow" stroke="url(#line-light-${i})"/><path class="line-shine" stroke="url(#line-light-${i})"/>
  </g>`).join('');
  updatePulses();
}
function updatePulses(){
  if(!detected||!pano)return;
  const start=cityMap.project(pano.location);
  for(const line of $('sightline-pulses').children){
    const target=pano.buildings.find(b=>b.id===line.dataset.target);
    if(!target)continue;
    const center=cityMap.project(target.location);
    const dx=center.x-start.x,dy=center.y-start.y;
    const length=Math.hypot(dx,dy);
    if(!length)continue;
    const marker=document.querySelector(`[data-bid="${target.id}"]`);
    const half=(marker?.offsetWidth||26)/2;
    const inset=Math.min(length,half/Math.max(Math.abs(dx/length),Math.abs(dy/length)));
    const end={x:center.x-dx/length*inset,y:center.y-dy/length*inset};
    const path=`M${start.x},${start.y} L${end.x},${end.y}`;
    for(const stroke of line.querySelectorAll('path'))stroke.setAttribute('d',path);
    const gradient=line.querySelector('linearGradient');
    gradient.setAttribute('x1',start.x);gradient.setAttribute('y1',start.y);
    gradient.setAttribute('x2',end.x);gradient.setAttribute('y2',end.y);
    const motion=gradient.querySelector('animateTransform');
    motion.setAttribute('from',`${start.x-end.x} ${start.y-end.y}`);
    motion.setAttribute('to',`${end.x-start.x} ${end.y-start.y}`);
  }
}
function attributeValue(attributes,field){
  if(field==='materialFirst')return attributes?.material?.first;
  if(field==='materialSecondary')return attributes?.material?.secondary;
  if(field==='floors'){
    const floors=Number(attributes?.floors);
    if(floors>10)return '11+';
    if(floors>5)return '6–10';
  }
  return attributes?.[field];
}
function observationDistance(from,to){
  const radians=Math.PI/180;
  const lat=(to[1]-from[1])*radians,lon=(to[0]-from[0])*radians;
  const a=Math.sin(lat/2)**2+Math.cos(from[1]*radians)*Math.cos(to[1]*radians)*Math.sin(lon/2)**2;
  return 6371000*2*Math.asin(Math.sqrt(Math.min(1,a)));
}
function inferredBuildings(){
  const groups=new Map(),records=new Map();
  for(const p of city.panoramas)for(const b of p.buildings){
    if(!b.attributes)continue;
    const observations=groups.get(b.id)||[];
    observations.push({building:b,distance:observationDistance(p.location,b.location)});
    groups.set(b.id,observations);
  }
  for(const [id,observations] of groups){
    observations.sort((a,b)=>a.distance-b.distance);
    const attributes={...observations[0].building.attributes,material:{}};
    // Vote separately for each attribute; a tie uses the closest observation.
    for(const field of ['type','mixUsed','age','floors','materialFirst','materialSecondary']){
      const votes=new Map();
      for(const observation of observations){
        const value=attributeValue(observation.building.attributes,field);
        if(!value)continue;
        const vote=votes.get(value)||{value,count:0,distance:observation.distance};
        vote.count++;votes.set(value,vote);
      }
      const winner=[...votes.values()].sort((a,b)=>b.count-a.count||a.distance-b.distance)[0]?.value;
      if(field==='materialFirst')attributes.material.first=winner;
      else if(field==='materialSecondary')attributes.material.secondary=winner;
      else attributes[field]=winner;
    }
    records.set(id,{...observations[0].building,attributes});
  }
  return records;
}
function setSelectedFootprint(){
  if(!cityMap?.getSource('footprints'))return;
  const applied=[...mapModels].filter(([key,entry])=>key.startsWith(`${city?.id}:`)&&entry.applied).map(([key])=>key.split(':')[1]);
  $('city-view').classList.toggle('has-map-model',applied.length>0);
  cityMap.setFilter('footprints-fill',applied.length?['!', ['in',['to-string',['get','building_id']],['literal',applied]]]:null);
  const source=city?._footprints||emptyCollection();
  const inferred=city?inferredBuildings():new Map();
  cityMap.getSource('footprints').setData({...source,features:source.features.map(f=>{
    const id=String(f.properties.building_id);
    return {...f,properties:{...f.properties,selected:building?.id===id,inferredClass:attributeValue(inferred.get(id)?.attributes,mapAttribute)||'Not inferred'}};
  })});
}
function categoryColors(){
  if(mapAttribute==='type')return TYPE_COLORS;
  const field=mapAttribute==='materialFirst'?'material':mapAttribute==='materialSecondary'?'secondary':mapAttribute;
  const palette=mapAttribute==='age'?['#627b9d','#6e8eb0','#79a1bf','#83b7c1','#89c3b1','#abc790','#c6c87f','#d3b582','#ce9f89','#c892a6','#b8a1ca','#a1b0d8']:['#72bfa9','#daa471','#82a8d6','#a397d0','#cc8f9f','#a8b478','#78b9bf','#bca087','#afaabf','#8c97a1','#71818d'];
  return Object.fromEntries(data.taxonomy[field].map((value,i)=>[value,palette[i%palette.length]]));
}
function renderTypeMap(){
  if(!cityMap?.getLayer('footprints-fill'))return;
  $('type-legend').hidden=!mapAttribute;
  if(!mapAttribute){
    cityMap.setPaintProperty('footprints-fill','fill-color',['case',['==',['get','selected'],true],'#77decc','#3d5665']);
    cityMap.setPaintProperty('footprints-fill','fill-opacity',['case',['==',['get','selected'],true],.65,.32]);
    return;
  }
  const colors=categoryColors();
  cityMap.setPaintProperty('footprints-fill','fill-color',['match',['get','inferredClass'],...Object.entries(colors).flat(),'#3d5665']);
  cityMap.setPaintProperty('footprints-fill','fill-opacity',['case',['==',['get','inferredClass'],'Not inferred'],.15,.7]);
  const records=inferredBuildings(),counts={};
  for(const b of records.values()){const kind=attributeValue(b.attributes,mapAttribute);if(kind)counts[kind]=(counts[kind]||0)+1;}
  $('type-legend').innerHTML=Object.entries(colors).filter(([kind])=>counts[kind]).map(([kind,color])=>`<div><i style="background:${color}"></i><span>${escapeHtml(kind)}</span><span>${counts[kind]}</span></div>`).join('')+`<div><i style="background:#3d5665"></i><span>Not inferred</span></div><p>${Object.values(counts).reduce((a,b)=>a+b,0)} buildings${mapAttribute==='age'?' · Estimated':''}</p>`;
}
function openMappedBuilding(id){
  if(mapAttribute||buildingModelFor(id)){
    const view=city.panoramas.find(p=>p.buildings.some(b=>b.id===id));
    if(!view)return;
    if(!pano?.buildings.some(b=>b.id===id))selectPanorama(view.id);
    if(!detected)revealDetections();
    selectBuilding(id);
  }else if(detected&&pano?.buildings.some(b=>b.id===id))selectBuilding(id);
}
function selectBuilding(id){if(!detected)throw Error('Reveal detections first');const selected=pano.buildings.find(b=>b.id===id);if(!selected)throw Error('Unknown building');building=selected;openInspector();$('building-panel').hidden=false;const index=pano.buildings.indexOf(building)+1;$('panorama-view').hidden=true;$('return-panorama').hidden=false;$('panorama-title').textContent=`id ${building.id} (${building.source||'unknown'})`;const a=building.attributes||{};const attribute=(label,value)=>`<div><dt>${label}</dt><dd>${escapeHtml(value||'Unknown')}</dd></div>`;$('building-panel').innerHTML=`<div class="building-content"><div class="building-image"><img src="${escapeHtml(webImage(building.image))}" data-original="${escapeHtml(building.image)}" alt="Perspective projection of building ${index} in ${escapeHtml(city.name)}"></div><div class="building-attributes"><dl class="attribute-grid">${attribute('Building type',a.type)}${attribute('Mix-used',a.mixUsed)}${attribute('Facade material · First',a.material?.first)}${attribute('Facade material · Secondary',a.material?.secondary)}${attribute('Floors · Estimated',a.floors)}${attribute('Building age · Estimated',a.age)}</dl><p class="caption">${escapeHtml(a.caption||'Visual description is being prepared.')}</p></div></div><div class="inference-note">Visually inferred · ${Math.round(building.box[4]*100)}% detection confidence</div>`;const model=building.source==='osm'?buildingModelFor(building.id):null;if(model)addBuildingModel($('building-panel'),model);history.replaceState(null,'',model?`#${city.id}/building/${building.id}`:`#${city.id}`);document.querySelectorAll('[data-bid]').forEach(btn=>btn.classList.toggle('selected',btn.dataset.bid===id));renderBoxes();renderLines();setSelectedFootprint();}
async function loadBatchModels(){
  try {
    const response=await fetch('assets/models/zurich-batch-models.json',{cache:'no-store'});
    if(!response.ok)return;
    const models=await response.json();
    for(const [key,model] of Object.entries(models)){
      if(/^zurich:[0-9]+$/.test(key)&&model?.src&&model.poster)BUILDING_MODELS[key]=model;
    }
  }catch(error){console.warn('Batch model list unavailable:',error);}
}
async function start(){await loadBatchModels();const response=await fetch('data.json',{cache:'no-cache'});if(!response.ok)throw Error('Sample data could not be loaded');data=await response.json();data.cities=data.cities.filter(c=>c.id!=='washington-dc');for(const c of data.cities)c.panoramas=c.panoramas.filter(p=>p.status==='ready'&&p.buildings.length);data.cities=data.cities.filter(c=>c.panoramas.length);$('city-list').replaceChildren();data.cities.forEach((c,i)=>{const btn=document.createElement('button');btn.className='city-button';btn.innerHTML=`<span><span class="city-name">${escapeHtml(c.name)}</span></span><span class="arrow">↗</span>`;btn.onclick=()=>selectCity(c.id,{fly:true}).catch(showError);$('city-list').append(btn);});globe=makeMap('globe',{center:[-20,28],zoom:worldZoom(),minZoom:.2,maxZoom:4.5});
globe.on('style.load',()=>{
  globe.setProjection({type:'globe'});
  globe.setPaintProperty('background','background-color','#484848');
  globe.setPaintProperty('water','fill-color','#202020');
  globe.setLight({anchor:'viewport',position:[1.15,135,150]});
  for(const layer of ['place_country_other','place_country_minor','place_country_major']){
    globe.setLayoutProperty(layer,'text-size',9);globe.setPaintProperty(layer,'text-color','#898989');globe.setPaintProperty(layer,'text-halo-width',0);globe.setFilter(layer,['all',globe.getFilter(layer),['!=',['get','iso_a2'],'TW'],['!=',['coalesce',['get','name_en'],['get','name:latin'],['get','name'],''],'Taiwan']]);globe.setPaintProperty(layer,'text-opacity',.65);
  }
  globe.setSky({'sky-color':'#080808','horizon-color':'#777777','fog-color':'#202020','sky-horizon-blend':.15,'horizon-fog-blend':0,'fog-ground-blend':0,'atmosphere-blend':['interpolate',['linear'],['zoom'],0,.03,3,.015,5,0]});
});
// Cities appear as soon as the style is ready; the globe fades in once its tiles are drawn.
const revealGlobe=()=>{$('globe').classList.add('is-ready');if(!city)showMapLoading();};
globe.once('load',revealGlobe);setTimeout(revealGlobe,6000);
if(!location.hash)showMapLoading('Loading globe');
globe.once('style.load',()=>{
  globeReady=true;
  const cities={type:'FeatureCollection',features:data.cities.map(c=>({type:'Feature',properties:{id:c.id,name:c.name,labelLeft:['amsterdam','helsinki','houston'].includes(c.id)},geometry:{type:'Point',coordinates:[(c.bbox[0]+c.bbox[2])/2,(c.bbox[1]+c.bbox[3])/2]}}))};
  globe.addSource('cities',{type:'geojson',data:cities,promoteId:'id'});
  globe.addLayer({id:'city-glow',type:'circle',source:'cities',paint:{'circle-radius':['interpolate',['linear'],['coalesce',['feature-state','hover'],0],0,18,1,24],'circle-color':'#77decc','circle-opacity':['interpolate',['linear'],['coalesce',['feature-state','hover'],0],0,.15,1,.3],'circle-blur':.5,'circle-pitch-alignment':'map'}});
  globe.addLayer({id:'city-points',type:'circle',source:'cities',paint:{'circle-radius':['interpolate',['linear'],['coalesce',['feature-state','hover'],0],0,5,1,7],'circle-color':['interpolate',['linear'],['coalesce',['feature-state','hover'],0],0,'#77decc',1,'#b5ffeb'],'circle-stroke-width':0,'circle-pitch-alignment':'map'}});
  globe.addLayer({id:'city-labels',type:'symbol',source:'cities',layout:{'text-field':['get','name'],'text-font':['Noto Sans Regular'],'text-size':12,'text-offset':['case',['get','labelLeft'],['literal',[-.8,0]],['literal',[.8,0]]],'text-anchor':['case',['get','labelLeft'],'right','left'],'text-allow-overlap':true,'text-ignore-placement':true},paint:{'text-color':['interpolate',['linear'],['coalesce',['feature-state','hover'],0],0,'#bbe9dd',1,'#effff9'],'text-halo-width':0}});
  let hoveredCity=null,hoverFrame=null,lastHoverTime=0;
  const hoverLevels=new Map();
  const animateCityHover=time=>{
    const step=1-Math.exp(-Math.min(time-lastHoverTime,64)/220);
    lastHoverTime=time;
    for(const [id,level] of hoverLevels){
      const target=id===hoveredCity?1:0;
      const next=level+(target-level)*step;
      const settled=Math.abs(target-next)<.001;
      globe.setFeatureState({source:'cities',id},{hover:settled?target:next});
      if(settled)hoverLevels.delete(id);else hoverLevels.set(id,next);
    }
    hoverFrame=hoverLevels.size?requestAnimationFrame(animateCityHover):null;
  };
  const setCityHover=id=>{
    if(id===hoveredCity)return;
    if(hoveredCity!==null&&!hoverLevels.has(hoveredCity))hoverLevels.set(hoveredCity,1);
    if(id!==null&&!hoverLevels.has(id))hoverLevels.set(id,0);
    hoveredCity=id;
    if(hoverFrame===null){lastHoverTime=performance.now();hoverFrame=requestAnimationFrame(animateCityHover);}
  };
  const clearCityHover=()=>{setCityHover(null);globe.getCanvas().style.cursor='';};
  const highlightCity=event=>{
    setCityHover(event.features[0].properties.id);
    globe.getCanvas().style.cursor='pointer';globePauseUntil=performance.now()+8000;
  };
  for(const layer of ['city-glow','city-labels']){
    globe.on('mousemove',layer,highlightCity);
    globe.on('mouseleave',layer,event=>{
      if(!globe.queryRenderedFeatures(event.point,{layers:['city-glow','city-labels']}).length)clearCityHover();
    });
    globe.on('click',layer,event=>{clearCityHover();selectCity(event.features[0].properties.id,{fly:true}).catch(showError);});
  }
});
document.querySelectorAll('[data-attribute]').forEach(button=>button.onclick=()=>{
  mapAttribute=button.dataset.attribute;$('distribution-label').textContent=button.textContent;
  $('distribution-picker').open=false;
  document.querySelectorAll('[data-attribute]').forEach(option=>option.setAttribute('aria-pressed',String(option===button)));
  setSelectedFootprint();renderTypeMap();
});
$('choose-city').onclick=()=>{const open=$('city-list').hidden;$('city-list').hidden=!open;$('choose-city').setAttribute('aria-expanded',String(open));};
$('close-inspector').onclick=closeInspector;
$('return-panorama').onclick=()=>{history.replaceState(null,'',`#${city.id}`);$('panorama-view').hidden=false;$('building-panel').hidden=true;$('return-panorama').hidden=true;$('panorama-title').textContent='Street view';$('inspector').scrollTop=0;};
document.addEventListener('keydown',event=>{if(event.key==='Escape'){closeInspector();$('distribution-picker').open=false;$('city-list').hidden=true;$('choose-city').setAttribute('aria-expanded','false');}});
const pauseRotation=()=>{globePauseUntil=performance.now()+8000;};
for(const event of ['mousedown','touchstart','wheel'])globe.on(event,pauseRotation);
let previousFrame=performance.now();
function rotateGlobe(time){
  const elapsed=Math.min(time-previousFrame,100);previousFrame=time;
  if(globeReady&&!globeFlying&&!$('world-view').hidden&&$('city-list').hidden&&time>globePauseUntil&&!globe.isMoving()&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    const center=globe.getCenter();globe.jumpTo({center:[center.lng+elapsed*.0015,center.lat]});
  }
  requestAnimationFrame(rotateGlobe);
}
requestAnimationFrame(rotateGlobe);
$('back').onclick=showWorld;$('detect').onclick=()=>detected?selectPanorama(pano.id):revealDetections();const [initial,initialBuilding]=location.hash.slice(1).split('/building/');if(data.cities.some(c=>c.id===initial)){await selectCity(initial);if(initialBuilding&&buildingModelFor(initialBuilding))openMappedBuilding(initialBuilding);}
if(document.modelContext?.registerTool){const register=tool=>Promise.resolve(document.modelContext.registerTool(tool)).catch(()=>{});register({name:'openfacades_select_city',description:'Navigate to one of the sample cities.',inputSchema:{type:'object',properties:{city:{type:'string',enum:data.cities.map(c=>c.id)}},required:['city'],additionalProperties:false},execute:async input=>{await selectCity(input.city);return{city:city.id,streetViews:city.panoramas.map(p=>p.id)};}});register({name:'openfacades_select_street_view',description:'Select a Mapillary panorama in the current city.',inputSchema:{type:'object',properties:{id:{type:'string'}},required:['id'],additionalProperties:false},execute:input=>{if(!city)throw Error('Select a city first');selectPanorama(input.id);return{id:pano.id,status:pano.status};}});register({name:'openfacades_show_detections',description:'Reveal all precomputed building boxes and viewing directions for the selected panorama.',inputSchema:{type:'object',properties:{},additionalProperties:false},execute:()=>{if(!pano||pano.status!=='ready'||!pano.buildings.length)throw Error('No detections available');revealDetections();return{buildingIds:pano.buildings.map(b=>b.id)};}});register({name:'openfacades_select_building',description:'Show the selected building projection and visual attributes.',inputSchema:{type:'object',properties:{id:{type:'string'}},required:['id'],additionalProperties:false},execute:input=>{selectBuilding(input.id);return{id:building.id,attributes:building.attributes};}});}}
function showError(error){$('load-error').hidden=false;$('load-error').textContent=error.message;console.error(error);}
start().catch(showError);
