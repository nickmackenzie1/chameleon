'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const net=require('node:net');
async function port(){const s=net.createServer();await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));const p=s.address().port;await new Promise(resolve=>s.close(resolve));return p}
test('API accepts authenticated requests and rejects invalid targets',async()=>{
 const p=await port(),token='test-api-token-with-at-least-32-characters';
 const proc=spawn(process.execPath,['server.js'],{cwd:process.cwd(),env:{...process.env,CHAMELEON_PORT:String(p),CHAMELEON_API_TOKEN:token,CHAMELEON_DATA:'/tmp/chameleon-test'},stdio:'ignore'});
 try{
  let ready=false;
  for(let i=0;i<40;i++){try{const r=await fetch('http://127.0.0.1:'+p+'/health');if(r.ok){ready=true;break}}catch{}await new Promise(resolve=>setTimeout(resolve,100))}
  assert.ok(ready,'Server should boot');
  const unauthorized=await fetch('http://127.0.0.1:'+p+'/v1/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  assert.equal(unauthorized.status,401);
  const bad=await fetch('http://127.0.0.1:'+p+'/v1/jobs',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({url:'https://127.0.0.1/'})});
  assert.equal(bad.status,400);
  const missing=await fetch('http://127.0.0.1:'+p+'/v1/jobs/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',{headers:{Authorization:'Bearer '+token}});
  assert.equal(missing.status,404);
 }finally{proc.kill('SIGTERM');await new Promise(resolve=>proc.once('exit',resolve))}
});
