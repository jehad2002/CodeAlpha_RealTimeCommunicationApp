import {randomBytes,createCipheriv,createDecipheriv,hkdfSync} from 'node:crypto';
// Separate the chat encryption key from the JWT signing key using a domain-specific HKDF context.
// Set CHAT_ENCRYPTION_KEY to an independent 64-character hex secret in production.
const configured=process.env.CHAT_ENCRYPTION_KEY;
if(configured&&!/^[a-fA-F0-9]{64}$/.test(configured))throw new Error('CHAT_ENCRYPTION_KEY must be 64 hexadecimal characters');
if(process.env.NODE_ENV==='production'&&!configured)throw new Error('Set a separate CHAT_ENCRYPTION_KEY in production');
const key=configured?Buffer.from(configured,'hex'):Buffer.from(hkdfSync('sha256',process.env.JWT_SECRET||'',Buffer.from('relay-v1'),Buffer.from('chat-at-rest'),32));
export function encrypt(text){const iv=randomBytes(12);const cipher=createCipheriv('aes-256-gcm',key,iv);const data=Buffer.concat([cipher.update(text,'utf8'),cipher.final()]);return [iv,cipher.getAuthTag(),data].map(b=>b.toString('base64url')).join('.')}
export function decrypt(payload){const [iv,tag,data]=payload.split('.').map(p=>Buffer.from(p,'base64url'));const decipher=createDecipheriv('aes-256-gcm',key,iv);decipher.setAuthTag(tag);return Buffer.concat([decipher.update(data),decipher.final()]).toString('utf8')}
