/* GreenWave city map prototype. Traffic overlay is intentionally labelled illustrative. */
(() => {
  const $ = id => document.getElementById(id);
  const state = { origin:null, hospital:null, route:null, routeLine:null, trafficLines:[], ambulance:null, progress:0, playing:false, raf:0, last:0, trafficOn:true };
  const map = L.map('map', { zoomControl:true }).setView([17.385,78.4867], 12); // Hyderabad default view
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map);
  const originIcon = L.divIcon({className:'',html:'<span style="display:block;width:17px;height:17px;background:#398cff;border:3px solid white;border-radius:50%;box-shadow:0 1px 9px #0008"></span>',iconSize:[17,17],iconAnchor:[8,8]});
  const hospitalIcon = L.divIcon({className:'',html:'<span style="display:block;width:18px;height:18px;background:#e05b68;border:3px solid white;border-radius:50%;box-shadow:0 1px 9px #0008"></span>',iconSize:[18,18],iconAnchor:[9,9]});
  const ambulanceIcon = L.divIcon({className:'',html:'<div class="ambulance-marker">✚</div>',iconSize:[29,29],iconAnchor:[14,14]});
  let originMarker=null, hospitalMarker=null;

  function setHint(id,msg){ $(id).textContent=msg; }
  function setOrigin(latlng,label){
    state.origin=L.latLng(latlng); if(originMarker) map.removeLayer(originMarker);
    originMarker=L.marker(state.origin,{icon:originIcon,draggable:true}).addTo(map).bindPopup('Ambulance / incident origin');
    originMarker.on('dragend',e=>{state.origin=e.target.getLatLng();$('origin').value=`${state.origin.lat.toFixed(5)}, ${state.origin.lng.toFixed(5)}`;clearRoute();});
    $('origin').value=label||`${state.origin.lat.toFixed(5)}, ${state.origin.lng.toFixed(5)}`;
    setHint('originHint','Origin set. Drag the blue marker to fine-tune its position.'); $('routeBtn').disabled=!state.hospital; clearRoute();
  }
  function setHospital(item){
    state.hospital={lat:Number(item.lat),lon:Number(item.lon),name:item.name||item.display_name||'Selected hospital',display:item.display_name||item.name||'Selected hospital'};
    if(hospitalMarker) map.removeLayer(hospitalMarker);
    hospitalMarker=L.marker([state.hospital.lat,state.hospital.lon],{icon:hospitalIcon}).addTo(map).bindPopup(`<b>${escapeHtml(state.hospital.name)}</b><br>Receiving hospital`);
    $('hospital').value=state.hospital.name;
    $('selectedHospital').innerHTML=`<span class="mini-icon">+</span><div><b>${escapeHtml(state.hospital.name)}</b><small>Receiving hospital selected</small></div>`;
    $('routeBtn').disabled=!state.origin; $('hospitalResults').innerHTML=''; clearRoute(); map.setView([state.hospital.lat,state.hospital.lon],14);
  }
  function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  async function geocode(q){
    const url=`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q=${encodeURIComponent(q)}`;
    const res=await fetch(url,{headers:{'Accept':'application/json'}}); if(!res.ok) throw Error('Place search is temporarily unavailable.'); return res.json();
  }
  async function searchOrigin(){const q=$('origin').value.trim();if(!q)return;setHint('originHint','Searching map locations…');try{const rows=await geocode(q);if(!rows.length)throw Error('No matching location found.');setOrigin([+rows[0].lat,+rows[0].lon],rows[0].display_name);map.setView([+rows[0].lat,+rows[0].lon],15);}catch(e){setHint('originHint',e.message);}}
  async function searchHospitals(){
    const q=$('hospital').value.trim();if(!q)return; $('hospitalResults').innerHTML='<div class="hint">Searching nearby hospitals…</div>';
    try{
      const rows=await geocode(`${q} hospital`); if(!rows.length){$('hospitalResults').innerHTML='<div class="hint">No matching hospital found. Try a hospital name or nearby locality.</div>';return;}
      $('hospitalResults').innerHTML=rows.slice(0,5).map((r,i)=>`<button class="result-item" data-index="${i}">${escapeHtml(r.name||r.display_name.split(',')[0])}<small>${escapeHtml(r.display_name)}</small></button>`).join('');
      [...$('hospitalResults').querySelectorAll('button')].forEach((b,i)=>b.onclick=()=>setHospital(rows[i]));
    }catch(e){$('hospitalResults').innerHTML=`<div class="hint">${escapeHtml(e.message)}</div>`;}
  }
  function clearRoute(){
    stopMove(); if(state.routeLine)map.removeLayer(state.routeLine); state.routeLine=null; state.trafficLines.forEach(l=>map.removeLayer(l));state.trafficLines=[];
    if(state.ambulance){map.removeLayer(state.ambulance);state.ambulance=null;}state.route=null;state.progress=0;
    $('distance').textContent='—';$('duration').textContent='—';$('routeStatus').textContent='Not set';$('junctions').textContent='—';$('routeNote').textContent='Route estimates use road-network directions. They are not an emergency-service dispatch guarantee.';
    $('movementState').textContent='STANDBY';$('movementTitle').textContent='Awaiting route';$('movementSub').textContent='Calculate a route to enable playback.';$('progressBar').style.width='0%';$('startMove').disabled=$('pauseMove').disabled=$('resetMove').disabled=true;$('routeBtn').disabled=!(state.origin&&state.hospital);
  }
  async function calculateRoute(){
    if(!state.origin||!state.hospital)return; $('routeBtn').disabled=true;$('routeBtn').textContent='Calculating…';
    try{
      const a=state.origin,b=L.latLng(state.hospital.lat,state.hospital.lon);
      const url=`https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson&steps=true`;
      const res=await fetch(url);if(!res.ok)throw Error('Routing service did not respond. Please try again.');const data=await res.json();if(data.code!=='Ok'||!data.routes?.length)throw Error('No drivable route found between these locations.');
      state.route=data.routes[0]; const coords=state.route.geometry.coordinates.map(p=>[p[1],p[0]]);
      state.routeLine=L.polyline(coords,{color:'#20ad68',weight:6,opacity:.94,lineJoin:'round'}).addTo(map);
      buildTrafficOverlay(coords); state.ambulance=L.marker(coords[0],{icon:ambulanceIcon,zIndexOffset:1000}).addTo(map).bindPopup('Ambulance · simulated route playback');
      map.fitBounds(L.latLngBounds(coords).pad(.16));
      $('distance').textContent=(state.route.distance/1000).toFixed(1)+' km';$('duration').textContent=formatDuration(state.route.duration);$('routeStatus').textContent='Ready';$('junctions').textContent=String(Math.max(1,state.route.legs?.[0]?.steps?.length||1));
      $('routeNote').textContent='Fastest route returned by the road-routing engine. ETA is a baseline estimate and does not include verified live traffic or emergency-vehicle priority.';
      $('movementState').textContent='ROUTE READY';$('movementTitle').textContent='Ambulance ready to depart';$('movementSub').textContent=`${(state.route.distance/1000).toFixed(1)} km · baseline ${formatDuration(state.route.duration)}`;
      $('startMove').disabled=false;$('pauseMove').disabled=true;$('resetMove').disabled=false;$('routeBtn').textContent='Recalculate route';$('mapTitle').textContent='Recommended corridor loaded';$('mapCoords').textContent=`${a.lat.toFixed(4)}, ${a.lng.toFixed(4)} → ${b.lat.toFixed(4)}, ${b.lng.toFixed(4)}`;
    }catch(e){$('routeStatus').textContent='Unavailable';$('routeNote').textContent=e.message;$('routeBtn').textContent='Try route again';}
    finally{$('routeBtn').disabled=false;}
  }
  function buildTrafficOverlay(coords){
    state.trafficLines.forEach(l=>map.removeLayer(l));state.trafficLines=[];
    // Clearly illustrative congestion bands; not sourced from a live traffic feed.
    for(let i=0;i<coords.length-1;i++){
      const t=(i*17+coords.length*3)%11;const color=t<3?'#e45d55':t<7?'#e8ae4d':'#48bd83';
      const line=L.polyline([coords[i],coords[i+1]],{color,weight:10,opacity:.34,lineCap:'round'});
      if(state.trafficOn){line.addTo(map);}state.trafficLines.push(line);
    }
  }
  function formatDuration(seconds){const m=Math.round(seconds/60);return m<1?'<1 min':m<60?`${m} min`:`${Math.floor(m/60)} hr ${m%60} min`;}
  function pointAt(progress){const pts=state.route.geometry.coordinates;let total=state.route.distance*progress,walked=0;for(let i=1;i<pts.length;i++){const p1=L.latLng(pts[i-1][1],pts[i-1][0]),p2=L.latLng(pts[i][1],pts[i][0]),d=p1.distanceTo(p2);if(walked+d>=total){const f=d?(total-walked)/d:0;return L.latLng(p1.lat+(p2.lat-p1.lat)*f,p1.lng+(p2.lng-p1.lng)*f);}walked+=d;}return L.latLng(pts.at(-1)[1],pts.at(-1)[0]);}
  function startMove(){if(!state.route)return;state.playing=true;state.last=0;$('movementState').textContent='MOVING';$('movementTitle').textContent='Ambulance en route';$('movementSub').textContent='Playback follows the calculated road geometry.';$('startMove').disabled=true;$('pauseMove').disabled=false;state.raf=requestAnimationFrame(tick);}
  function tick(now){if(!state.playing)return;if(!state.last)state.last=now;const dt=Math.min((now-state.last)/1000,.1);state.last=now;const duration=Math.max(state.route.duration,60);state.progress=Math.min(1,state.progress+(dt*8)/duration);state.ambulance.setLatLng(pointAt(state.progress));$('progressBar').style.width=(state.progress*100).toFixed(1)+'%';$('movementSub').textContent=`${Math.round(state.progress*100)}% of route completed · demo playback`;
    if(state.progress>=1){state.playing=false;$('movementState').textContent='ARRIVED';$('movementTitle').textContent='Hospital reached';$('movementSub').textContent='Simulation playback completed.';$('pauseMove').disabled=true;$('startMove').disabled=true;return;}state.raf=requestAnimationFrame(tick);}
  function stopMove(){state.playing=false;if(state.raf)cancelAnimationFrame(state.raf);state.raf=0;state.last=0;}
  function pauseMove(){stopMove();$('movementState').textContent='PAUSED';$('movementTitle').textContent='Movement paused';$('startMove').disabled=false;$('pauseMove').disabled=true;}
  function resetMove(){stopMove();if(!state.route)return;state.progress=0;state.ambulance.setLatLng([state.route.geometry.coordinates[0][1],state.route.geometry.coordinates[0][0]]);$('progressBar').style.width='0%';$('movementState').textContent='ROUTE READY';$('movementTitle').textContent='Ambulance ready to depart';$('movementSub').textContent='Playback reset to route origin.';$('startMove').disabled=false;$('pauseMove').disabled=true;}
  $('locate').onclick=()=>{if(!navigator.geolocation){setHint('originHint','Geolocation is not supported by this browser.');return;}setHint('originHint','Requesting device location…');navigator.geolocation.getCurrentPosition(p=>{setOrigin([p.coords.latitude,p.coords.longitude],'Current device location');map.setView([p.coords.latitude,p.coords.longitude],15);},e=>setHint('originHint',e.code===1?'Location permission was denied. You can search an address instead.':'Could not retrieve location. Search an address instead.'),{enableHighAccuracy:true,timeout:12000,maximumAge:10000});};
  $('origin').addEventListener('keydown',e=>{if(e.key==='Enter')searchOrigin();});$('hospital').addEventListener('keydown',e=>{if(e.key==='Enter')searchHospitals();});$('findHospitals').onclick=searchHospitals;$('routeBtn').onclick=calculateRoute;$('startMove').onclick=startMove;$('pauseMove').onclick=pauseMove;$('resetMove').onclick=resetMove;
  $('clearBtn').onclick=()=>{state.origin=null;state.hospital=null;if(originMarker)map.removeLayer(originMarker);if(hospitalMarker)map.removeLayer(hospitalMarker);$('origin').value='';$('hospital').value='';$('hospitalResults').innerHTML='';$('selectedHospital').innerHTML='<span class="mini-icon">+</span><div><b>No hospital selected</b><small>Choose a hospital to calculate a route.</small></div>';setHint('originHint','Location permission is requested only when you press ◎.');clearRoute();map.setView([17.385,78.4867],12);$('mapTitle').textContent='Explore the map';};
  $('fitMap').onclick=()=>{if(state.routeLine)map.fitBounds(state.routeLine.getBounds().pad(.15));else if(state.origin)map.setView(state.origin,14);};
  $('trafficToggle').onclick=()=>{state.trafficOn=!state.trafficOn;$('trafficToggle').classList.toggle('active',state.trafficOn);state.trafficLines.forEach(l=>state.trafficOn?l.addTo(map):map.removeLayer(l));};
  map.on('click',e=>{if(!state.origin){setOrigin(e.latlng,'Map-selected origin');}else if(!state.hospital){setHospital({lat:e.latlng.lat,lon:e.latlng.lng,name:'Map-selected destination',display:'Map-selected destination'});}});
})();
