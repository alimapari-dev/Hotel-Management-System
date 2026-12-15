import React from "react";
import {createRoot} from "react-dom/client";
import {MemoryRouter} from "react-router-dom";
import {AuthProvider} from "./src/utils/auth.jsx";
import {ToastProvider} from "./src/components/ToastProvider.jsx";
import PortalLayout from "./src/components/PortalLayout.jsx";
import AdminMap from "./src/components/AdminMap.jsx";
import "@fontsource-variable/manrope";
import "./src/styles.css";
import "./src/admin.css";
const mode=location.search.slice(1);
if(mode.includes("small")) document.getElementById("root").style.width="382px";
if(mode.includes("cpu")) {
 const get=HTMLCanvasElement.prototype.getContext;
 HTMLCanvasElement.prototype.getContext=function(type,...args){return type==='webgl2'?null:get.call(this,type,...args)};
}
function template(floor,n,second) {
 const x0=n%2?1:8, y0=n<=2?1:8, bottom=n>2;
 const w=second?6:5.5,d=5;
 const points=[[0,0],[w,0],[w,d],[0,d]].map(([x,y])=>({x:x+x0,y:y+y0}));
 const types=bottom?['door','plain','window','plain']:['window','plain','door','plain'];
 const walls=types.map((type,i)=>({type,fromIndex:i,toIndex:(i+1)%4,length:i%2?d:w}));
 const amenities=[['bed',1.7,2.15,0],['TV',1.75,4.7,180],['AC',3.3,.28,0],['wardrobe',w-.5,2.15,90],['WiFi router',.35,3.55,90],['washroom unit',w-.85,4.1,0],['minibar',w-.48,.6,90]].map(([type,x,y,rotation])=>({type,x:x+x0,y:y0+(bottom?d-y:y),rotation:bottom?(rotation+180)%360:rotation,status:"working"}));

 return {floor,kind:'room',wallHeight:3,name:'Room '+(second?'B-':'')+(floor*100+n),points,walls,amenities,status:'ready'};
}

const buildings=[{_id:'main',name:'Main building'},{_id:'b',name:'Building B'}];
const rooms=buildings.flatMap(({_id:buildingId},index)=>Array.from({length:20},(_,i)=>({...template(1+Math.floor(i/4),1+i%4,!!index),_id:buildingId+i,buildingId})));
const alerts = new Map([["main15",[{_id:"t",issue:"Towels needed",status:"open",redacted:true}]],["main4",[{_id:"tt",issue:"Remote missing",status:"open",redacted:true}]]]);
localStorage.setItem("hotel3d.auth",JSON.stringify({user:{name:"Sample",role:"admin"}}));
function App(){
  const [activeId,select]=React.useState(null);
  return <PortalLayout panel="admin"><AdminMap {...{buildings,rooms,alerts,activeId,select,connected:true,elapsed:()=>"1 min",dashboard:true}}/></PortalLayout>
}
const params=mode.includes('room')?'?building=main&floor=4':mode.includes('floor')?'?building=main':'';
createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={["/admin/dashboard"+params]}><AuthProvider><ToastProvider><App/></ToastProvider></AuthProvider></MemoryRouter>);
if(mode.includes("detail"))setTimeout(()=>document.querySelector(".room-focus")?.click(),450);
