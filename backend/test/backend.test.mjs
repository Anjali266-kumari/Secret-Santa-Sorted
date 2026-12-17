import test from 'node:test';
import assert from 'node:assert/strict';
import {match,repair} from '../src/matching.mjs';
import {makeHandler} from '../src/api.mjs';
const ids=['a','b','c','d','e'];
const restrictions=[['a','b']];
function valid(result,people,pairs){
 assert(result);assert.deepEqual(Object.keys(result).sort(),[...people].sort());assert.deepEqual(Object.values(result).sort(),[...people].sort());
 for(const [a,b] of Object.entries(result)){assert.notEqual(a,b);assert(!pairs.some(([x,y])=>(x===a&&y===b)||(x===b&&y===a)));}
}
test('valid restricted matching',()=>{for(let i=0;i<30;i++)valid(match(ids,restrictions),ids,restrictions);});
test('impossible matching rejected',()=>{assert.equal(match(['a','b'],[['a','b']]),null);assert.equal(match(['a'],[]),null);});
test('dropout preserves all but one assignment and obeys restrictions',()=>{
 const event={participants:ids.map(id=>({id,joined:true,giftStatus:'Not started'})),restrictions,assignments:{a:'c',c:'d',d:'b',b:'e',e:'a'}};
 const r=repair(event,'c');valid(r.assignments,ids.filter(x=>x!=='c'),restrictions);assert.equal(r.affected,1);
 event.participants[0].giftStatus='Purchased';assert.equal(repair(event,'c'),null);
});
test('recovery with restriction finds alternate optimum',()=>{
 const people=['a','b','c','d','e'];
 const existing={a:'b',b:'c',c:'d',d:'e',e:'a'};
 const e={participants:people.map(id=>({id,joined:true,giftStatus:'Not started'})),restrictions:[['a','c']],assignments:existing};
 const r=repair(e,'b');valid(r.assignments,['a','c','d','e'],e.restrictions);assert.equal(r.affected,2);
});
test('minimum-change algorithm matches brute-force oracle on small cases',()=>{
 const p=['a','b','c','d'];const old={a:'b',b:'c',c:'d',d:'a'};
 function perms(xs){return xs.length?xs.flatMap((x,i)=>perms(xs.filter((_,j)=>i!==j)).map(y=>[x,...y])):[[]];}
 const allPairs=p.flatMap((a,i)=>p.slice(i+1).map(b=>[a,b]));
 for(let mask=0;mask<64;mask++){
 const r=allPairs.filter((_,i)=>mask&(1<<i));const allowable=perms(p).filter(values=>p.every((a,i)=>a!==values[i]&&!r.some(([x,y])=>[x,y].includes(a)&&[x,y].includes(values[i]))));
 const out=match(p,r,old,new Set(),false);
 if(!allowable.length){assert.equal(out,null);continue;}
 valid(out,p,r);const cost=x=>p.filter((a,i)=>old[a]!==x[i]).length;
 assert.equal(cost(p.map(a=>out[a])),Math.min(...allowable.map(cost)));
 }
});
test('API end-to-end: roles, privacy, versioned dropout, wishlist, auth',async()=>{
 const data=new Map();const clone=x=>structuredClone(x);
 const store={get:async id=>clone(data.get(id)),list:async id=>[...data.values()].filter(e=>e.organiserId===id||e.participants.some(p=>p.id===id&&p.joined)).map(clone),create:async e=>data.set(e.id,clone(e)),save:async(e,v)=>{assert.equal(data.get(e.id).version,v);data.set(e.id,clone(e));}};
 const handler=makeHandler(store);
 const req=async(id,method,rawPath,body,token_use='access')=>{const r=await handler({rawPath,requestContext:{http:{method},authorizer:{jwt:{claims:{sub:id,token_use}}}},body:body?JSON.stringify(body):undefined});return {status:r.statusCode,data:JSON.parse(r.body)};};
 assert.equal((await req('', 'GET','/events')).status,401);
 assert.equal((await req('a','GET','/events',null,'id')).status,401);
 const created=await req('owner','POST','/events',{name:'Christmas',date:'2099-12-25',deadline:'2099-12-24',budget:1000,participate:false});
 assert.equal(created.status,201);const url='/events/'+created.data.id;
 for(const id of ids)assert.equal((await req(id,'POST',url+'/join',{name:id})).status,200);
 assert.equal((await req('z','GET',url)).status,404);
 assert.equal((await req('a','PUT',url+'/restrictions',{pairs:restrictions})).status,403);
 assert.equal((await req('owner','PUT',url+'/restrictions',{pairs:restrictions})).status,200);
 await req('a','PUT',url+'/wishlist',{items:[{name:'Book',price:100,priority:'Most wanted',url:'https://example.com',image:'https://example.com/book.jpg'}],delivery:'private address'});
 assert.equal((await req('a','PUT',url+'/wishlist',{items:[{name:'Book',price:100,priority:'Most wanted',image:'javascript:alert(1)'}]})).status,400);
 assert.equal((await req('a','GET',url+'/wishlist')).data.items[0].image,'https://example.com/book.jpg');
 assert.equal((await req('owner','GET',url+'/wishlist')).status,403);
 assert.equal((await req('a','GET',url+'/my-assignment')).data.state,'pending');
 assert.equal((await req('owner','POST',url+'/draw',{})).status,200);
 assert.equal((await req('owner','POST',url+'/draw',{})).status,409);
 const map=data.get(created.data.id).assignments;valid(map,ids,restrictions);
 const publicView=JSON.stringify((await req('owner','GET',url)).data);
 assert(!publicView.includes('assignments'));assert(!publicView.includes('private address'));assert(!publicView.includes('Book'));
 const giver=Object.keys(map).find(x=>map[x]==='a');
 assert.equal((await req(giver,'GET',url+'/my-assignment')).data.recipient.delivery,'private address');
 assert.equal((await req('owner','GET',url+'/my-assignment')).status,403);
 assert.equal((await req('z','GET',url+'/my-assignment')).status,404);
 const preview=await req('owner','POST',url+'/recovery-preview',{participantId:'b'});
 assert.equal(preview.status,200);assert(!JSON.stringify(preview.data).includes('assignments'));
 const oldVersion=preview.data.version;
 assert.equal((await req('owner','POST',url+'/dropout',{participantId:'b',version:oldVersion-1})).status,409);
 assert.equal((await req('owner','POST',url+'/dropout',{participantId:'b',version:oldVersion})).status,200);
 valid(data.get(created.data.id).assignments,ids.filter(x=>x!=='b'),[]);
 assert.equal((await req('b','GET',url+'/my-assignment')).status,404);
 const aEvent=await req('a','GET',url);
 assert.ok(aEvent.data.myParticipant.assignmentVersion>=1);
});
