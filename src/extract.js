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
    if(['media','websocket'].includes(req.resourceType()))return route.abort();
    return route.continue();
   }catch{return route.abort()}
  });
  onProgress('Loading website');
  await page.goto(target,{timeout,waitUntil:'domcontentloaded'});
  await page.waitForLoadState('load',{timeout:5000}).catch(()=>{});
  await page.evaluate(()=>Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,2500))]));
  await page.waitForTimeout(1200);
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
   const visible=[...document.querySelectorAll('body *')].slice(0,1800).filter(n=>{const r=n.getBoundingClientRect(),s=getComputedStyle(n);return r.width>2&&r.height>2&&r.bottom>0&&r.top<innerHeight&&s.visibility==='visible'&&s.display!=='none'&&Number(s.opacity)>0;}).slice(0,350);
   const sample=(n)=>{const s=getComputedStyle(n),r=n.getBoundingClientRect();return {tag:n.tagName.toLowerCase(),family:s.fontFamily.slice(0,160),size:s.fontSize,weight:s.fontWeight,style:s.fontStyle,tracking:s.letterSpacing,leading:s.lineHeight,transform:s.textTransform,align:s.textAlign,color:s.color,background:s.backgroundColor,radius:s.borderRadius,shadow:s.boxShadow.slice(0,180),border:s.borderTopWidth+' '+s.borderTopStyle,rect:[r.x,r.y,r.width,r.height].map(Math.round)}};
   const typography={headings:visible.filter(n=>/^H[1-3]$/.test(n.tagName)).slice(0,8).map(sample),body:visible.filter(n=>['P','LI'].includes(n.tagName)).slice(0,8).map(sample),controls:visible.filter(n=>['A','BUTTON'].includes(n.tagName)).slice(0,8).map(sample)};
   const composition=visible.filter(n=>['HEADER','MAIN','NAV','SECTION','FOOTER'].includes(n.tagName)).slice(0,20).map(sample);
   const materials=visible.map(n=>getComputedStyle(n)).filter(s=>s.boxShadow!=='none'||s.filter!=='none'||s.backgroundImage!=='none'||s.backdropFilter!=='none').slice(0,24).map(s=>({shadow:s.boxShadow.slice(0,180),filter:s.filter.slice(0,100),backdrop:s.backdropFilter.slice(0,100),blend:s.mixBlendMode,background:s.backgroundImage.includes('gradient(')?s.backgroundImage.slice(0,300):s.backgroundImage==='none'?'none':'image'}));
   const artwork=visible.filter(n=>['IMG','SVG','VIDEO'].includes(n.tagName)).slice(0,30).map(n=>{const r=n.getBoundingClientRect();return {kind:n.tagName.toLowerCase(),url:n.tagName==='IMG'?String(n.currentSrc||'').slice(0,500):'',width:Math.round(r.width),height:Math.round(r.height),x:Math.round(r.x),y:Math.round(r.y)}});
   const motion=visible.map(n=>getComputedStyle(n)).filter(s=>s.animationName!=='none'||s.transitionDuration!=='0s').slice(0,24).map(s=>({animation:s.animationName.slice(0,80),duration:s.animationDuration,timing:s.animationTimingFunction,transition:s.transitionProperty.slice(0,100),transitionDuration:s.transitionDuration}));
   const design={version:3,viewport:{width:innerWidth,height:innerHeight},typography,composition,materials,artwork,motion};
   return {design,title:document.title.slice(0,160),colors,fonts,gradients,images,headings,rootBackground:getComputedStyle(document.body).backgroundColor};
  });
  const finalUrl=page.url();await assertPublic(finalUrl);
  onProgress('Saving screenshot');
  await fs.mkdir(folder,{recursive:true});
  await page.screenshot({path:path.join(folder,'screenshot.png'),type:'png',animations:'disabled',timeout:8000});
  const suggestion=await interpret(result,onProgress,process.env.CHAMELEON_VISION_MODEL?await fs.readFile(path.join(folder,'screenshot.png')):null);
  return {...result,sourceUrl:finalUrl,collectedAt:Date.now(),visualFingerprint:crypto.createHash('sha256').update(JSON.stringify(result)).digest('hex').slice(0,24),suggestion};
 }finally{await context?.close().catch(()=>{});await browser.close().catch(()=>{});await guard.close()}
}
module.exports={extract};
