// Canvas renderer: road network, queue density, signal heads and ambulance.
var COLOURS = { green: "#4fe18b", amber: "#f6bd4b", red: "#ef6268" };
function place(i) { return { x: 60 + (i % COLS) * BLOCK, y: 60 + Math.floor(i / COLS) * BLOCK }; }
function pointBefore(p, side, d) {
  if (side === "W") return { x:p.x-d, y:p.y-5 };
  if (side === "E") return { x:p.x+d, y:p.y+5 };
  if (side === "N") return { x:p.x+5, y:p.y-d };
  return { x:p.x-5, y:p.y+d };
}
function rounded(c,x,y,w,h,r){c.beginPath();c.roundRect(x,y,w,h,r);c.fill();}
function draw(canvas, sim) {
  var c=canvas.getContext("2d"), i,s,q;
  c.clearRect(0,0,600,360); c.fillStyle="#101e18"; c.fillRect(0,0,600,360);
  // Subtle map grid
  c.strokeStyle="#172b21";c.lineWidth=1;c.setLineDash([2,7]);
  for(i=0;i<600;i+=30){c.beginPath();c.moveTo(i,0);c.lineTo(i,360);c.stroke();}
  for(i=0;i<360;i+=30){c.beginPath();c.moveTo(0,i);c.lineTo(600,i);c.stroke();}c.setLineDash([]);
  // Roads
  c.fillStyle="#26352e";
  for(i=0;i<ROWS;i++)c.fillRect(0,place(i*COLS).y-17,600,34);
  for(i=0;i<COLS;i++)c.fillRect(place(i).x-17,0,34,360);
  c.strokeStyle="#53645a";c.lineWidth=1;c.setLineDash([8,8]);
  for(i=0;i<ROWS;i++){c.beginPath();c.moveTo(0,place(i*COLS).y);c.lineTo(600,place(i*COLS).y);c.stroke();}
  for(i=0;i<COLS;i++){c.beginPath();c.moveTo(place(i).x,0);c.lineTo(place(i).x,360);c.stroke();}c.setLineDash([]);
  // Route glow
  c.beginPath();for(i=0;i<sim.route.length;i++){var rp=place(sim.route[i]);if(i===0)c.moveTo(rp.x,rp.y);else c.lineTo(rp.x,rp.y);}
  c.strokeStyle="#45d982";c.lineWidth=10;c.globalAlpha=.12;c.stroke();c.globalAlpha=1;c.lineWidth=3;c.strokeStyle="#54e795";c.stroke();
  // Junctions and queues
  for(i=0;i<sim.junctions.length;i++){
    var j=sim.junctions[i],p=place(i);c.fillStyle="#34463b";rounded(c,p.x-14,p.y-14,28,28,5);
    for(s=0;s<4;s++){
      var side=SIDES[s],active=j.phase===axisOf(side)&&j.state==="green",col=active?COLOURS.green:(j.state==="amber"&&j.phase===axisOf(side)?COLOURS.amber:COLOURS.red),sp=pointBefore(p,side,22);
      c.beginPath();c.arc(sp.x,sp.y,4,0,Math.PI*2);c.fillStyle=col;c.shadowColor=col;c.shadowBlur=active?10:3;c.fill();c.shadowBlur=0;
      var count=Math.min(j.queue[side],5);for(q=0;q<count;q++){var cp=pointBefore(p,side,34+q*9);c.fillStyle=q<2?"#c5d5ca":"#71887a";rounded(c,cp.x-2.5,cp.y-2.5,5,5,1);}
    }
    c.fillStyle="#8ba194";c.font="8px DM Mono,monospace";c.textAlign="center";c.fillText(String(i+1).padStart(2,"0"),p.x,p.y+3);
  }
  // Crash and hospital markers
  function marker(idx,letter,color){var p=place(idx);c.beginPath();c.arc(p.x,p.y,12,0,Math.PI*2);c.fillStyle=color;c.fill();c.strokeStyle="#eaffef";c.lineWidth=1.5;c.stroke();c.fillStyle="#071410";c.font="bold 11px Manrope,sans-serif";c.textAlign="center";c.fillText(letter,p.x,p.y+4);}
  marker(START,"C","#f3c76a");marker(HOSPITAL,"H","#75b9ff");
  // Ambulance position
  var amb=sim.amb,at=place(HOSPITAL);
  if(!amb.done){var target=sim.route[amb.leg+1];at=pointBefore(place(target),sideFrom(sim.route[amb.leg],target),BLOCK-amb.dist);}
  c.save();c.translate(at.x,at.y);c.shadowColor="#fff";c.shadowBlur=13;c.fillStyle="#f4f8f5";rounded(c,-9,-6,18,12,3);c.shadowBlur=0;c.fillStyle="#e94f59";c.fillRect(-2,-4,4,8);c.fillStyle="#243a2e";c.fillRect(-6,-3,3,6);c.fillRect(3,-3,3,6);c.restore();
  // small map label
  c.textAlign="left";c.font="8px DM Mono,monospace";c.fillStyle="#6f8979";c.fillText("CORRIDOR / "+sim.route.length+" NODES",12,18);
}
