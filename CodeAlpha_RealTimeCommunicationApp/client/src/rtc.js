const MAX_FILE=10*1024*1024;
const CHUNK=16*1024;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
export function createMeetingEngine({socket,iceServers,onRemote,onFile,onState,onError}){
 const peers=new Map(),local={audio:null,video:null};
 let closed=false;
 function bindChannel(peer,channel){
  peer.channel=channel;channel.binaryType='arraybuffer';
  let incoming=null;
  channel.onmessage=async e=>{
   if(typeof e.data==='string'){
    try{const meta=JSON.parse(e.data);if(meta.type!=='file'||typeof meta.name!=='string'||!Number.isInteger(meta.size)||meta.size<=0||meta.size>MAX_FILE)throw Error('Invalid file');incoming={name:meta.name.replace(/[\/\\\x00-\x1F]/g,'_').slice(0,180),size:meta.size,parts:[],received:0}}catch{incoming=null}
    return;
   }
   if(!incoming)return;
   const data=e.data instanceof ArrayBuffer?e.data:await e.data.arrayBuffer();
   incoming.received+=data.byteLength;if(incoming.received>incoming.size||incoming.received>MAX_FILE){incoming=null;return}
   incoming.parts.push(data);
   if(incoming.received===incoming.size){const blob=new Blob(incoming.parts,{type:'application/octet-stream'});onFile({name:incoming.name,size:incoming.size,url:URL.createObjectURL(blob),from:peer.id});incoming=null}
  };
  channel.onclose=()=>{incoming=null};
 }
 function ensure(id){
  if(peers.has(id))return peers.get(id);
  const pc=new RTCPeerConnection({iceServers});
  const remote=new MediaStream();
  const peer={id,pc,remote,audio:null,video:null,channel:null,pending:[],sendChain:Promise.resolve()};
  peers.set(id,peer);
  pc.onicecandidate=e=>{if(e.candidate&&!closed)socket.emit('signal',{to:id,candidate:e.candidate.toJSON()})};
  pc.ontrack=e=>{if(!remote.getTracks().includes(e.track))remote.addTrack(e.track);onRemote(id,remote)};
  pc.onconnectionstatechange=()=>onState(id,pc.connectionState);
  pc.ondatachannel=e=>bindChannel(peer,e.channel);
  return peer;
 }
 async function initiate(id){const p=ensure(id);try{p.audio=p.pc.addTransceiver(local.audio||'audio',{direction:'sendrecv'});p.video=p.pc.addTransceiver(local.video||'video',{direction:'sendrecv'});bindChannel(p,p.pc.createDataChannel('files',{ordered:true}));await p.pc.setLocalDescription(await p.pc.createOffer());socket.emit('signal',{to:id,description:p.pc.localDescription})}catch(e){onError(e)}}
 async function signal({from,description,candidate}){
  if(closed)return;const p=ensure(from);
  // Process signals sequentially, keeping early ICE candidates until SDP exists.
  p.sendChain=p.sendChain.then(async()=>{
   if(description){await p.pc.setRemoteDescription(description);for(const c of p.pending)await p.pc.addIceCandidate(c);p.pending=[];if(description.type==='offer'){for(const kind of ['audio','video']){p[kind]=p.pc.getTransceivers().find(t=>t.receiver.track.kind===kind);if(!p[kind])throw Error('Peer did not offer '+kind);p[kind].direction='sendrecv';await p[kind].sender.replaceTrack(local[kind]);}await p.pc.setLocalDescription(await p.pc.createAnswer());socket.emit('signal',{to:from,description:p.pc.localDescription})}}
   else if(candidate){if(p.pc.remoteDescription)await p.pc.addIceCandidate(candidate);else p.pending.push(candidate)}
  }).catch(onError);await p.sendChain;
 }
 async function setTrack(kind,track){local[kind]=track;await Promise.all([...peers.values()].map(p=>p[kind]?.sender.replaceTrack(track).catch(onError)))}
 function remove(id){const p=peers.get(id);if(p){p.channel?.close();p.pc.close();peers.delete(id)}}
 async function sendFile(file){
  if(!file||file.size<=0||file.size>MAX_FILE)throw Error('Select a file between 1 byte and 10 MB.');
  const channels=[...peers.values()].filter(p=>p.channel?.readyState==='open').map(p=>p.channel);
  if(!channels.length)throw Error('No connected peers are ready to receive files.');
  for(const dc of channels)dc.send(JSON.stringify({type:'file',name:file.name,size:file.size}));
  for(let offset=0;offset<file.size;offset+=CHUNK){
   const chunk=await file.slice(offset,offset+CHUNK).arrayBuffer();
   for(const dc of channels){
    const until=Date.now()+15000;
    while(dc.readyState==='open'&&dc.bufferedAmount>1024*1024){if(Date.now()>until)throw Error('File transfer timed out');await wait(50)}
    if(dc.readyState!=='open')throw Error('A peer disconnected during transfer');
    dc.send(chunk);
   }
  }
  return channels.length;
 }
 function close(){closed=true;for(const id of peers.keys())remove(id)}
 return {ensure,initiate,signal,setTrack,remove,sendFile,close};
}
