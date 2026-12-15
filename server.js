'use strict';
const http=require('node:http');
const crypto=require('node:crypto');
const path=require('node:path');
const fs=require('node:fs/promises');
const {parseTarget}=require('./src/guard');
const {extract}=require('./src/extract');
const port=Number(process.env.CHAMELEON_PORT||8789);
const token=process.env.CHAMELEON_API_TOKEN;
if(!token||token.length<24)throw Error('CHAMELEON_API_TOKEN must be at least 24 characters');
const dir=process.env.CHAMELEON_DATA||'/data',maxJobs=Math.max(10,Math.min(500,Number(process.env.CHAMELEON_MAX_JOBS)||100));
const jobs=new Map(),queue=[];let busy=false;
const jobPath=id=>path.join(dir,'jobs',id);
const isID=id=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
async function persist(job){const folder=jobPath(job.id);await fs.mkdir(folder,{recursive:true});const temp=path.join(folder,'job.json.tmp'),file=path.join(folder,'job.json');await fs.writeFile(temp,JSON.stringify(job));await fs.rename(temp,file)}
async function restore(){
 let dirs;try{dirs=await fs.readdir(path.join(dir,'jobs'),{withFileTypes:true})}catch(e){if(e.code==='ENOENT')return;throw e}
 const restored=[];
 for(const ent of dirs){if(!ent.isDirectory()||!isID(ent.name))continue;try{const j=JSON.parse(await fs.readFile(path.join(jobPath(ent.name),'job.json'),'utf8'));if(j.id!==ent.name||typeof j.url!=='string')continue;if(['running','queued'].includes(j.status)){j.status='failed';j.error='Interrupted by worker restart';j.finishedAt=Date.now();await persist(j)}restored.push(j)}catch{}}
 restored.sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));for(const j of restored.slice(0,maxJobs))jobs.set(j.id,j);
}
async function freeSlot(){if(jobs.size<maxJobs)return true;const old=[...jobs.values()].filter(j=>['succeeded','failed'].includes(j.status)).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0))[0];if(!old)return false;jobs.delete(old.id);await fs.rm(jobPath(old.id),{recursive:true,force:true});return true}

function json(res,status,payload){const body=JSON.stringify(payload);res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Content-Length':Buffer.byteLength(body),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(body)}
function authorized(req){const raw=req.headers.authorization||'';const prefix='Bearer ';if(!raw.startsWith(prefix))return false;const a=Buffer.from(raw.slice(prefix.length)),b=Buffer.from(token);return a.length===b.length&&crypto.timingSafeEqual(a,b)}
async function body(req){let text='';for await(const chunk of req){text+=chunk;if(text.length>4096)throw Error('Request too large')}return JSON.parse(text)}
async function processQueue(){
 if(busy||!queue.length)return;
 busy=true;
 const id=queue.shift(),job=jobs.get(id);job.status='running';job.startedAt=Date.now();
 try{await persist(job);const dest=jobPath(id);job.result=await extract(job.url,dest,{timeout:Number(process.env.CHAMELEON_NAV_TIMEOUT_MS||20000),onProgress:s=>{job.progress=s}});job.status='succeeded'}
 catch(e){job.status='failed';job.error=String(e?.message||e).slice(0,300)}
 finally{job.finishedAt=Date.now();await persist(job).catch(e=>console.error('Job persistence failed:',e.message));busy=false;void processQueue()}
}
const srv=http.createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname==='/health'&&req.method==='GET')return json(res,200,{ok:true,queued:queue.length,running:busy});
  if(!authorized(req))return json(res,401,{error:'Unauthorized'});
  if(u.pathname==='/v1/jobs'&&req.method==='POST'){
   const data=await body(req);const target=parseTarget(data?.url).href;
   const cached=[...jobs.values()].find(j=>j.url===target&&j.result?.design?.version===3&&data.force!==true&&j.status==='succeeded'&&j.finishedAt>Date.now()-30*86400000);
   if(cached)return json(res,200,{id:cached.id,status:'succeeded',cached:true});
   if(!(await freeSlot()))return json(res,429,{error:'Job limit reached'});
   const id=crypto.randomUUID();const job={id,url:target,status:'queued',createdAt:Date.now(),progress:'Queued'};
   await persist(job);jobs.set(id,job);queue.push(id);void processQueue();return json(res,202,{id,status:job.status});
  }
  const m=u.pathname.match(/^\/v1\/jobs\/([0-9a-f-]{36})(\/screenshot)?$/);
  if(m&&req.method==='GET'){
   const job=jobs.get(m[1]);if(!job)return json(res,404,{error:'Not found'});
   if(!m[2])return json(res,200,job);
   if(job.status!=='succeeded')return json(res,409,{error:'Not ready'});
   const shot=await fs.readFile(path.join(dir,'jobs',job.id,'screenshot.png'));
   res.writeHead(200,{'Content-Type':'image/png','Content-Length':shot.length,'Cache-Control':'private, max-age=86400','X-Content-Type-Options':'nosniff'});return res.end(shot);
  }
  return json(res,404,{error:'Not found'});
 }catch(e){return json(res,400,{error:String(e.message||e).slice(0,200)})}
});
restore().then(()=>srv.listen(port,'0.0.0.0',()=>console.log('Chameleon listening on',port))).catch(e=>{console.error('Cannot restore persisted jobs:',e);process.exitCode=1});
