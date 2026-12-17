import { randomInt } from 'node:crypto';

/** Hungarian algorithm for minimum-cost perfect bipartite matching. */
export function match(ids, exclusions, previous = {}, locked = new Set(), randomize = true) {
  if (ids.length < 2 || new Set(ids).size !== ids.length) return null;
  const n = ids.length, receivers = [...ids];
  if (randomize) for (let i=n-1;i>0;i--) { const j=randomInt(i+1); [receivers[i],receivers[j]]=[receivers[j],receivers[i]]; }
  const forbidden = (a,b) => a===b || exclusions.some(([x,y]) => (x===a&&y===b)||(x===b&&y===a)) || (locked.has(a)&&previous[a]!==b);
  const INF=1e6;
  const cost=ids.map(a=>receivers.map(b=>forbidden(a,b)?INF:previous[a]===b?0:1));
  const u=Array(n+1).fill(0),v=Array(n+1).fill(0),p=Array(n+1).fill(0),way=Array(n+1).fill(0);
  for(let i=1;i<=n;i++){
    p[0]=i; let j0=0;
    const min=Array(n+1).fill(Infinity),used=Array(n+1).fill(false);
    do {
      used[j0]=true;const i0=p[j0];let delta=Infinity,j1=0;
      for(let j=1;j<=n;j++)if(!used[j]){
        const cur=cost[i0-1][j-1]-u[i0]-v[j];
        if(cur<min[j]){min[j]=cur;way[j]=j0;}
        if(min[j]<delta){delta=min[j];j1=j;}
      }
      for(let j=0;j<=n;j++)if(used[j]){u[p[j]]+=delta;v[j]-=delta;}else min[j]-=delta;
      j0=j1;
    }while(p[j0]!==0);
    do{const j1=way[j0];p[j0]=p[j1];j0=j1;}while(j0!==0);
  }
  const result={};
  for(let j=1;j<=n;j++){
    if(cost[p[j]-1][j-1]>=INF)return null;
    result[ids[p[j]-1]]=receivers[j-1];
  }
  return result;
}
export function repair(event, removed) {
  const remaining=event.participants.filter(p=>p.joined&&p.id!==removed);
  const previous=event.assignments;
  // A previously committed purchase/sent gift cannot silently be reassigned.
  const locked=new Set(remaining.filter(p=>['Purchased','Sent'].includes(p.giftStatus)).map(p=>p.id));
  const next=match(remaining.map(p=>p.id),event.restrictions,previous,locked,false);
  if(!next) return null;
  return { assignments:next, affected:remaining.filter(p=>previous[p.id]!==next[p.id]).length, participants:remaining.length };
}
