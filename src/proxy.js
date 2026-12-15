'use strict';
const net=require('node:net');
const http=require('node:http');
const dns=require('node:dns').promises;
const {publicIP}=require('./guard');
const hostRE=/^[a-z\d][a-z\d.-]{0,251}[a-z\d]$/i;
async function safeAddress(host){
 if(!hostRE.test(host)||!host.includes('.')||net.isIP(host))throw Error('Invalid CONNECT host');
 const addrs=await dns.lookup(host,{all:true,verbatim:true});
 if(!addrs.length||addrs.some(x=>!publicIP(x.address)))throw Error('Blocked address');
 return (addrs.find(x=>x.family===4)||addrs[0]).address;
}
async function createGuardProxy(){
 const server=http.createServer((req,res)=>{res.writeHead(403);res.end()});
 const tunnels=new Set();
 server.on('connect',async(req,down,head)=>{
  const fail=()=>{if(!down.destroyed)down.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n')};
  try{
   if(head.length>0||!req.url||!req.url.endsWith(':443'))return fail();
   const host=req.url.slice(0,-4),ip=await safeAddress(host);
   if(down.destroyed)return;
   const up=net.connect({host:ip,port:443,timeout:12000});
   tunnels.add(down);tunnels.add(up);
   const cleanup=()=>{tunnels.delete(down);tunnels.delete(up);down.destroy();up.destroy()};
   down.on('error',cleanup);up.on('error',cleanup);
   down.on('close',cleanup);up.on('close',cleanup);up.on('timeout',cleanup);
   up.once('connect',()=>{if(!down.destroyed){down.write('HTTP/1.1 200 Connection Established\r\n\r\n');down.pipe(up);up.pipe(down)}else cleanup()});
  }catch{return fail()}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 return {port:server.address().port,close:async()=>{for(const s of tunnels)s.destroy();await new Promise(resolve=>server.close(resolve))}};
}
module.exports={createGuardProxy,safeAddress};
