import 'dotenv/config';
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {encrypt,decrypt} from './encryption.js';
import {Server} from 'socket.io';
import {z} from 'zod';
import {db,makeApp,finishApp,auth,error,socketAuth} from './common.js';
const app=makeApp(),server=createServer(app),io=new Server(server,{maxHttpBufferSize:256000});
const MAX_PARTICIPANTS=6;
const publicUser={id:true,name:true};
const rooms=new Map(); // Ephemeral live whiteboard data; one node only.
const roomSchema=z.object({title:z.string().trim().min(2).max(80)});
const inviteSchema=z.object({code:z.string().trim().regex(/^[A-Za-z0-9_-]{12,64}$/)});
async function membership(roomId,userId){return db.roomMember.findUnique({where:{roomId_userId:{roomId,userId}}})}
app.use('/api/rooms',auth);
app.get('/api/rooms',async(req,res)=>res.json(await db.room.findMany({where:{members:{some:{userId:req.user.id}}},orderBy:{updatedAt:'desc'},include:{_count:{select:{members:true}}}})));
app.post('/api/rooms',async(req,res)=>{const {title}=roomSchema.parse(req.body);const room=await db.room.create({data:{title,inviteCode:randomBytes(18).toString('base64url'),ownerId:req.user.id,members:{create:{userId:req.user.id}}}});res.status(201).json(room)});
app.post('/api/rooms/join',async(req,res)=>{const {code}=inviteSchema.parse(req.body);const room=await db.room.findUnique({where:{inviteCode:code}});if(!room)throw error(404,'Invalid invite code');await db.roomMember.upsert({where:{roomId_userId:{roomId:room.id,userId:req.user.id}},create:{roomId:room.id,userId:req.user.id},update:{}});res.json(room)});
app.get('/api/rooms/:id/messages',async(req,res)=>{if(!await membership(req.params.id,req.user.id))throw error(404,'Meeting not found');const data=await db.message.findMany({where:{roomId:req.params.id},include:{user:{select:publicUser}},orderBy:{createdAt:'desc'},take:100});res.json(data.reverse().map(m=>({...m,body:decrypt(m.body)})))});
app.get('/api/ice',auth,(req,res)=>{
 // Configure a TURN service for networks where direct P2P connections fail.
 const servers=[{urls:process.env.STUN_URL||'stun:stun.l.google.com:19302'}];
 if(process.env.TURN_URL&&process.env.TURN_USERNAME&&process.env.TURN_CREDENTIAL)servers.push({urls:process.env.TURN_URL,username:process.env.TURN_USERNAME,credential:process.env.TURN_CREDENTIAL});
 res.json(servers);
});
io.use(socketAuth);
const peerRoom=s=>s.data.roomId?'meeting:'+s.data.roomId:null;
function leave(s){const key=peerRoom(s);if(!key)return;const id=s.data.roomId;s.leave(key);s.to(key).emit('peer:left',s.id);s.data.roomId=null;if(!io.sockets.adapter.rooms.get(key)?.size)rooms.delete(id)}
function ack(cb,data){if(typeof cb==='function')cb(data)}
const stroke=z.object({x1:z.number().min(0).max(1),y1:z.number().min(0).max(1),x2:z.number().min(0).max(1),y2:z.number().min(0).max(1),color:z.enum(['#22283a','#735ce0','#208779','#d45555','#e7a638','#ffffff']),width:z.number().min(1).max(20)});
io.on('connection',s=>{
 let points=0,last=Date.now();
 const limit=()=>{if(Date.now()-last>1000){last=Date.now();points=0}return ++points<=100};
 s.on('meeting:join',async(id,cb)=>{try{
  if(typeof id!=='string'||!await membership(id,s.user.id))throw Error('You do not have access to this meeting');
  const key='meeting:'+id;if(s.data.roomId===id)return ack(cb,{error:'Already joined'});
  const occupants=[...(io.sockets.adapter.rooms.get(key)||[])].map(id=>io.sockets.sockets.get(id)).filter(Boolean);if(occupants.length>=MAX_PARTICIPANTS)throw Error('Meeting is full (6 participants)');
  leave(s);s.data.roomId=id;s.data.media={audio:false,video:false,sharing:false};await s.join(key);
  if(!rooms.has(id))rooms.set(id,{strokes:[]});
  ack(cb,{peers:occupants.map(p=>({id:p.id,user:{id:p.user.id,name:p.user.name},media:p.data.media})),strokes:rooms.get(id).strokes});
  s.to(key).emit('peer:joined',{id:s.id,user:{id:s.user.id,name:s.user.name},media:s.data.media});
 }catch(e){ack(cb,{error:e.message||'Unable to join'})}});
 s.on('signal',payload=>{if(!payload||typeof payload!=='object'||!limit())return;const {to,description,candidate}=payload;const other=io.sockets.sockets.get(to);if(!other||!s.data.roomId||other.data.roomId!==s.data.roomId)return;if(description&&['offer','answer'].includes(description.type)&&typeof description.sdp==='string'&&description.sdp.length<200000){other.emit('signal',{from:s.id,description})}else if(candidate&&typeof candidate.candidate==='string'&&candidate.candidate.length<5000)other.emit('signal',{from:s.id,candidate})});
 s.on('media',data=>{if(!peerRoom(s)||!limit())return;s.data.media={audio:data?.audio===true,video:data?.video===true,sharing:data?.sharing===true};s.to(peerRoom(s)).emit('peer:media',{id:s.id,media:s.data.media})});
 s.on('chat:send',async(body,cb)=>{try{if(!peerRoom(s)||!limit())throw Error('Not in meeting');const text=z.string().trim().min(1).max(2000).parse(body);const m=await db.message.create({data:{roomId:s.data.roomId,userId:s.user.id,body:encrypt(text)},include:{user:{select:publicUser}}});io.to(peerRoom(s)).emit('chat:message',{...m,body:text});ack(cb,{ok:true})}catch{ack(cb,{error:'Message could not be sent'})}});
 s.on('board:stroke',data=>{if(!peerRoom(s)||!limit())return;const parsed=stroke.safeParse(data);if(!parsed.success)return;const board=rooms.get(s.data.roomId);if(!board||board.strokes.length>=10000)return;board.strokes.push(parsed.data);s.to(peerRoom(s)).emit('board:stroke',parsed.data)});
 s.on('board:clear',()=>{if(!peerRoom(s)||!limit())return;const board=rooms.get(s.data.roomId);if(board){board.strokes=[];io.to(peerRoom(s)).emit('board:clear')}});
 s.on('meeting:leave',()=>leave(s));s.on('disconnecting',()=>leave(s));
});
finishApp(app);
export {server,io};
if(process.env.NODE_ENV!=='test')server.listen(process.env.PORT||4000,()=>console.log('Relay API listening'));
