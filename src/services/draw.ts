/** Returns a complete one-to-one assignment, or null when constraints are impossible. */
export function makeDraw(ids:string[], restrictions:[string,string][], random:()=>number=Math.random):Record<string,string>|null {
 if(ids.length<2 || new Set(ids).size!==ids.length) return null;
 const forbidden=(a:string,b:string)=>a===b||restrictions.some(([x,y])=>(x===a&&y===b)||(x===b&&y===a));
 const shuffle=<T,>(items:T[])=>[...items].sort(()=>random()-.5);
 const candidates=Object.fromEntries(ids.map(id=>[id,shuffle(ids.filter(other=>!forbidden(id,other)))]));
 const order=[...ids].sort((a,b)=>candidates[a].length-candidates[b].length);
 const result:Record<string,string>={}; const used=new Set<string>();
 function match(i:number):boolean { if(i===order.length)return true; const giver=order[i]; for(const recipient of candidates[giver]) { if(used.has(recipient))continue; result[giver]=recipient; used.add(recipient); if(match(i+1))return true; used.delete(recipient); delete result[giver]; } return false; }
 return match(0)?result:null;
}
export function recoverDraw(ids:string[], restrictions:[string,string][], existing:Record<string,string>, removed:string) {
 const remaining=ids.filter(id=>id!==removed); const next=makeDraw(remaining,restrictions);
 if(!next)return null;
 return {assignments:next, affected:remaining.filter(id=>existing[id]!==next[id]).length, participants:remaining.length};
}
