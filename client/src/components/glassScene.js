import { propertyMesh } from "./propertyMesh.js";
import { bounds, wallHeight } from "../utils/floorLayout.js";
import { clamp, roomAnchor } from "../utils/mapCamera.js";
import { corners, localFrame, furnish } from "./roomFurnishings.js";

// Canvas fallback for devices without WebGL and for the architectural plan.
export function drawScene(ctx, layout, selected, alerts, view, plan, moving) {
  const {width,height,scale,depth} = view;
  let base = 0;
  const screen = (p,z=0) => view.screen(p,base+z);
  function path(points, fill, stroke, weight = 1, closed = true) {
    const shape = new Path2D();
    points.forEach(([x,y],i) => i ? shape.lineTo(x,y) : shape.moveTo(x,y));
    if (closed) shape.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(shape); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = weight; ctx.stroke(shape); }
    return shape;
  }
  function line(a,b,color,weight) { path([a,b], null, color, weight, false); }
  function gradient(a,b,...colors) {
    const g = ctx.createLinearGradient(...a,...b);
    colors.forEach((color,i) => g.addColorStop(i/(colors.length-1),color));
    return g;
  }
  function glow([x,y], radius, color) {
    const g = ctx.createRadialGradient(x,y,0,x,y,radius);
    g.addColorStop(0,color); g.addColorStop(1,"transparent");
    ctx.fillStyle = g;
    ctx.fillRect(x-radius,y-radius,2*radius,2*radius);
  }
  ctx.clearRect(0,0,width,height);
  ctx.lineJoin = "round";
  if (layout.overview) {
    const order = [...layout.rooms].sort((a,b) => a.elevation-b.elevation || depth(a.points[0])-depth(b.points[0]));
    for (const block of order) {
      const alarm = Boolean(alerts.get(block._id)?.length);
      const facing = [-view.c,view.s,view.c,-view.s];
      if (!moving) {
        ctx.save();
        ctx.shadowColor = alarm ? "#ff233c" : "#000";
        ctx.shadowBlur = 24;
        path(block.points.map(p=>view.screen(p,block.elevation-.18)),"#131c27");
        ctx.restore();
      }
      for (const face of propertyMesh(block,alarm)) {
        if ((face.side>=0 && facing[face.side]<=0) || (face.entrance && view.c<=0)) continue;
        const projected=face.pts.map(p=>view.screen(p,p.z));
        const glass = face.material==="window" || face.material==="rail";
        const fill = !moving && glass ? gradient(projected[0],projected[3],"#192836",face.color,face.color,"#273745")
          : face.color;
        path(projected,fill,glass && !moving ? "#daf7ff22" : null,.7);
      }
    }
    return;
  }
  for (const level of layout.levels) {
    base = level[0].elevation || 0;
    drawLevel(level);
  }

  function drawLevel(rooms) {
    const walls = [], items = [];
    for (const room of rooms) {
      const points = room.points.map(p => screen(p));
      const active = room._id === selected;
      const count = alerts.get(room._id)?.length || 0;
      const color = count ? "#ff394d" : "#53ffcd";
      const b = bounds(room.points);
      const mid = roomAnchor(room);
      const floor = bounds(points.map(([x,y]) => ({x,y})));
      const lower = points.map(([x,y]) => [x,y+(plan ? 0 : .24*scale)]);
      const edge = active || count ? color : "#b5d3e4";
      if (!plan && active && !moving) {
        ctx.save();
        ctx.shadowColor = color; ctx.shadowBlur = 34;
        path(lower,color+"48",color+"66",3);
        ctx.restore();
      }
      ctx.save();
      ctx.shadowBlur = moving ? 0 : 18; ctx.shadowOffsetY = 12; ctx.shadowColor = "#000e";
      path(lower,"#080d0e",edge+(active?"ae":"42"));
      ctx.restore();
      if (!plan) points.forEach((p,i) => {
        const j = (i+1)%points.length;
        path([p,points[j],lower[j],lower[i]],gradient(p,lower[i],"#415052","#172329","#081015"));
      });
      const base = gradient([floor.x,floor.y],[floor.x+floor.width,floor.y+floor.height],
        ...(active ? ["#153739","#56887b","#1d4441"] : ["#352922","#897564","#372f2d"]));
      const slab = path(points,base,edge+"8a",1.2);
      ctx.save(); ctx.clip(slab);
      if (!plan) {
        // Stagger the floor boards in world space so they rotate with the room.
        const plank = Math.max(.23, Math.max(b.width,b.height)/100);
        for (let row = 0; row*plank < b.height && !moving && scale > 14; row++) {
          const y = b.y + row*plank;
          const start = screen({x:b.x,y}), end = screen({x:b.x+b.width,y});
          line(start,end,"#0a101832",.85);
          if (row%3 === 0) path([start,end,screen({x:b.x+b.width,y:y+plank}),screen({x:b.x,y:y+plank})],"#ffd19b0b");
          for (let x=b.x + row%3*plank*2.5; x < b.x+b.width; x+=plank*7.5) {
            line(screen({x,y}),screen({x,y:y+plank}),"#10151b33",.7);
          }
        }
        ctx.shadowBlur = 18; ctx.shadowColor = "#000";
        path(points,null,"#0005",8);
        ctx.shadowBlur = 0;
        if (active) glow(screen(mid),scale*3,edge+"4a");
        path(points,null,edge+"29",2);
      }
      ctx.restore();
      const h = wallHeight(room);
      room.points.forEach((p,i) => {
        const q = room.points[(i+1)%room.points.length];
        const type = room.walls?.find(w => w.fromIndex === i)?.type;
        walls.push({ p,q,type,h,active,edge,depth:(depth(p)+depth(q))/2,id:room._id });
      });
      for (const item of room.amenities || []) items.push({item,active,room,slab});
    }

    // Furniture uses local metre coordinates and each saved amenity's rotation.
    for (const {item,active,room,slab} of items.sort((a,b) => depth(a.item)-depth(b.item))) {
      const at = localFrame(item);
      function block(x,y,w,d,z,h,n,tone) {
        const components = tone || (active ? [.88,1.06,1] : [1,.98,.935]);
        const shade = value => "rgb(" + components.map(c=>c*value).join(" ") + ")";
        const pts = corners(w,d).map(([u,v]) => at(x+u,y+v));
        const top = pts.map(p => screen(p,z+h)), bottom = pts.map(p => screen(p,z));
        if (!plan) {
          if (z === 0) {
            ctx.save(); ctx.shadowBlur = moving ? 0 : scale*.25; ctx.shadowOffsetY = scale*.12; ctx.shadowColor = "#000";
            path(bottom,"#0009"); ctx.restore();
          }
          bottom.forEach((a,i) => {
            const j = (i+1)%4;
            if (bottom[j][0] < a[0]) path([a,bottom[j],top[j],top[i]],shade(n*(i%2 ? .48 : .66)),"#0002",.6);
          });
        }
        path(top,gradient(top[0],top[2],shade(n),shade(n*.73)),"#ffffff26",.65);
      }
      furnish(item, room, at, {
        block,
        rug() {
          ctx.save(); ctx.clip(slab);
          block(0,.25,2.3,2.64,0,.018,72);
          if (!plan) {
            for (const inset of [.06,.11]) path(corners(2.3-2*inset,2.64-2*inset)
              .map(([x,y]) => screen(at(x,y+.25),.018)),null,"#dbeaff52",.7);
          }
          ctx.restore();
        },
        lamp(spot) {
            const light = screen(spot,.76);
            glow(light,scale*.88,"#ffba587d");
            glow(light,scale*.39,"#ffdc88bc");
            ctx.fillStyle = "#fff6d9";
            ctx.beginPath(); ctx.arc(...light,scale*.115,0,Math.PI*2); ctx.fill();
        },
        display() {
            const display = [[-.54,.51],[.54,.51],[.54,1.15],[-.54,1.15]].map(([x,z]) => screen(at(x,.05),z));
            path(display,gradient(display[3],display[1],"#162337","#54677e","#202f49","#0e141f"));
        },
      }, plan, scale);
      if (item.status && item.status !== "working") glow(screen(item,1),12,"#ff974a");
    }

    // Transparent wall faces, lighting along the sill and polished glass caps.
    for (const {p,q,h,type,active,edge,id} of walls.sort((a,b) => a.depth-b.depth)) {
      const a = screen(p), b = screen(q), u = screen(p,h), v = screen(q,h);
      const door = type === "door", pane = type === "window";
      if (plan) {
        line(a,b,door ? "#ffcb72" : pane ? "#8dceef" : edge,3);
        continue;
      }
      const face = path([a,b,v,u],gradient(a,u,edge+(active?"76":"35"),edge+(pane?"08":"0d"),"#03131a32",edge+(active?"52":"29")),edge+"52",.8);
      // Narrow specular streaks and a second rim give each glass panel thickness.
      if (Math.abs(a[0]-b[0]) > 16) {
        const shine = ctx.createLinearGradient(a[0],a[1],b[0],b[1]+(b[0]-a[0])*.29);
        for (const [t,alpha] of [[0,"04"],[.19,"1b"],[.2,"03"],[.26,"03"],[.27,"22"],[.48,"00"],[.83,"06"],[1,"28"]]) {
          shine.addColorStop(t,"#edffff"+alpha);
        }
        ctx.fillStyle = shine; ctx.fill(face);
        line([u[0],u[1]+2],[v[0],v[1]+2],edge+"55",1);
      }
      if (active) {
        ctx.save(); ctx.shadowColor = edge; ctx.shadowBlur = moving ? 0 : 14;
        line(a,b,edge+"9c",2.6); line(u,v,edge,3.5); ctx.restore();
      }
      if (pane || door) {
        const steps = door ? 3 : Math.max(2,Math.ceil(Math.hypot(p.x-q.x,p.y-q.y)/1.35));
        for (let k=1; k<steps; k++) {
          const t = k/steps;
          const r = {x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t};
          line(screen(r),screen(r,h),"#0d191fc9",2.4);
          line(screen(r),screen(r,h),edge+"8c",.8);
        }
        if (door) line(screen({x:(2*p.x+q.x)/3,y:(2*p.y+q.y)/3}),screen({x:(p.x+2*q.x)/3,y:(p.y+2*q.y)/3}),"#ffd17d",2);
      }
      line(a,u,edge+"a1",1.25);
      line(u,v,active?"#edfffb":edge+"9a",active ? 1.5 : 1.1);
      if (active) glow(u,scale*.53,edge+"85");
      ctx.fillStyle = active ? "#fff" : "#b7c1c6";
      ctx.beginPath(); ctx.arc(...u,clamp(scale*.042,1,2.7),0,2*Math.PI); ctx.fill();
    }
  }
}
