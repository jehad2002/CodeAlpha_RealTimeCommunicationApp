import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
export const db = new PrismaClient();
const secret = process.env.JWT_SECRET;
if (!secret || secret.length < 32 || secret.startsWith('replace-')) throw new Error('Set JWT_SECRET to a unique random value of at least 32 characters in .env');
const production=process.env.NODE_ENV==='production';
const cookieOptions={httpOnly:true,secure:production,sameSite:'strict',path:'/',maxAge:7*24*60*60*1000};
export const error=(status,message)=>Object.assign(new Error(message),{status});
export const safeUser=u=>({id:u.id,name:u.name,email:u.email});
export function sign(res,user){res.cookie('session',jwt.sign({sub:user.id},secret,{expiresIn:'7d',algorithm:'HS256'}),cookieOptions)}
export async function userFromToken(token){
  if(!token) return null;
  let decoded;
  try{decoded=jwt.verify(token,secret,{algorithms:['HS256']});}catch{return null}
  return db.user.findUnique({where:{id:decoded.sub},select:{id:true,name:true,email:true}});
}
export async function auth(req,res,next){try{req.user=await userFromToken(req.cookies.session); if(!req.user)return next(error(401,'Sign in to continue'));next()}catch(e){next(e)}}
export async function socketAuth(socket,next){try{const token=(socket.handshake.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('session='))?.slice(8);socket.user=await userFromToken(token);if(!socket.user)return next(new Error('Unauthorized'));next()}catch{next(new Error('Unauthorized'))}}
const account=z.object({name:z.string().trim().min(2).max(60),email:z.string().trim().email().max(254).transform(x=>x.toLowerCase()),password:z.string().min(8).max(72).refine(x=>Buffer.byteLength(x)<=72,'Password exceeds 72 bytes')});
const login=account.omit({name:true});
export function makeApp(){
 const app=express();
 if(process.env.TRUST_PROXY==='1') app.set('trust proxy',1);
 app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'"],imgSrc:["'self'","data:","blob:"],mediaSrc:["'self'","blob:"],connectSrc:["'self'"],objectSrc:["'none'"],upgradeInsecureRequests:production?[]:null}}}));
 app.use(express.json({limit:'256kb'}));app.use(cookieParser());
 app.use('/api',(req,res,next)=>{if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.get('sec-fetch-site')==='cross-site')return next(error(403,'Cross-site request rejected'));next()});
 app.use('/api/auth',rateLimit({windowMs:15*60*1000,limit:100,standardHeaders:'draft-7',legacyHeaders:false}));
 app.get('/api/health',async(req,res)=>{await db.$queryRaw`SELECT 1`;res.json({status:'ok'})});
 app.post('/api/auth/register',async(req,res)=>{const {name,email,password}=account.parse(req.body);const passwordHash=await bcrypt.hash(password,12);const user=await db.user.create({data:{name,email,passwordHash}});sign(res,user);res.status(201).json(safeUser(user))});
 app.post('/api/auth/login',async(req,res)=>{const {email,password}=login.parse(req.body);const user=await db.user.findUnique({where:{email}});if(!user||!await bcrypt.compare(password,user.passwordHash))throw error(401,'Invalid email or password');sign(res,user);res.json(safeUser(user))});
 app.post('/api/auth/logout',(req,res)=>{res.clearCookie('session',{httpOnly:true,secure:production,sameSite:'strict',path:'/'});res.json({ok:true})});
 app.get('/api/auth/me',auth,(req,res)=>res.json(req.user));
 return app;
}
export function finishApp(app){
 app.use('/api',(req,res,next)=>next(error(404,'Endpoint not found')));
 const dist=fileURLToPath(new URL('../../dist/',import.meta.url));
 if(fs.existsSync(path.join(dist,'index.html'))){app.use(express.static(dist));app.get(/.*/, (req,res)=>res.sendFile(path.join(dist,'index.html')))}
 app.use((err,req,res,next)=>{
   if(res.headersSent)return next(err);
   if(err instanceof z.ZodError)return res.status(400).json({error:err.issues.map(x=>x.message).join('; ')});
   if(err.code==='P2002')return res.status(409).json({error:'That record already exists'});
   if(err.code==='P2025')return res.status(404).json({error:'Record not found'});
   if(err.status&&err.status<500)return res.status(err.status).json({error:err.message});
   console.error(err);res.status(500).json({error:'Unexpected server error'});
 });
}
