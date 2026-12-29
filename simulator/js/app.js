// Interface state and deterministic side-by-side simulation loop.
var seed=7,running=false,paused=false,last=0,accumulator=0,rafId=0,fixed,smart;
function el(id){return document.getElementById(id);}
function reset(){
  if(rafId)cancelAnimationFrame(rafId);
  rafId=0;
  var preset=el("preset").value,green=Math.max(10,Math.min(90,Number(el("green").value)||45)),mode=el("commander").checked?"commander":"fixed";
  el("green").value=green;fixed=makeSim(preset,seed,green,mode);smart=makeSim(preset,seed,green,"greenwave");
  running=false;paused=false;accumulator=0;el("pause").disabled=true;el("pause").textContent="Ⅱ Pause";
  el("leftName")&&(el("leftName").textContent=mode==="commander"?"Commander mode":"Fixed timers");
  el("resultTitle").textContent="Ready when you are.";
  el("result").textContent=mode==="commander"?"Commander Mode is active. Click a junction on the left map to request a signal change.":"Launch the race to compare conventional fixed timing with predictive pre-emption.";
  el("raceStatus").className="race-status";el("raceStatus").innerHTML='<span class="status-dot"></span> READY TO SIMULATE';
  el("mapHint").textContent=mode==="commander"?"C = crash location · H = destination hospital · Click a junction on the left map to switch its signal.":"C = crash location · H = destination hospital · Green route = computed ambulance path";
  el("left").style.cursor=mode==="commander"?"crosshair":"default";
  show();
}
function show(){
  draw(el("left"),fixed);draw(el("right"),smart);
  el("leftTime").textContent=fixed.amb.time.toFixed(1)+"s"+(fixed.amb.done?" · ARRIVED":"");
  el("rightTime").textContent=smart.amb.time.toFixed(1)+"s"+(smart.amb.done?" · ARRIVED":"");
  var gap=fixed.amb.time-smart.amb.time;
  el("saved").innerHTML=(running||fixed.amb.done||smart.amb.done?(gap>=0?"+":"")+gap.toFixed(1):"—")+'<small>sec</small>';
  el("eta").innerHTML=(smart.amb.done?smart.amb.time.toFixed(1):(running?smart.amb.time.toFixed(1):"—"))+'<small>sec</small>';
  var extra=smart.waitSum/Math.max(smart.cars,1)-fixed.waitSum/Math.max(fixed.cars,1);
  el("cross").innerHTML=(running||smart.amb.done?(extra>0?"+":"")+extra.toFixed(1):"—")+'<small>sec / vehicle</small>';
  el("cleared").innerHTML=smart.amb.leg+'<small> / '+(smart.route.length-1)+'</small>';
}
function finish(){running=false;el("pause").disabled=true;el("raceStatus").className="race-status";el("raceStatus").innerHTML='<span class="status-dot"></span> SIMULATION COMPLETE';var gap=fixed.amb.time-smart.amb.time;
  el("resultTitle").textContent=gap>=0?"GreenWave reached the hospital first.":"Conventional timing was faster this run.";
  el("result").textContent=gap>=0?"The predictive controller completed the route "+gap.toFixed(1)+" seconds sooner in this simulated scenario. Results are illustrative, not a real-world guarantee.":"The fixed-timer baseline completed this route "+Math.abs(gap).toFixed(1)+" seconds sooner. This is useful feedback for tuning the pre-emption rules.";show();}
function frame(now){
  if(!running||paused){rafId=0;return;}
  if(!last)last=now;
  var elapsed=Math.min((now-last)/1000,.1)*Number(el("speed").value);accumulator+=elapsed;while(accumulator>=.1){step(fixed,.1);step(smart,.1);accumulator-=.1;}if(fixed.amb.done&&smart.amb.done)finish();show();
  last=now;
  if(running&&!paused)rafId=requestAnimationFrame(frame);else rafId=0;
}
function start(){reset();running=true;paused=false;last=0;el("pause").disabled=false;el("raceStatus").className="race-status running";el("raceStatus").innerHTML='<span class="status-dot"></span> SIMULATION LIVE';el("resultTitle").textContent="Race in progress";el("result").textContent="Both corridors are running identical seeded traffic. GreenWave is calculating and pre-clearing the route.";rafId=requestAnimationFrame(frame);}
el("start").onclick=start;
el("demo").onclick=function(){el("preset").value="rush";el("speed").value="4";el("commander").checked=false;seed=7;start();};
el("again").onclick=function(){seed=(seed+13)%2147483646;reset();};
el("pause").onclick=function(){if(!running)return;paused=!paused;el("pause").textContent=paused?"▶ Resume":"Ⅱ Pause";el("raceStatus").innerHTML=paused?'<span class="status-dot"></span> PAUSED':'<span class="status-dot"></span> SIMULATION LIVE';if(!paused&&!rafId){last=0;rafId=requestAnimationFrame(frame);}};
el("preset").onchange=reset;el("green").onchange=reset;el("commander").onchange=reset;
el("left").onclick=function(event){if(fixed.mode!=="commander")return;var box=el("left").getBoundingClientRect(),x=(event.clientX-box.left)*600/box.width,y=(event.clientY-box.top)*360/box.height;for(var i=0;i<fixed.junctions.length;i++){var p=place(i);if(Math.abs(x-p.x)<25&&Math.abs(y-p.y)<25){switchSignal(fixed.junctions[i]);break;}}};
reset();
if(new URLSearchParams(location.search).get("demo")==="1")el("demo").click();
