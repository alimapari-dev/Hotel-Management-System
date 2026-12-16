// Shared, camera-independent geometry for the WebGL scene and Canvas fallback.
// Quads wind around the footprint in plan order. Cull rear walls in Canvas.
const cache = new WeakMap();
export function propertyMesh(room, alarm) {
  const previous = cache.get(room);
  if (previous?.alarm === alarm) return previous.faces;
  const faces = [];
  const { points, elevation, displayHeight:h } = room;
  const tower = room.summaryType === "building";
  const accent = alarm ? "#ff394d" : "#62edcd";
  const tint = alarm ? "#482d37" : "#203d42";
  const roof = alarm ? "#68464b" : "#546361";
  const cx = (points[0].x+points[2].x)/2, cy = (points[0].y+points[2].y)/2;
  const w = points[1].x-points[0].x, d = points[2].y-points[0].y;
  function quad(pts,color,side=-1,material="metal") {
    const hex = parseInt(color.slice(1),16);
    faces.push({pts, color, side, material, rgb:[hex>>16,(hex>>8)&255,hex&255].map(v => v/255)});
  }
  function ring(width,depth,z,ox=0,oy=0) {
    return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y]) =>
      ({x:cx+ox+x*width/2,y:cy+oy+y*depth/2,z:elevation+z}));
  }
  function slab(width,depth,low,high,wall,top,ox=0,oy=0) {
    const a = ring(width,depth,low,ox,oy), b = ring(width,depth,high,ox,oy);
    for(let i=0;i<4;i++) {
      const j = (i+1)%4;
      quad([a[i],a[j],b[j],b[i]],wall,i);
    }
    quad(b,top);
  }
  // Stagger the foliage on each tier to break up the roof silhouette.
  function planter(x,y,z,size) {
    slab(size,size,z,z+.13,"#685742","#282619",x,y);
    const layers = [[.12,.34],[.27,.61],[.44,.42],[.54,.09]].map(([rise,r],k)=>
      Array.from({length:8},(_,j)=>{
        const angle=(j+k*.32)*Math.PI/4, radius=size*r*(1+.14*Math.sin(j*31+k+x));
        return {x:cx+x+radius*Math.cos(angle),y:cy+y+radius*Math.sin(angle),z:elevation+z+rise};
      }));
    const greens=["#1f4636","#265641","#397451","#569061"];
    for(let k=1;k<layers.length;k++) {
      const a=layers[k-1], b=layers[k];
      for(let j=0;j<8;j++) {
        const n=(j+1)%8;
        quad([a[j],a[n],b[n],b[j]],greens[k-j%2]);
      }
    }
    quad(layers[3].filter((_,i)=>i%2===0),greens[3]);
  }
  // A ledge only extends from the facade to the lip. Full horizontal
  // slabs would paint through the tower on devices without a depth buffer.
  function ledge(z) {
    const inside = ring(w,d,z+.025);
    const low = ring(w+.46,d+.46,z-.085), high = ring(w+.46,d+.46,z+.025);
    const trim = ring(w+.465,d+.465,z-.064), cap = ring(w+.465,d+.465,z-.04);
    for (let i=0;i<4;i++){
      const j=(i+1)%4;
      quad([low[i],low[j],high[j],high[i]],"#444948",i);
      quad([trim[i],trim[j],cap[j],cap[i]],alarm ? "#e97079" : "#eed09b",i);
      quad([inside[i],inside[j],high[j],high[i]],"#998575",i);
    }
  }
  slab(w+.86,d+.86,-.18,.035,"#152828","#525651");
  slab(w+.28,d+.28,.035,.087,accent,tint);
  const crown = tower && room.stories ? .56 : .12;
  const eaves = h-crown;
  slab(w,d,.087,eaves,"#111d2a",tint);
  const rows = Math.min(room.stories,16);
  for(let i=0;i<4;i++){
    const a=points[i], b=points[(i+1)%4], dx=b.x-a.x, dy=b.y-a.y;
    const length=Math.hypot(dx,dy);
    const at=(t,z,lift)=>({x:a.x+t*dx+lift*dy/length,y:a.y+t*dy-lift*dx/length,z:elevation+z});
    const panel=(l,r,lo,hi,color,lift=.012,material)=>quad([at(l,lo,lift),at(r,lo,lift),
      at(r,hi,lift),at(l,hi,lift)],color,i,material);
    const cols = Math.max(2,Math.round(length/(tower ? .81 : .8)));
    const step = (eaves-.17)/Math.max(1,rows);
    for(let j=0;j<cols;j++){
      const unit=.91/cols, start=.045+j*unit;
      for(let k=0;k<rows;k++){
        const bottom=.12+step*k;
        const seed=(j*31+k*13+i*23+rows*7)%19;
        const warm = seed<8 || (tower && k===0);
        const color=warm ? (seed%2 ? "#ffd295" : "#ffebc6") : seed<10 ? (alarm ? "#f47c7f" : "#92dbca") :
          seed<14 ? (alarm ? "#884452" : "#628083") : (alarm ? "#462a3e" : "#324c57");
        panel(start+.04*unit,start+.96*unit,bottom+.11*step,bottom+.91*step,color,.015,"window");
        if(tower) {
          // Paired panes and vertical mullions behind the balcony rail.
          panel(start+.48*unit,start+.51*unit,bottom+.1*step,bottom+.92*step,"#122434",.023);
          const end=start+.067*unit;
          quad([at(end,bottom,.02),at(end,bottom,.174),at(end,bottom+step,.174),at(end,bottom+step,.02)],"#594633",i);
          panel(start,end,bottom,bottom+step,"#c7ab85",.175);
        }
      }
    }
    if (tower && rows) {
      for (let k=1;k<rows;k++){
        const bottom=.12+k*step;
        panel(.03,.97,bottom+.03*step,bottom+.28*step,tint,.19,"rail");
        panel(.03,.97,bottom+.28*step,bottom+.298*step,"#d2c1a7",.195);
      }
    }
    for(const x of [.018,.95]) {
      panel(x,x+.032,.1,eaves,"#6d685e",.055);
      panel(x+.009,x+.016,.1,eaves,accent,.061);
    }
  }
  if (tower && rows) {
    const step=(eaves-.17)/rows;
    for(let k=1;k<rows;k++) {
      ledge(.12+step*k);
    }
    // Recessed lobby doors, illuminated canopy and two entrance steps.
    const entryStart=faces.length;
    const entryWidth=w*.31, entryHeight=Math.min(1.05,step*.87);
    slab(entryWidth+.37,.7,.02,.105,"#314456","#566978",0,d/2+.17);
    slab(entryWidth+.09,.48,.105,.16,"#223145","#748795",0,d/2+.14);
    slab(entryWidth,.18,.16,entryHeight,"#102537","#45607a",0,d/2+.05);
    for(const sign of [-1,1]){
      const post=sign*(entryWidth/2+.1);
      slab(.074,.074,.035,entryHeight,"#b68a58","#e0bd83",post,d/2+.49);
      planter(post*1.52,d/2+.17,.038,.44);
      slab(entryWidth*.42,.05,.18,entryHeight-.05,"#b68f65","#5e7581",sign*entryWidth*.24,d/2+.15);
      slab(.026,.04,.38,.59,"#fff0bf","#ffffff",sign*.066,d/2+.2);
    }
    slab(entryWidth+.39,.76,entryHeight,entryHeight+.045,"#ffe0a1","#dfb179",0,d/2+.22);
    slab(entryWidth+.44,.8,entryHeight+.045,entryHeight+.12,"#243444","#435262",0,d/2+.22);
    for (let i=entryStart;i<faces.length;i++) faces[i].entrance=true;
  }
  slab(w+.12,d+.12,eaves,eaves+.066,accent,accent);
  slab(w-.045,d-.045,eaves+.066,eaves+.12,roof,roof);
  if (tower && room.stories) {
    // Setback rooftop with raised parapet, roof lantern and service louvres.
    slab(w-.15,d-.15,h-.44,h-.37,"#677b8c","#203341");
    slab(w-.36,d-.36,h-.37,h-.34,"#293945",roof);
    slab(w*.53,d*.51,h-.34,h-.1,"#192933",tint);
    slab(w*.54,d*.52,h-.1,h-.055,accent,accent);
    slab(w*.5,d*.46,h-.055,h-.02,roof,"#1d3548");
    for(let j=-2;j<=2;j++){
      quad(ring(w*.079,d*.36,h,j*w*.09),alarm ? "#ab5962":"#689eaa",-1,"window");
    }
    for(const sign of [-1,1]){
      slab(.6,1.42,h-.34,h-.2,"#243342","#1a2936",sign*w*.36,0);
      for(let j=-4;j<=4;j++) quad(ring(.54,.068,h-.19,sign*w*.36,j*.145),"#708693");
      for(const x of [-2.14,-1.64,1.64,2.14]) planter(x,sign*1.29,h-.34,.37);
    }
  } else if (!tower) {
    // Recessed circulation spine between two banks of rooms.
    quad(ring(w-.38,.55,h+.01),tint);
    const bays = Math.min(10,Math.max(1,Math.ceil(room.roomCount/2)));
    for(let i=1;i<bays;i++){
      const x=(w-.4)*(i/bays-.5);
      quad(ring(.038,d-.35,h+.014).map(p=>({...p,x:p.x+x})),tint);
    }
  }
  cache.set(room,{alarm,faces});
  return faces;
}
