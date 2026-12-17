import { randomUUID } from 'node:crypto';
import { match,repair } from './matching.mjs';
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const assert=(ok,status,message)=>{if(!ok)fail(status,message);};
const str=(v,max,min=1)=>{assert(typeof v==='string'&&v.trim().length>=min&&v.length<=max,400,'Invalid text field');return v.trim();};
const date=v=>{assert(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,400,'Invalid date');return v;};
const amount=v=>{assert(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1e6,400,'Invalid amount');return v;};
const today=()=>new Date().toISOString().slice(0,10);
const own=(e,id)=>e.participants.find(p=>p.id===id&&p.joined);
const admin=(e,id)=>e.organiserId===id;
const member=(claims,body)=>({id:claims.sub,name:str(body.name||claims.name||'Santa',80),city:str(body.city||'',80,0),joined:true,wishes:[],delivery:'',giftStatus:'Not started',assignmentVersion:0});
const publicParticipant=p=>({id:p.id,name:p.name,city:p.city,joined:p.joined,wishlistReady:p.wishes.length>0,giftStatus:p.giftStatus});
function view(e,id){
  const m=own(e,id);
  return {id:e.id,name:e.name,description:e.description,budget:e.budget,currency:e.currency,date:e.date,deadline:e.deadline,code:e.id,role:admin(e,id)?'organiser':'participant',status:e.status,version:e.version,drawn:!!e.assignments,participants:e.participants.filter(p=>p.joined).map(publicParticipant),...(admin(e,id)?{restrictions:e.restrictions}:{}),myParticipant:m?{...publicParticipant(m),assignmentVersion:m.assignmentVersion}:null};
}
function wishlist(w){
  assert(Array.isArray(w)&&w.length<=15,400,'Maximum 15 wishlist items');
  return w.map(item=>{
    assert(item&&typeof item==='object',400,'Invalid wishlist item');
    const url=str(item.url||'',500,0);
    if(url){let parsed;try{parsed=new URL(url);}catch{fail(400,'Invalid product URL');}assert(['https:','http:'].includes(parsed.protocol),400,'Invalid product URL');}
    const image=str(item.image||'',500,0);
    if(image){let parsed;try{parsed=new URL(image);}catch{fail(400,'Invalid image URL');}assert(['https:','http:'].includes(parsed.protocol),400,'Invalid image URL');}
    const priority=item.priority;assert(['Most wanted','Nice to have','Surprise me'].includes(priority),400,'Invalid priority');
    return {id:randomUUID(),name:str(item.name,100),price:amount(item.price),url,priority,...(image?{image}:{})};
  });
}
const json=(statusCode,data)=>({statusCode,headers:{'content-type':'application/json','cache-control':'no-store'},body:JSON.stringify(data)});
export function makeHandler(store){
 return async event=>{
  try {
   const claims=event.requestContext?.authorizer?.jwt?.claims;
   assert(claims?.sub&&claims.token_use==='access',401,'Sign in required');
   const id=claims.sub, method=event.requestContext.http.method,path=event.rawPath;
   let b={};if(event.body){assert(!event.isBase64Encoded&&event.body.length<=35000,400,'Invalid request body');try{b=JSON.parse(event.body);}catch{fail(400,'Invalid JSON');}assert(b&&typeof b==='object'&&!Array.isArray(b),400,'Expected JSON object');}
   if(path==='/events'&&method==='GET')return json(200,{events:(await store.list(id)).map(e=>view(e,id))});
   if(path==='/events'&&method==='POST'){
     const d=date(b.date),deadline=date(b.deadline);
     assert(deadline>=today()&&deadline<=d,400,'Deadline must be today or later and before exchange date');
     const budget=amount(b.budget);assert(budget>0,400,'Budget must be positive');
     const currency=str(b.currency||'INR',3,3).toUpperCase();assert(/^[A-Z]{3}$/.test(currency),400,'Invalid currency');
     const e={id:randomUUID(),organiserId:id,name:str(b.name,100),description:str(b.description||'',500,0),budget,currency,date:d,deadline,participants:b.participate===false?[]:[member(claims,{name:b.participantName,city:b.city})],restrictions:[],assignments:null,status:'OPEN',version:1};
     await store.create(e);return json(201,view(e,id));
   }
   const route=path.match(/^\/events\/([0-9a-f-]{36})(?:\/([a-z-]+))?$/);
   assert(route,404,'Not found');
   const [,eventId,action='']=route,e=await store.get(eventId);assert(e,404,'Exchange not found');
   const isAdmin=admin(e,id),me=own(e,id);
   const save=async()=>{const expected=e.version;e.version++;assert(Buffer.byteLength(JSON.stringify(e),'utf8')<350000,413,'Exchange storage limit reached; shorten wishlists.');await store.save(e,expected);};
   if(action==='join'&&method==='POST'){
     if(me)return json(200,view(e,id));
     assert(e.status==='OPEN'&&e.deadline>=today(),409,'Exchange is closed');
     assert(e.participants.length<30,409,'Maximum 30 participants');
     e.participants.push(member(claims,b));await save();return json(200,view(e,id));
   }
   assert(me||isAdmin,404,'Exchange not found');
   if(method==='GET'&&!action)return json(200,view(e,id));
   if(action==='wishlist'){
     assert(me,403,'Participant only');
     if(method==='GET')return json(200,{items:me.wishes,delivery:me.delivery,city:me.city});
     if(method==='PUT'){
       assert(!['COMPLETED','CANCELLED'].includes(e.status),409,'Exchange closed');
       me.wishes=wishlist(b.items);me.delivery=str(b.delivery||'',350,0);me.city=str(b.city||me.city,80,0);await save();return json(200,{items:me.wishes,delivery:me.delivery,city:me.city});
     }
   }
   if(action==='restrictions'&&method==='PUT'){
     assert(isAdmin,403,'Organiser only');assert(e.status==='OPEN',409,'Draw already completed');
     assert(Array.isArray(b.pairs)&&b.pairs.length<=435,400,'Invalid restrictions');
     const ids=new Set(e.participants.map(p=>p.id)),seen=new Set();
     for(const pair of b.pairs){
       assert(Array.isArray(pair)&&pair.length===2&&pair[0]!==pair[1]&&pair.every(x=>ids.has(x)),400,'Invalid pair');
       const key=JSON.stringify([...pair].sort());assert(!seen.has(key),400,'Duplicate pair');seen.add(key);
     }
     e.restrictions=b.pairs;await save();return json(200,view(e,id));
   }
   if(action==='draw'&&method==='POST'){
     assert(isAdmin,403,'Organiser only');assert(e.status==='OPEN',409,'Draw already completed');
     const next=match(e.participants.filter(p=>p.joined).map(p=>p.id),e.restrictions);
     assert(next,422,'No valid draw. Review restrictions or add participants.');
     e.assignments=next;e.status='DRAWN';for(const p of e.participants)p.assignmentVersion=1;
     await save();return json(200,{drawn:true,participantCount:e.participants.length,version:e.version});
   }
   if(action==='my-assignment'&&method==='GET'){
     assert(me,403,'Participant only');if(!e.assignments)return json(200,{state:'pending'});
     const recipient=own(e,e.assignments[id]);assert(recipient,409,'Assignment unavailable');
     return json(200,{state:'ready',assignmentVersion:me.assignmentVersion,recipient:{id:recipient.id,name:recipient.name,city:recipient.city,wishes:recipient.wishes,delivery:recipient.delivery},budget:e.budget,currency:e.currency,giftStatus:me.giftStatus});
   }
   if(action==='gift-status'&&method==='PATCH'){
     assert(me&&e.status==='DRAWN',409,'No active assignment');
     const statuses=['Not started','Shopping','Purchased','Sent'];
     assert(statuses.includes(b.status)&&statuses.indexOf(b.status)>=statuses.indexOf(me.giftStatus),400,'Gift status cannot go backwards');
     assert(b.assignmentVersion===me.assignmentVersion,409,'Assignment changed; refresh first');
     me.giftStatus=b.status;await save();return json(200,{giftStatus:me.giftStatus});
   }
   if(['dropout','recovery-preview'].includes(action)&&method==='POST'){
     const target=b.participantId||id;assert(isAdmin||target===id,403,'Not allowed');
     assert(own(e,target),404,'Participant not found');
     if(e.status==='OPEN'&&action==='dropout'){e.participants=e.participants.filter(p=>p.id!==target);e.restrictions=e.restrictions.filter(p=>!p.includes(target));await save();return json(200,{removed:true});}
     assert(e.status==='DRAWN',409,'Draw not active');
     assert(!['Purchased','Sent'].includes(own(e,target).giftStatus),409,'Departing participant has committed a gift; coordinate manually');
     const next=repair(e,target);assert(next,422,'No valid recovery without changing a committed gift or restriction.');
     const aggregate={affected:next.affected,participants:next.participants,version:e.version};
     if(action==='recovery-preview')return json(200,aggregate);
     assert(b.version===e.version,409,'Exchange changed; preview again');
     e.participants=e.participants.filter(p=>p.id!==target);
     for(const p of e.participants)if(e.assignments[p.id]!==next.assignments[p.id]){p.assignmentVersion++;p.giftStatus='Not started';}
     e.assignments=next.assignments;e.restrictions=e.restrictions.filter(p=>!p.includes(target));await save();return json(200,{...aggregate,version:e.version});
   }
   fail(404,'Not found');
  }catch(err){if(err.status)return json(err.status,{message:err.message});if(err.name==='ConditionalCheckFailedException')return json(409,{message:'Exchange changed; refresh and try again'});console.error('Backend error',err.name);return json(500,{message:'Unexpected server error'});}
 };
}
