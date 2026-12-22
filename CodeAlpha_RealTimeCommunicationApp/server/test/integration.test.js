import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {io as client} from 'socket.io-client';
process.env.NODE_ENV='test';
const {server,io}=await import('../src/index.js');
const {db}=await import('../src/common.js');
const {encrypt,decrypt}=await import('../src/encryption.js');
let base;const ids=[],rooms=[],sockets=[];
before(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port});
after(async()=>{for(const s of sockets)s.disconnect();await new Promise(r=>io.close(r));await db.room.deleteMany({where:{id:{in:rooms}}});await db.user.deleteMany({where:{id:{in:ids}}});await db.$disconnect()});
async function req(path,{method='GET',body,cookie}={}){const r=await fetch(base+'/api'+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)});return{status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}}
async function register(name){const r=await req('/auth/register',{method:'POST',body:{name,email:randomUUID()+'@example.test',password:'Testing-only-password'}});assert.equal(r.status,201);ids.push(r.data.id);return{...r.data,cookie:r.cookie}}
function connect(cookie){const s=client(base,{extraHeaders:{Cookie:cookie},forceNew:true});sockets.push(s);return new Promise((r,j)=>{s.once('connect',()=>r(s));s.once('connect_error',j)})}
function ack(s,event,payload){return new Promise((r,j)=>s.timeout(3000).emit(event,payload,(e,v)=>e?j(e):r(v)))}
function event(s,name){return new Promise((r,j)=>{const t=setTimeout(()=>j(Error('Missing '+name)),3000);s.once(name,v=>{clearTimeout(t);r(v)})})}
test('AES-GCM authenticated encryption uses random IVs',()=>{const a=encrypt('test message'),b=encrypt('test message');assert.notEqual(a,b);assert.equal(decrypt(a),'test message');const [iv,tag,body]=a.split('.');const corrupted=Buffer.from(tag,'base64url');corrupted[0]^=0xff;assert.throws(()=>decrypt([iv,corrupted.toString('base64url'),body].join('.')))});
test('private rooms, membership, signaling, chat, encryption at rest and whiteboard',async()=>{
 const a=await register('Host Person'),b=await register('Team Person'),c=await register('Other Person');
 assert.equal((await req('/rooms')).status,401);
 const r=await req('/rooms',{method:'POST',cookie:a.cookie,body:{title:'Team meeting'}});assert.equal(r.status,201);const room=r.data;rooms.push(room.id);
 assert.equal((await req('/rooms/'+room.id+'/messages',{cookie:c.cookie})).status,404);
 assert.equal((await req('/rooms/join',{method:'POST',cookie:b.cookie,body:{code:room.inviteCode}})).status,200);
 const sa=await connect(a.cookie),sb=await connect(b.cookie),sc=await connect(c.cookie);
 assert.ok(!(await ack(sa,'meeting:join',room.id)).error);
 let arrived=event(sa,'peer:joined');const joined=await ack(sb,'meeting:join',room.id);assert.equal(joined.peers.length,1);assert.equal((await arrived).id,sb.id);assert.ok((await ack(sc,'meeting:join',room.id)).error);
 const signal=event(sb,'signal');sa.emit('signal',{to:sb.id,description:{type:'offer',sdp:'test-session-description'}});assert.equal((await signal).from,sa.id);
 const message=event(sb,'chat:message');assert.equal((await ack(sa,'chat:send','Hello team')).ok,true);assert.equal((await message).body,'Hello team');
 const encrypted=await db.message.findFirst({where:{roomId:room.id}});assert.notEqual(encrypted.body,'Hello team');assert.equal(decrypt(encrypted.body),'Hello team');
 assert.equal((await req('/rooms/'+room.id+'/messages',{cookie:b.cookie})).data[0].body,'Hello team');
 const stroke={x1:.1,y1:.2,x2:.5,y2:.6,color:'#22283a',width:4};
 const drawn=event(sb,'board:stroke');sa.emit('board:stroke',stroke);assert.deepEqual(await drawn,stroke);
 const cleared=event(sb,'board:clear');sa.emit('board:clear');await cleared;
 const departed=event(sa,'peer:left');sb.emit('meeting:leave');assert.equal(await departed,sb.id);
});
