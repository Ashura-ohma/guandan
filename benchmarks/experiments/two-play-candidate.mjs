/* Evaluation only; this deliberately unshipped policy is not loaded by the APK. */
import {getLegalMoves,classify,chooseMove as original} from '../../engine.js';
export function chooseMove(state,seat=state.turn){
 const hand=state.hands[seat], target=state.trick?.combo, mate=(seat+2)%4;
 if(state.difficulty!=='hard'||hand.length<2||hand.length>10||state.trick?.seat===mate) return original(state,seat);
 const moves=getLegalMoves(state,seat);if(moves.some(m=>m.ids.length===hand.length))return original(state,seat);
 const danger=Math.min(27,...state.hands.filter((h,i)=>i%2!==seat%2 && h.length).map(h=>h.length));
 const residuals=new Map();let best=null,bestValue=-Infinity;
 for(const move of moves){
   const used=new Set(move.ids),rest=hand.filter(c=>!used.has(c.id)),key=rest.map(c=>c.id).join('/');
   if(!residuals.has(key))residuals.set(key,classify(rest,state.level));const tail=residuals.get(key);if(!tail)continue;
   const c=move.combo;let value=(tail.bomb?55+tail.bombTier:0)+(c.bomb?32+c.bombTier:c.key*.9+c.size*1.6);
   if(!target&&c.type==='single'&&state.hands[mate].length===1)value+=8;
   if(!target&&c.size===danger&&danger<=2&&c.key<15)value-=20;
   if(target&&c.bomb&&!tail.bomb&&danger>3&&c.size<hand.length-1)value-=6;
   if(value>bestValue){bestValue=value;best=move;}
 }
 return best??original(state,seat);
}
