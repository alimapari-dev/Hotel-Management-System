import { isPointInPolygon } from "../utils/roomGeometry.js";

export const corners = (w, d) => [[-w/2,-d/2], [w/2,-d/2], [w/2,d/2], [-w/2,d/2]];
export function localFrame(item) {
  const angle = (item.rotation || 0)*Math.PI/180;
  const c = Math.cos(angle), s = Math.sin(angle);
  return (x,y) => ({x:item.x+x*c-y*s,y:item.y+x*s+y*c});
}

const oak = [1,.72,.49], walnut = [1,.68,.47], brass = [1,.805,.48];
const linen = [1,.985,.94], velvet = [.29,.76,.71], slate = [.49,.64,.72];

// Shared metre-based dimensions for the accelerated and fallback renderers.
export function furnish(item, room, at, { block, rug, lamp, display }, plan=false, scale=Infinity) {
  switch (item.type) {
    case "bed":
      rug();
      if (!plan && scale > 16) for (const x of [-1.15,1.15]) {
        const spot = at(x,-.8);
        if (corners(.53,.5).some(([u,v]) => !isPointInPolygon(at(x+u,-.8+v),room.points)) ||
            room.amenities.some(a => a !== item && Math.hypot(a.x-spot.x,a.y-spot.y)<.68)) continue;
        block(x,-.8,.53,.5,0,.43,115,walnut);
        block(x,-.8,.55,.52,.43,.05,169,oak);
        block(x,-.8,.19,.19,.48,.03,168,brass);
        block(x,-.8,.045,.045,.51,.22,189,brass);
        block(x,-.8,.23,.23,.69,.16,241,[1,.86,.57]);
        lamp(spot);
      }
      block(0,0,1.64,2.06,.02,.29,107,walnut);
      block(0,-1,1.72,.12,0,1.05,91,slate);
      if (!plan) for (let x=-.64; x<.8; x+=.43) block(x,-.924,.408,.04,.44,.58,158,slate,true);
      block(0,0,1.57,2,.31,.24,188,linen,true);
      block(0,.26,1.62,1.51,.55,.12,218,linen,true);
      block(0,-.37,1.64,.18,.67,.04,242,linen,true);
      block(0,.69,1.63,.36,.67,.025,154,velvet,true);
      if (!plan) for (const y of [.56,.82]) block(0,y,1.59,.018,.696,.003,224,brass);
      for (const x of [-.37,.37]) block(x,-.72,.66,.37,.56,.17,242,linen,true);
      if (!plan) for(const x of [-.3,.3]) block(x,-.49,.42,.19,.71,.136,169,velvet,true);
      break;
    case "wardrobe":
      block(0,0,1.08,.58,0,1.52,156,oak);
      block(0,.3,.025,.02,0,1.51,24);
      if (!plan) for(const x of [-.07,.07]) block(x,.327,.025,.032,.58,.4,207,brass);
      break;
    case "TV":
      block(0,0,1.36,.36,0,.38,128,walnut);
      if (!plan) block(0,0,1.39,.38,.38,.024,184,oak);
      block(0,0,.42,.21,.38,.09,38);
      block(0,0,1.16,.09,.47,.72,18);
      if (!plan) display();
      break;
    case "AC":
      block(0,0,.96,.26,1.17,.31,188);
      block(0,.14,.82,.02,1.2,.05,45);
      break;
    case "washroom unit":
      block(0,0,.86,.75,0,.67,152,oak);
      if (!plan) {
        for (const y of [-.38,.38]) {
          block(0,y,.8,.016,.3,.014,65,walnut);
          block(0,y,.25,.05,.51,.03,196,brass);
        }
      }
      block(0,0,.9,.78,.67,.04,225,linen);
      block(0,0,.63,.49,.71,.025,145,slate);
      if (!plan) block(0,0,.51,.37,.735,.01,197);
      block(0,-.27,.08,.21,.7,.22,205);
      break;
    case "minibar":
      block(0,0,.6,.54,0,.78,122,slate);
      block(0,.27,.5,.02,.62,.04,182,brass);
      break;
    case "WiFi router":
      block(0,0,.34,.24,0,.16,184,linen);
      if (!plan) {
        for (const x of [-.13,.13]) block(x,-.09,.024,.024,.16,.25,69,slate);
        for (const x of [-.07,0,.07]) block(x,.075,.035,.03,.16,.01,230,velvet);
      }
      break;
    default:
      block(0,0,.34,.24,0,.19,175);
  }
}
