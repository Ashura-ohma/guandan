/* Exploration only, not loaded by the shipping Android runtime. */
import {chooseMove as old,coachAdvice} from '../../engine.js';
export function chooseMove(s,seat=s.turn){
 if(s.difficulty==='hard' && s.hands[seat]?.length>=2 && s.hands[seat].length<=10){const a=coachAdvice(s,seat);if(a?.certifiedExit)return a.move;}
 return old(s,seat);
}
