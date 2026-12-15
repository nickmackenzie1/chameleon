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
const dir=process.env.CHAMELEON_DATA||'/data',maxJobs=Number(process.env.CHAMELEON_MAX_JOBS||100);
const jobs=new Map(),queue=[];let busy=false;
function json(res,status,payload){const body=JSON.stringify(payload);res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Content-Length':Buffer.byteLength(body),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(body)}
function authorized(req){const raw=req.headers.authorization||'';const prefix='Bearer ';if(!raw.startsWith(prefix))return false;const a=Buffer.from(raw.slice(prefix.length)),b=Buffer.from(token);return a.length===b.length&&crypto.timingSafeEqual(a,b)}
async function body(req){let text='';for await(const chunk of req){text+=chunk;if(text.length>4096)throw Error('Request too large')}return JSON.parse(text)}
async function processQueue(){
 if(busy||!queue.length)return;
 busy=true;
 const id=queue.shift(),job=jobs.get(id);job.status='running';job.startedAt=Date.now();
 try{const dest=path.join(dir,'jobs',id);job.result=await extract(job.url,dest,{timeout:Number(process.env.CHAMELEON_NAV_TIMEOUT_MS||20000),onProgress:s=>{job.progress=s}});job.status='succeeded'}
 catch(e){job.status='failed';job.error=String(e?.message||e).slice(0,300)}
 finally{job.finishedAt=Date.now();busy=false;void processQueue()}
}
const srv=http.createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname==='/health'&&req.method==='GET')return json(res,200,{ok:true,queued:queue.length,running:busy});
  if(!authorized(req))return json(res,401,{error:'Unauthorized'});
  if(u.pathname==='/v1/jobs'&&req.method==='POST'){
   if(jobs.size>=maxJobs)return json(res,429,{error:'Job limit reached'});
   const data=await body(req);const target=parseTarget(data?.url).href;
   const id=crypto.randomUUID();const job={id,url:target,status:'queued',createdAt:Date.now(),progress:'Queued'};
   jobs.set(id,job);queue.push(id);void processQueue();return json(res,202,{id,status:job.status});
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
srv.listen(port,'0.0.0.0',()=>console.log('Chameleon listening on',port));
