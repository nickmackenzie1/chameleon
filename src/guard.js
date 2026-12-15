'use strict';
const dns=require('node:dns').promises;
const net=require('node:net');
const DENIED=/^(localhost|.*\.localhost|.*\.local|.*\.internal|.*\.home|.*\.lan|.*\.test|.*\.invalid|.*\.example|.*\.onion)$/i;
function publicIP(ip) {
 const family=net.isIP(ip);
 if(!family)return false;
 if(family===4){
  const a=ip.split('.').map(Number),[x,y,z]=a;
  return !(x===0||x===10||x===127||x>=224||x===169&&y===254||x===172&&y>=16&&y<=31||x===192&&y===168||x===100&&y>=64&&y<=127||x===192&&y===0&&z===0||x===192&&y===0&&z===2||x===198&&y===18||x===198&&y===19||x===198&&y===51&&z===100||x===203&&y===0&&z===113||x===192&&y===88&&z===99||x===192&&y===99&&z===99||x===255);
 }
 const n=ip.toLowerCase();
 return !(n==='::'||n==='::1'||n.startsWith('fc')||n.startsWith('fd')||/^fe[89ab]/.test(n)||n.startsWith('ff')||n.startsWith('2001:db8:')||n.startsWith('2001:0:')||n.startsWith('2002:')||n.startsWith('::ffff:')||n.startsWith('64:ff9b:'));
}
function parseTarget(raw){
 if(typeof raw!=='string'||raw.length>2048)throw Error('Valid HTTPS URL required');
 let u;try{u=new URL(raw)}catch{throw Error('Invalid URL')}
 if(u.protocol!=='https:'||u.username||u.password||u.port&&u.port!=='443'||u.hash||net.isIP(u.hostname)||DENIED.test(u.hostname)||!u.hostname.includes('.'))throw Error('Only public HTTPS hostnames allowed');
 return u;
}
async function assertPublic(raw){
 const u=parseTarget(raw);const addresses=await dns.lookup(u.hostname,{all:true,verbatim:true});
 if(!addresses.length||addresses.some(a=>!publicIP(a.address)))throw Error('Non-public destination denied');
 return u;
}
module.exports={publicIP,parseTarget,assertPublic};
