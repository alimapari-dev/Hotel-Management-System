import { propertyMesh } from "./propertyMesh.js";
import earcut from "earcut";
import { bounds, wallHeight } from "../utils/floorLayout.js";
import { isPointInPolygon } from "../utils/roomGeometry.js";
import { corners, furnish, localFrame } from "./roomFurnishings.js";

// One static vertex buffer. Orbit, zoom and pan only change uniforms.
// World axes are the stored plan x,y and the presentation height z.
const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 tint;
layout(location=2) in vec2 coord;
layout(location=3) in float material;
uniform vec4 orbit, frame, origin;
out vec3 color;
out vec2 uv;
out vec2 world;
flat out int kind;
void main(){
  kind=int(material); color=tint; uv=coord;
  vec2 p=position.xy-origin.xy;
  float d=dot(p,orbit.yx);
  vec2 q=vec2(dot(p,vec2(orbit.x,-orbit.y)),d*orbit.z-position.z*orbit.w);
  vec2 screen=(frame.xy+q*origin.z)/frame.zw;
  gl_Position=vec4(screen.x*2.-1.,1.-screen.y*2.,-(d*orbit.w+position.z*orbit.z)*origin.w,1.);
  world=position.xy;
  if(kind==7) gl_Position.xy+=(coord-.5)*vec2(1.,-1.)*origin.z*3.1/frame.zw;
}`;

const fragment = `#version 300 es
precision highp float;
precision highp int;
in vec3 color;
in vec2 uv;
in vec2 world;
flat in int kind;
uniform vec4 orbit, origin;
out vec4 result;
float stripe(float x,float w){return 1.-smoothstep(.0,w,abs(x));}
void main(){
  vec2 edge=min(uv,1.-uv);
  vec2 pixel=max(fwidth(uv),vec2(.00001));
  float border=min(edge.x/pixel.x,edge.y/pixel.y);
  if(kind==1){
    vec2 board=world/vec2(1.85,.23);
    board.x+=floor(board.y)*.37;
    vec2 seam=abs(fract(board+.5)-.5);
    float light=1.32-.72*length(uv-.47)-.18*exp(-max(0.,border)*.143);
    float grain=.014*sin(world.y*192.+sin(world.x*2.))*smoothstep(40.,90.,origin.z)+.03*sin(floor(board.y)*37.);
    grain+=.012*sin(dot(floor(board),vec2(72.3,21.4)));
    float joint=max(stripe(seam.y,.10),stripe(seam.x,.014))*smoothstep(10.,40.,origin.z);
    result=vec4(color*(light-.16*joint)+grain,1.);
  }else if(kind==2){
    float rim=stripe(border,1.15);
    result=vec4(color*(1.15-.19*(uv.x+uv.y))+.10*rim,1.);
  }else if(kind==3){
    result=vec4(color*(.54+.58*uv.y),1.);
  }else if(kind==4 || kind==5){
    bool selected=kind==5;
    float rim=stripe(border,selected?2.9:1.5);
    float halo=exp(-abs(border)*.22);
    float glint=fract(uv.x+.13*uv.y+.16*orbit.y);
    float gleam=.15*stripe(glint-.25,.08)+.09*stripe(glint-.37,.018);
    float alpha=selected?.082:.048;
    alpha+=(selected?.29:.14)*pow(abs(2.*clamp(uv.y,0.,1.)-1.),4.)+gleam;
    if(border<0.) alpha=0.;
    alpha+=rim*.61+halo*(selected?.34:.095);
    result=vec4(mix(color,vec3(1.),.58*rim+gleam),clamp(alpha,0.,1.));
  }else if(kind==6){
    vec2 v=max(abs(2.*uv-1.)-vec2(.52),vec2(0.));
    result=vec4(color,.55*(1.-smoothstep(.0,.48,length(v))));
  }else if(kind==7){
    float r=length(uv-.5);
    result=vec4(mix(color,vec3(1.),stripe(r,.11)),min(1.,stripe(r,.08)+.68*exp(-r*7.)));
  }else if(kind==9){
    // Glazed facades, with reflections anchored in world space during orbit.
    float warm=step(.68,color.r);
    float folds=cos(uv.x*75.)*smoothstep(16.,38.,1./pixel.x);
    float curtain=mix(.54+.11*folds,1.,smoothstep(.14,.25,edge.x));
    float edgeShade=.57+.43*smoothstep(.0,.19,edge.y);
    float skyline=fract(world.x*.105+world.y*.135+.12*uv.y+orbit.y*.17);
    float reflection=.19*stripe(skyline-.35,.18)+.11*stripe(skyline-.61,.035);
    float glow=.55+.45*uv.y+.29*stripe(uv.y-.78,.21);
    vec3 pane=color*mix(.49+.38*uv.y,curtain*glow,warm);
    pane+=warm*vec3(.38,.24,.10)*stripe(length(uv-vec2(.68,.64)),.25);
    pane+=vec3(.67,.84,1.)*reflection;
    pane*=edgeShade*smoothstep(.0,.06,edge.y);
    result=vec4(pane+.08*stripe(border,1.),1.);
  }else if(kind==10){
    float reflection=.12*stripe(fract(world.x*.27+world.y*.18+orbit.y*.25)-.55,.25);
    float joint=stripe(fract(uv.x*7.+.5)-.5,.025)*smoothstep(50.,130.,1./pixel.x);
    result=vec4(color*(.68+.94*uv.y)+reflection+.08*stripe(border,1.2)-.09*joint,1.);
  }else if(kind==11){
    // Piped seams and soft shading on linen and cushions.
    vec2 p=2.*uv-1.;
    float loft=1.-.16*dot(p*p,p*p);
    float seam=.085*stripe(border-2.,1.4);
    float crease=.028*sin(uv.x*47.+2.*sin(uv.y*7.))*smoothstep(0.,.48,abs(p.y));
    result=vec4(color*(loft+crease-seam)+.06*stripe(border,1.3),1.);
  }else if(kind==12){
    float wash=stripe(uv.x+uv.y*.35-.48,.34);
    result=vec4(color*(.72+.52*uv.y)+vec3(.15,.22,.27)*wash,1.);
  }else{
    result=vec4(color,.94);
  }
}`;

const FLOOR=1, TOP=2, SIDE=3, GLASS=4, LIT=5, SHADOW=6, LAMP=7, TRIM=8, PANE=9, RAIL=10, LINEN=11, DISPLAY=12;
const square = [[0,0],[1,0],[1,1],[0,1]];
const point = (p,z) => [p.x,p.y,z];
const neutral = [.62,.78,.88], mint = [.18,1,.76], coral = [1,.16,.25];

export function buildMesh(layout, selected, alerts) {
  const solids = [], transparent = [];
  function quad(list,pts,rgb,kind,uv=square) {
    for (const k of [0,1,2,0,2,3]) list.push(...pts[k],...rgb,...uv[k],kind);
  }
  for (const room of layout.rooms) {
    if (room.summaryType) {
      const alarm = Boolean(alerts.get(room._id)?.length);
      for (const {pts,rgb,side,material} of propertyMesh(room,alarm)) {
        const color = side >= 0 && side%2 ? rgb.map(v=>v*.80) : rgb;
        const kind = material==="window" ? PANE : material==="rail" ? RAIL : side<0 ? TOP : SIDE;
        quad(solids,pts.map(p=>point(p,p.z)),color,kind);
      }
      const base = room.points.map(p=>point({x:p.x+(p.x<room.points[1].x ? -1.55 : 1.55),
        y:p.y+(p.y<room.points[2].y ? -1.55 : 1.55)},room.elevation-.195));
      quad(transparent,base,alarm ? [.64,.015,.055] : [.015,.22,.21],SHADOW);
      if (room.summaryType === "building" && room.stories) {
        const peak = { x:(room.points[0].x+room.points[2].x)/2, y:(room.points[0].y+room.points[2].y)/2 };
        quad(transparent,Array(4).fill(point(peak,room.displayHeight+.025)),alarm ? coral : mint,LAMP);
      }
      continue;
    }
    const active = room._id===selected;
    const edge = alerts.get(room._id)?.length ? coral : active ? mint : neutral;
    const shade = (n,tone) => {
      const rgb = tone || (active ? [.88,1.06,1] : [1,.98,.935]);
      return rgb.map(v=>v*n/255);
    };
    const floor = room.elevation || 0, h = wallHeight(room);
    const pts = room.points, box = bounds(pts);
    const surface = active ? [.295,.425,.375] : [.406,.336,.29];
    for (const i of earcut(pts.flatMap(p=>[p.x,p.y]))) {
      const p = pts[i];
      solids.push(...point(p,floor),...surface,(p.x-box.x)/box.width,(p.y-box.y)/box.height,FLOOR);
    }
    pts.forEach((p,i)=>{
      const q = pts[(i+1)%pts.length];
      const at = (t,z) => [p.x+(q.x-p.x)*t,p.y+(q.y-p.y)*t,floor+z];
      const wall = (a,b,z1,z2) => [at(a,z1),at(b,z1),at(b,z2),at(a,z2)];
      quad(solids,wall(0,1,-.24,0),[.16,.21,.25],SIDE);
      quad(solids,wall(0,1,-.24,-.211),edge,TRIM);
      quad(transparent,wall(0,1,-h*.24,1.24*h),edge,active?LIT:GLASS,
        [[0,-.24],[1,-.24],[1,1.24],[0,1.24]]);
      const type = room.walls?.find(w=>w.fromIndex===i)?.type;
      if(type==="window" || type==="door") {
        const length = Math.hypot(p.x-q.x,p.y-q.y);
        const steps = type==="door" ? 3 : Math.max(2,Math.ceil(length/1.35));
        for(let j=1;j<steps;j++) {
          const t=j/steps, w=.028/Math.max(.1,length);
          quad(solids,wall(t-w,t+w,0,h),[.075,.14,.17],SIDE);
          quad(transparent,wall(t,t+w,0,h),neutral,TRIM);
        }
        if(type==="door") quad(solids,wall(1/3,2/3,.01,.066),[1,.81,.36],TRIM);
      }
    });
    for (const item of room.amenities || []) {
      const at=localFrame(item);
      const rect=(x,y,w,d,z)=>corners(w,d).map(([u,v])=>point(at(x+u,y+v),floor+z));
      function light(p,z,color) {
        quad(transparent,Array(4).fill(point(p,floor+z)),color,LAMP);
      }
      function block(x,y,w,d,z,height,n,tone,soft=false) {
        const bevel=soft ? Math.min(w*.15,d*.15,height*.38,.055) : 0;
        const base=rect(x,y,w,d,z);
        const shoulder=rect(x,y,w,d,z+height-bevel);
        const top=bevel ? rect(x,y,w-2*bevel,d-2*bevel,z+height) : shoulder;
        quad(solids,top,shade(n,tone),soft?LINEN:TOP);
        for (let i=0;i<4;i++) {
          const j=(i+1)%4;
          quad(solids,[base[i],base[j],shoulder[j],shoulder[i]],shade(n*(i%2 ? .55 : .71),tone),SIDE);
          if (bevel) quad(solids,[shoulder[i],shoulder[j],top[j],top[i]],shade(n*(i%2 ? .8 : .92),tone),SIDE);
        }
        if(z<=.03 && w>.1) {
          quad(transparent,rect(x+.06,y+.11,w+.7,d+.74,.021),[.015,.014,.025],SHADOW);
          quad(transparent,rect(x,y+.025,w+.29,d+.31,.023),[.02,.019,.03],SHADOW);
        }
      }
      furnish(item,room,at,{
        block,
        lamp:spot=>{
          light(spot,.79,[1,.69,.26]);
          const pool=corners(1.55,1.55).map(([x,y])=>({x:spot.x+x,y:spot.y+y}));
          if(pool.every(p=>isPointInPolygon(p,pts))) {
            quad(transparent,pool.map(p=>point(p,floor+.024)),[.92,.58,.25],SHADOW);
          }
        },
        rug(){
          if(corners(2.3,2.64).every(([x,y])=>isPointInPolygon(at(x,y+.25),pts))) {
            quad(solids,rect(0,.25,2.3,2.64,.01),[.6,.58,.49],TOP);
            quad(solids,rect(0,.25,2.19,2.53,.014),[.15,.285,.305],TOP);
          }
        },
        display(){
          const screen=[[-.54,.51],[.54,.51],[.54,1.15],[-.54,1.15]].map(([x,z])=>point(at(x,.05),floor+z));
          quad(solids,screen,[.085,.17,.26],DISPLAY);
        }
      });
      if(item.status && item.status!=="working") light(item,1,coral);
    }
  }
  const vertices=new Float32Array(solids.length+transparent.length);
  vertices.set(solids); vertices.set(transparent,solids.length);
  return { vertices, solidCount:solids.length/9, glassCount:transparent.length/9 };
}

export function createGlassGPU(gl) {
  const program=gl.createProgram();
  for (const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
    console.warn("Glass renderer unavailable",gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);
  const buffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  for(const [i,size,start] of [[0,3,0],[1,3,3],[2,2,6],[3,1,8]]) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,size,gl.FLOAT,false,36,start*4);
  }
  const uniform=name=>gl.getUniformLocation(program,name);
  const orbit=uniform("orbit"), frame=uniform("frame"), origin=uniform("origin");
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  let mesh, range;
  return {
    update(layout,selected,alerts) {
      mesh=buildMesh(layout,selected,alerts);
      range=1/(layout.box.width+layout.box.height+layout.top+4);
      gl.bufferData(gl.ARRAY_BUFFER,mesh.vertices,gl.STATIC_DRAW);
    },
    draw(view) {
      gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform4f(orbit,view.c,view.s,view.tilt,view.lift);
      gl.uniform4f(frame,view.cx,view.cy,view.width,view.height);
      gl.uniform4f(origin,view.ox,view.oy,view.scale,range);
      gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLES,0,mesh.solidCount);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      gl.drawArrays(gl.TRIANGLES,mesh.solidCount,mesh.glassCount);
    },
    dispose() {gl.deleteBuffer(buffer); gl.deleteProgram(program);}
  };
}
