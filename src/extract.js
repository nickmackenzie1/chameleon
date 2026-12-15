'use strict';
const {chromium}=require('playwright');
const {assertPublic}=require('./guard');
const {createGuardProxy}=require('./proxy');
const {interpret}=require('./interpret');
const path=require('node:path');
const fs=require('node:fs/promises');
const crypto=require('node:crypto');
function unique(xs,n){return [...new Set(xs.filter(Boolean))].slice(0,n);}
function trim(s,n=180){return String(s||'').slice(0,n);}
async function extract(target,folder,{timeout=20000,onProgress=()=>{}}={}){
 await assertPublic(target);
 onProgress('Launching Chromium');
 const guard=await createGuardProxy();
 let browser,context;
 try{browser=await chromium.launch({headless:true,proxy:{server:'http://127.0.0.1:'+guard.port,bypass:''},args:['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--proxy-bypass-list=<-loopback>']});
 }catch(e){await guard.close();throw e}
 try{
  context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1,javaScriptEnabled:true,serviceWorkers:'block',acceptDownloads:false,ignoreHTTPSErrors:false});
  const page=await context.newPage();let requests=0;
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',async route=>{
   try{
    const req=route.request(),url=req.url();
    if(!url.startsWith('https://')||++requests>180)return route.abort();
    await assertPublic(url);
    if(['media','font','websocket'].includes(req.resourceType()))return route.abort();
    return route.continue();
   }catch{return route.abort()}
  });
  onProgress('Loading website');
  await page.goto(target,{timeout,waitUntil:'domcontentloaded'});
  await page.waitForTimeout(1100);
  onProgress('Reading visual design');
  const result=await page.evaluate(()=>{
   const frequency=(xs,max)=>[...xs.reduce((m,x)=>{if(x&&x!=='rgba(0, 0, 0, 0)'&&x!=='transparent')m.set(x,(m.get(x)||0)+1);return m},new Map())].sort((a,b)=>b[1]-a[1]).slice(0,max).map(([value,count])=>({value,count}));
   const nodes=[...document.querySelectorAll('body,header,main,section,article,h1,h2,h3,a,button,nav')].slice(0,240);
   const styles=nodes.map(n=>getComputedStyle(n));
   const colors=frequency(styles.flatMap(s=>[s.color,s.backgroundColor,s.borderTopColor]),18);
   const fonts=frequency(styles.map(s=>s.fontFamily),8);
   const gradients=frequency(styles.map(s=>s.backgroundImage).filter(x=>x.startsWith('linear-gradient')||x.startsWith('radial-gradient')||x.startsWith('conic-gradient')).map(x=>x.slice(0,350)),5);
   const images=[...document.querySelectorAll('meta[property="og:image"],meta[name="twitter:image"]')].map(n=>n.content).filter(Boolean).slice(0,6);
   const headings=[...document.querySelectorAll('h1,h2')].map(n=>n.textContent?.trim().slice(0,90)).filter(Boolean).slice(0,8);
   return {title:document.title.slice(0,160),colors,fonts,gradients,images,headings,rootBackground:getComputedStyle(document.body).backgroundColor};
  });
  const finalUrl=page.url();await assertPublic(finalUrl);
  onProgress('Saving screenshot');
  await fs.mkdir(folder,{recursive:true});
  await page.screenshot({path:path.join(folder,'screenshot.png'),type:'png',animations:'disabled',timeout:8000});
  const suggestion=await interpret(result,onProgress);
  return {...result,sourceUrl:finalUrl,collectedAt:Date.now(),visualFingerprint:crypto.createHash('sha256').update(JSON.stringify(result)).digest('hex').slice(0,24),suggestion};
 }finally{await context?.close().catch(()=>{});await browser.close().catch(()=>{});await guard.close()}
}
module.exports={extract};
