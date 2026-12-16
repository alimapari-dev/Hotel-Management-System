import { Suspense, useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, useTexture } from "@react-three/drei";
import { MathUtils, SRGBColorSpace } from "three";
import { Equipment, Floor } from "./roomAssets.jsx";
import { templateFor } from "./roomTemplates.js";

const oak = "#997e69", bronze = "#b58b54", plaster = "#e9dfce";
const ease = t => MathUtils.smootherstep(t,0,1);

function Block({ size, at, color=plaster, texture, lit=false, metal=false }) {
  return <mesh position={at} castShadow={!lit} receiveShadow>
    <boxGeometry args={size}/>
    {lit ? <meshBasicMaterial color={color} toneMapped={false}/> :
      <meshStandardMaterial color={color} map={texture} roughness={metal ? .34 : .78} metalness={metal ? .65 : 0}/>}
  </mesh>;
}

function Threshold({ path, height, wood, hinge }) {
  const width = Math.min(1.18,path.side.length-.08);
  const h = Math.min(2.28,height-.05);
  return <>
    <Block size={[width,height-h,.13]} at={[0,(height+h)/2,0]}/>
    <Block size={[width+.16,.07,.21]} at={[0,h,0]} color={bronze} metal/>
    <Block size={[width,.014,.16]} at={[0,.008,0]} color={bronze} metal/>
    {[-1,1].map(s=><group key={s}>
      <Block at={[s*(width/2+.035),h/2,0]} size={[.07,h,.21]} color="#473124" texture={wood}/>
      <Block at={[s*(width/2+.25),1.49,-.115]} size={[.05,.77,.035]} lit color="#ffe1a1"/>
    </group>)}
    <group scale-x={path.turn<0 ? -1 : 1}>
    <group ref={hinge} position={[-width/2,0,0]}>
      <Block size={[width,h-.045,.055]} at={[width/2,h/2,0]} texture={wood} color={oak}/>
      <Block size={[.018,h-.06,.062]} at={[width*.8,h/2,0]} color={bronze} metal/>
      <Block size={[.11,.31,.08]} at={[width-.13,1.05,0]} color="#372f27" metal/>
      <Block size={[.18,.028,.15]} at={[width-.19,1.02,0]} color={bronze} metal/>
    </group>
    </group>
    <Block size={[9,.06,3.6]} at={[0,-.031,-1.79]} color="#444137"/>
    <Block size={[9,.06,3.6]} at={[0,height,-1.79]}/>
    <Block size={[9,height,.08]} at={[0,height/2,-3.55]} color={oak} texture={wood}/>
    <pointLight position={[0,2.05,-1.3]} intensity={4.5} color="#ffce92" distance={4}/>
  </>;
}

function InteriorWall({ side, path, height:h, wood, hinge }) {
  const w=side.length;
  const entry=path.doorway && side===path.side;
  const windowWall=side.type==="window" || side.type==="balcony side";
  const half=Math.min(1.18,w-.08)/2;
  const sections=entry ? [[-w/2,path.shift-half],[path.shift+half,w/2]] : [[-w/2,w/2]];
  return <group position={[side.x,0,side.y]} rotation-y={side.yaw}>
    {entry && <group position-x={path.shift}><Threshold {...{path,wood,hinge}} height={h}/></group>}
    {windowWall ? <>
      {Array.from({length:5},(_,i)=><Block key={i} at={[(i/4-.5)*w,h/2,0]} size={[.045,h,.09]} color="#332e27" metal/>)}
      <Block size={[w,.05,.1]} at={[0,.92,0]} color="#332e27" metal/>
      {[-1,1].map(s=><group key={s}>
        {Array.from({length:7},(_,i)=><mesh key={i} position={[s*(w/2-(i+.5)*w*.026),h/2,.1]}>
          <cylinderGeometry args={[w*.018,w*.022,h,12]}/>
          <meshStandardMaterial color="#d6c8b4" roughness={1}/>
        </mesh>)}
      </group>)}
    </> : sections.map(([a,b])=><group key={a} position-x={(a+b)/2}>
      <Block size={[b-a,h,.1]} at={[0,h/2,0]}/>
      <Block size={[b-a,h*.32,.13]} at={[0,h*.16,0]} texture={wood} color={oak}/>
      <Block size={[b-a,.016,.15]} at={[0,h*.32,0]} color={bronze} metal/>
      <Block size={[b-a,.075,.16]} at={[0,.038,0]} color="#453225"/>
      <Block size={[b-a,.16,.23]} at={[0,h-.08,0]} texture={wood} color={oak}/>
      <Block size={[b-a,.018,.21]} at={[0,h-.165,0]} color="#ffe8ba" lit/>
    </group>)}
  </group>;
}

function CameraRide({ path, hinge, look, ready, reduced }) {
  const elapsed=useRef(0);
  const {camera,size,invalidate}=useThree();
  useLayoutEffect(()=>{
    camera.fov=MathUtils.clamp(MathUtils.radToDeg(2*Math.atan(1.46/camera.aspect)),46,78);
    camera.updateProjectionMatrix();
    invalidate();
  },[camera,size,invalidate]);
  useFrame((_,dt)=>{
    const first=elapsed.current===0;
    elapsed.current+=Math.min(dt,.05);
    const t=reduced ? 1 : Math.min(1,elapsed.current/2.65);
    const advance=ease(t/.94);
    const d=MathUtils.lerp(path.doorway ? -1.75 : .06,path.distance,advance);
    const yaw=path.side.yaw+path.turn*.72*ease((t-.49)/.51)+look.current.yaw;
    camera.position.set(path.x+path.side.nx*d,1.5-.13*advance,path.y+path.side.ny*d);
    camera.rotation.set(-.09-.14*ease(t)+look.current.pitch,yaw+Math.PI,0,"YXZ");
    if(hinge.current) hinge.current.rotation.y=-1.58*ease((t-.04)/.45);
    if(first) ready();
    if(t<1) invalidate();
  });
  return null;
}

