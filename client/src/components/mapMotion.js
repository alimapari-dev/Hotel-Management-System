import { clamp, homeCamera, pickRoom, projectView, roomAnchor, zoomAt } from "../utils/mapCamera.js";
import { createGlassGPU } from "./glassGPU.js";
import { drawScene } from "./glassScene.js";

// The render loop owns the camera and label transforms. No React state or
// geometry allocations in pointer events. Sleep once the camera settles.
export function mapMotion(canvas, tags, plan, fallback, onLost, inspect, onWideChange) {
  const gl = !plan && !fallback && canvas.getContext("webgl2", {antialias:true, alpha:true});
  const gpu = gl && createGlassGPU(gl);
  if (gl && !gpu) { onLost(); return; }
  const ctx = !gpu && canvas.getContext("2d");
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const pointers = new Map();
  let layout, active, alerts, labels, pulses, view, camera, goal;
  let width=0, height=0, request=0, last=0, dragging=false, spin=0, lastMove=0;
  const container=canvas.parentElement;
  const grid=container.querySelector(".map-grid div");
  let slowFrames=0, lowResolution=false;
  let flight=null;
  function cancelFlight() {
    if (!flight) return;
    flight=null;
    goal={...camera};
    container.classList.remove("approaching");
  }
  function fly(id,arrive) {
    const block=layout.rooms.find(r=>r._id===id);
    if (!block || motion.matches || !view) return arrive();
    spin=0;
    const anchor=roomAnchor(block);
    const z=(block.elevation || 0)+(block.displayHeight || 0)*.48;
    const target={...camera,zoom:Math.min(7,camera.zoom*2.45),yaw:camera.yaw+.16,x:0,y:0};
    const [x,y]=projectView(layout,width,height,target,plan).screen(anchor,z);
    target.x=width/2-x;
    target.y=height/2-y;
    flight={from:{...camera},target,start:performance.now(),arrive};
    container.classList.add("approaching");
    schedule();
  }
  function schedule() {
    if (!request) request = requestAnimationFrame(frame);
  }
  function frame(now) {
    request=0;
    if (!width || !height || !layout) return;
    if (last) {
      slowFrames=clamp(slowFrames+(now-last>21 ? 1 : -1),0,6);
      if (slowFrames>=4) lowResolution=true;
    }
    const dt = last ? clamp(now-last,1,48) : 12;
    last=now;
    if (!pointers.size && !motion.matches && Math.abs(spin)>.00006) {
      goal.yaw+=spin*dt;
      spin*=Math.exp(-dt/175);
    }
    let moving=false;
    const ease = motion.matches ? 1 : 1-Math.exp(-dt/(pointers.size?25:65));
    if (flight) {
      const t=motion.matches ? 1 : clamp((now-flight.start)/520,0,1);
      const f=t*t*(3-2*t);
      for (const key of Object.keys(flight.target)) {
        camera[key]=flight.from[key]+(flight.target[key]-flight.from[key])*f;
      }
      moving=true;
      if (t===1) {
        const {arrive}=flight;
        cancelFlight();
        arrive();
      }
    } else for (const key of ["yaw","pitch","zoom","x","y"]) {
      const diff=goal[key]-camera[key];
      if (ease<1 && Math.abs(diff)>(key==="x" || key==="y" ? .06 : .0002)) {
        camera[key]+=diff*ease;
        moving=true;
      } else camera[key]=goal[key];
    }
    // Retain all geometry and text. Only lower the number of shaded pixels
    // after repeated dropped frames, then redraw at full density on release.
    const interacting=moving || (dragging && pointers.size>0);
    const maxRatio=lowResolution ? .78 : 1.25;
    // Supersample fine mullions and fixture edges when still, including on
    // standard-density monitors. Cap the render target on large displays.
    const density = devicePixelRatio || 1;
    const stillRatio = Math.min(2, Math.max(density,gpu ? 1.75 : 1.25),
      Math.max(1,Math.sqrt(4_000_000/(width*height))));
    const ratio=interacting ? Math.min(density,maxRatio) : stillRatio;
    const w=Math.max(1,Math.round(width*ratio)), h=Math.max(1,Math.round(height*ratio));
    if (canvas.width!==w || canvas.height!==h) { canvas.width=w; canvas.height=h; }
    view=projectView(layout,width,height,camera,plan);
    // Move an already painted grid as a single layer. Keep the transform
    // periodic so panning is unbounded even on a small graphics surface.
    const {c,s,tilt,cx,cy}=view;
    const dx=cx-width/2, dy=(cy-height/2)/tilt;
    const x=(dx*c+dy*s)%64-gridRadius, y=(dy*c-dx*s)%64-gridRadius;
    grid.style.transform="matrix("+[c,s*tilt,-s,c*tilt,width/2+c*x-s*y,height/2+(s*x+c*y)*tilt]+")";
    if (gpu) gpu.draw(view);
    else {
      ctx.setTransform(ratio,0,0,ratio,0,0);
      drawScene(ctx,layout,active,alerts,view,plan,moving);
    }
    // Only update projected silhouettes when the camera moves. CSS animates
    // opacity on the compositor, so idle alerts never restart the draw loop.
    for (const {el,block} of pulses) {
      const roof = block.displayHeight - (block.summaryType==="building" && block.stories ? .41 : 0);
      const top = block.points.map(p=>view.screen(p,block.elevation+roof));
      const base = block.points.map(p=>view.screen(p,block.elevation));
      const left = top.reduce((a,b)=>a[0]<b[0]?a:b);
      const right = top.reduce((a,b)=>a[0]>b[0]?a:b);
      const shape = [left, top.reduce((a,b)=>a[1]<b[1]?a:b), right, base[top.indexOf(right)],
        base.reduce((a,b)=>a[1]>b[1]?a:b), base[top.indexOf(left)]];
      el.style.clipPath = "polygon("+shape.map(([x,y])=>x+"px "+y+"px").join(",")+")";
    }
    const occupied=[];
    for (const l of labels) {
      const [x,base]=view.screen(l.anchor,l.z);
      const y=layout.overview || plan ? base : base + (layout.stacked
        ? l.anchor.offset*view.scale*view.tilt + 9
        : Math.min(l.depth/Math.max(.001,Math.abs(c)),l.width/Math.max(.001,Math.abs(s)))*view.scale*tilt + 4);
      const hide=x<0 || y<0 || x>width || y>height+14 ||
        occupied.some(o=>Math.abs(o.x-x)<(width<500?80:108) && Math.abs(o.y-y)<30);
      if (l.el.hidden!==hide) l.el.hidden=hide;
      if (!hide) {
        occupied.push({x,y});
        l.el.style.transform="translate3d("+x+"px,"+Math.min(y,height-17)+"px,0) translate(-50%,-50%)";
      }
    }
    if (moving) schedule();
    else {
      last=0;
      if (!interacting) {
        slowFrames=0; lowResolution=false;
      }
    }
  }
  function update(next, id, issues) {
    if (!layout) {
      camera=homeCamera(next,plan);
      goal={...camera};
    }
    if (layout!==next || active!==id || alerts!==issues) gpu?.update(next,id,issues);
    layout=next; active=id; alerts=issues;
    const blocks=new Map(next.rooms.map(r=>[r._id,r]));
    pulses=Array.from(container.querySelectorAll(".property-pulse"),el=>({el,block:blocks.get(el.dataset.block)}));
    labels=layout.rooms.filter(r=>tags.has(r._id)).map(r=>{
      const anchor=roomAnchor(r);
      return {
        el:tags.get(r._id), anchor,
        depth:Math.max(...r.points.map(p=>Math.abs(p.y-anchor.y))),
        width:Math.max(...r.points.map(p=>Math.abs(p.x-anchor.x))),
        z:(r.elevation || 0) + (r.displayHeight || 0) * (layout.stacked ? .45 : .22),
        priority:r._id===active ? Infinity : alerts.get(r._id)?.length || 0
      };
    }).sort((a,b)=>b.priority-a.priority);
    schedule();
  }
  let gridRadius=0;
  const resize=new ResizeObserver(([entry])=>{
    width=entry.contentRect.width; height=entry.contentRect.height;
    onWideChange(width > height * 2.25);
    gridRadius=Math.ceil(Math.hypot(width,height*2.25)/128)*64+64;
    grid.style.width=grid.style.height=gridRadius*2+"px";
    schedule();
  });
  resize.observe(canvas);
  function reset(enter=false) {
    cancelFlight();
    spin=0;
    const home=homeCamera(layout,plan);
    if (enter && !motion.matches) camera={...home,zoom:.68,yaw:home.yaw-.26,pitch:home.pitch*.76};
    camera.yaw=home.yaw+Math.atan2(Math.sin(camera.yaw-home.yaw),Math.cos(camera.yaw-home.yaw));
    goal=home;
    schedule();
  }
  function zoom(factor,x=0,y=0) { zoomAt(goal,factor,x,y); schedule(); }
  function rotate(amount) { spin=0; goal.yaw+=amount; schedule(); }
  function wheel(event) {
    if (!event.ctrlKey && !event.metaKey) return;
    cancelFlight();
    event.preventDefault();
    const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?height:1);
    const rect=canvas.getBoundingClientRect();
    zoom(Math.exp(-clamp(delta,-180,180)*(event.ctrlKey ? .006 : .0016)),event.clientX-rect.left-width/2,event.clientY-rect.top-height/2);
  }
  function down(e) {
    if (e.pointerType === "touch" && !canvas.closest(".expanded")) return;
    if (pointers.size>=2) return;
    cancelFlight();
    const label=e.target.closest(".map-tag")?.dataset.room;
    e.preventDefault();
    canvas.focus({preventScroll:true});
    canvas.setPointerCapture(e.pointerId);
    spin=0;
    lastMove=e.timeStamp;
    dragging=pointers.size>0;
    pointers.set(e.pointerId,{label,x:e.clientX,y:e.clientY,pan:plan || e.shiftKey || e.button!==0});
  }
  function move(e) {
    const p=pointers.get(e.pointerId);
    if (!p) return;
    const dx=e.clientX-p.x, dy=e.clientY-p.y;
    if (!dragging && Math.hypot(dx,dy)<3) return;
    dragging=true;
    if (pointers.size===2) {
      const other=[...pointers.values()].find(v=>v!==p);
      const length=Math.hypot(p.x-other.x,p.y-other.y);
      const rect=canvas.getBoundingClientRect();
      const ratio=Math.hypot(e.clientX-other.x,e.clientY-other.y)/Math.max(1,length);
      zoomAt(goal,clamp(ratio,.7,1.4),(p.x+other.x-width)/2-rect.left,(p.y+other.y-height)/2-rect.top);
      goal.x+=dx/2; goal.y+=dy/2;
      spin=0;
    } else if (p.pan) {
      goal.x+=dx; goal.y+=dy;
    } else {
      const delta=dx*.006;
      goal.yaw+=delta;
      goal.pitch=clamp(goal.pitch+dy*.005,.13,1.54);
      const step=clamp(delta/Math.max(4,e.timeStamp-lastMove),-.006,.006);
      spin=spin*.6+step*.4;
    }
    lastMove=e.timeStamp;
    p.x=e.clientX; p.y=e.clientY;
    schedule();
  }
  function finish(e) {
    const p=pointers.get(e.pointerId);
    if (!pointers.delete(e.pointerId)) return;
    if (e.type!=="pointerup" || e.timeStamp-lastMove>60 || motion.matches) spin=0;
    if (!dragging && e.type==="pointerup" && e.button===0 && view) {
      const id=p.label || pickRoom(layout.rooms,view,e.offsetX,e.offsetY,plan);
      if (id) inspect(id);
    }
    schedule();
  }
  function key(e) {
    cancelFlight();
    if (e.key==="Home") reset();
    else if (e.key==="+" || e.key==="=") zoom(1.22);
    else if (e.key==="-") zoom(1/1.22);
    else if (e.key.startsWith("Arrow")) {
      const x=Number(e.key==="ArrowRight")-Number(e.key==="ArrowLeft");
      const y=Number(e.key==="ArrowDown")-Number(e.key==="ArrowUp");
      if(plan || e.shiftKey) { goal.x+=x*32; goal.y+=y*32; }
      else {rotate(x*.18);goal.pitch=clamp(goal.pitch+y*.12,.13,1.54);}
      schedule();
    } else return;
    e.preventDefault();
  }
  const events={pointerdown:down,pointermove:move,pointerup:finish,pointercancel:finish,lostpointercapture:finish,wheel};
  canvas.addEventListener("keydown",key);
  canvas.addEventListener("webglcontextlost",onLost);
  for(const [type,listener] of Object.entries(events)) container.addEventListener(type,listener,{passive:false});
  return {update,reset,fly,cancelFlight,dispose(){
    cancelFlight();
    resize.disconnect();
    cancelAnimationFrame(request);
    canvas.removeEventListener("keydown",key);
    canvas.removeEventListener("webglcontextlost",onLost);
    for(const [type,listener] of Object.entries(events)) container.removeEventListener(type,listener);
    gpu?.dispose();
  }};
}