function Interior({ room,path,hinge }) {
  const wood=useTexture("/assets/hotel/oak-diff.jpg");
  wood.colorSpace=SRGBColorSpace;
  const h=Math.max(2.35,room.wallHeight || 3);
  const style=templateFor(room);
  const furniture=room.amenities || [];
  const small=style.twin || furniture.filter(a=>a.type==="bed").length>1;
  const center=room.points.reduce((c,p)=>[c[0]+p.x/room.points.length,c[1]+p.y/room.points.length],[0,0]);
  const span=Math.max(...room.points.map(p=>Math.hypot(p.x-center[0],p.y-center[1])))*2+2;
  return <>
    <Environment files="/assets/hotel/sunrise.hdr" background backgroundBlurriness={.025} environmentIntensity={.38} backgroundIntensity={1.2}/>
    <hemisphereLight color="#e1edff" groundColor="#ab8266" intensity={.75}/>
    <pointLight position={[center[0],h-.32,center[1]]} color="#ffe3c4" intensity={6} distance={8}
      castShadow shadow-mapSize={[1024,1024]} shadow-normalBias={.015}/>
    <Floor points={room.points}/>
    <Block at={[center[0],h+.04,center[1]]} size={[span,.08,span]}/>
    {path.sides.map((side,i)=><InteriorWall key={i} {...{side,path,wood,hinge}} height={h}/>)}
    {furniture.map((a,i)=><group key={i} position={[a.x,0,a.y]} rotation-y={-(a.rotation || 0)*Math.PI/180}>
      <Equipment type={a.type} style={style} small={small}/>
      {a.type==="bed" && <>
        <Block at={[0,.81,-1.04]} size={[small?1.18:2.18,1.62,.12]} color="#665442" texture={wood}/>
        <Block at={[0,1.63,-1.04]} size={[small?1.18:2.18,.02,.1]} color="#ffdc8a" lit/>
        {[-1,1].map(s=><group key={s} position={[s*(small ? .48 : .94),0,-.86]}>
          <Block at={[0,(h+1.36)/2,0]} size={[.012,h-1.36,.012]} metal color={bronze}/>
          <mesh position-y={1.38}><sphereGeometry args={[.105,20,16]}/><meshBasicMaterial color="#ffe3ac" toneMapped={false}/></mesh>
          <pointLight position={[0,1.38,.08]} color="#ffb569" intensity={.88} distance={2.1}/>
        </group>)}
      </>}
    </group>)}
  </>;
}

function RenderEvents({failed,redraw}) {
  const {gl,invalidate}=useThree();
  useLayoutEffect(()=>{
    redraw.current=invalidate;
    const surface=gl.domElement;
    const lost=()=>{if(surface.isConnected) failed();};
    surface.addEventListener("webglcontextlost",lost);
    return ()=>surface.removeEventListener("webglcontextlost",lost);
  },[gl,invalidate,failed,redraw]);
  return null;
}

export default function RoomVisit({room,path,ready,failed}) {
  const hinge=useRef(null),look=useRef({yaw:0,pitch:0}),drag=useRef(null),redraw=useRef(null);
  const reduced=useMemo(()=>matchMedia("(prefers-reduced-motion: reduce)").matches,[]);
  useLayoutEffect(()=>{
    look.current={yaw:0,pitch:0};
    drag.current=null;
  },[room._id]);
  function rotate(dx,dy) {
    look.current.yaw+=dx;
    look.current.pitch=MathUtils.clamp(look.current.pitch+dy,-.78,1);
    redraw.current?.();
  }
  return <div className="room-visit" tabIndex={0} role="region" aria-label={room.name+" interior. Drag or use arrow keys to look around."}
    onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current=[e.clientX,e.clientY];}}
    onLostPointerCapture={()=>{drag.current=null;}}
    onPointerMove={e=>{
      if(!drag.current)return;
      rotate((e.clientX-drag.current[0])*.005,(e.clientY-drag.current[1])*.005);
      drag.current=[e.clientX,e.clientY];
    }}
    onKeyDown={e=>{
      if (!e.key.startsWith("Arrow")) return;
      e.preventDefault();
      rotate((Number(e.key==="ArrowLeft")-Number(e.key==="ArrowRight"))*.14,
        (Number(e.key==="ArrowUp")-Number(e.key==="ArrowDown"))*.12);
    }}>
    <Canvas frameloop="demand" dpr={[1,1.5]} shadows camera={{near:.025,far:500}}>
      <RenderEvents {...{failed,redraw}}/>
      <Suspense key={room._id} fallback={null}>
        <Interior {...{room,path,hinge}}/>
        <CameraRide {...{path,hinge,look,ready,reduced}}/>
      </Suspense>
    </Canvas>
  </div>;
}
