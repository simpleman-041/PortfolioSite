(() => {
  "use strict";
  // Adjust lengths in styles.css. Fractions here are positions within a stage.
  const TUNE = Object.freeze({
    title: [.01, .32], coastEntry: [.71, 1], name: [0, .30],
    velocities: [1.30, 1.75, 2.3], dustMs: 660, waveInMs: 1450, waveOutMs: 550,
    bottomPauseMs: 140
  });
  const root = document.documentElement;
  const desktop = matchMedia("(min-width: 721px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  const main = document.querySelector("main");
  const journey = document.getElementById("journey");
  const pin = journey.querySelector(".flight-pin");
  const anchor = document.getElementById("profile");
  const hero = journey.querySelector(".sky");
  const guide = hero.querySelector(".scroll-note");
  const coast = journey.querySelector(".coast");
  const clouds = [...journey.querySelectorAll(".cloud")];
  const particles = hero.querySelector("canvas");
  const dust = document.querySelector(".sandstorm");
  const wave = document.querySelector(".wave-cover");
  const waveWater = wave.querySelector(".wave-water");
  const ctx = particles.getContext("2d");
  const clamp = (n, a=0, b=1) => Math.min(b, Math.max(a,n));
  const phase = (v, a,b) => clamp((v-a)/(b-a));
  const smooth = v => v*v*(3-2*v);
  const damp = v => 1-(1-v)**2.4;
  const css = (node,key,v) => node.style.setProperty(key,v);
  const instant = y => window.scrollTo({top:y,behavior:"instant"});
  let dots = [], paintRequest = 0, ambient = 0, idleStart = 0;
  let scrollFrame = 0, scrollTarget = 0, scrollDir = 0, scrollPainted = 0, scrollTime = 0;
  let dustState = null, dustFrame = 0, waveState = null, waveFrame = 0;
  let bottomAt = 0, quietUntil = 0;
  const getMax = () => root.scrollHeight-root.clientHeight;
  const box = () => {
    const h=pin.offsetHeight || innerHeight;
    const flight = anchor.offsetTop - h*.45;
    const end = journey.offsetHeight-h;
    return {h, flight, end, startDust:end-h*.18, endDust:end+h*.24, hold:end-flight};
  };

  // Rasterise the original text at viewport size, sampling only glyph pixels.
  // Per-dot motion is a pure function of scroll progress, so reversal cannot jump.
  function sampleGlyphs() {
    if (!desktop.matches || !ctx) return;
    const bounds=pin.getBoundingClientRect();
    const w=pin.clientWidth, h=pin.clientHeight;
    if (!w || !h) return;
    particles.width=w;particles.height=h;
    const work=document.createElement("canvas");
    work.width=w;work.height=h;
    const raster=work.getContext("2d",{willReadFrequently:true});
    if (!raster) return;
    raster.fillStyle="#fff";raster.textBaseline="alphabetic";
    let boundsList=[];
    for (const el of [...hero.querySelectorAll(".hero-dissolve"), guide.querySelector(".scroll-caption")]) {
      const f=getComputedStyle(el);
      raster.font=[f.fontStyle,f.fontWeight,f.fontSize,f.fontFamily].join(" ");
      if ("letterSpacing" in raster) raster.letterSpacing=f.letterSpacing==="normal"?"0px":f.letterSpacing;
      const isTitle=el.closest(".sky-copy")!==null;
      const r=el.getBoundingClientRect();
      const parts=[el.textContent.trim()];
      const line=parseFloat(f.lineHeight)||parseFloat(f.fontSize)*1.2;
      const baseline=(parseFloat(f.fontSize) + line) / 2 - parseFloat(f.fontSize)*.13;
      for(let i=0;i<parts.length;i++){
        const width=raster.measureText(parts[i]).width;
        const x=r.left-bounds.left;
        const y=r.top-bounds.top+baseline+i*line;
        raster.fillText(parts[i],x,y);
        boundsList.push({x,y,width,line,guide:!isTitle});
      }
    }
    const {data}=raster.getImageData(0,0,w,h);
    const noise=(x,y,k)=>{const v=Math.sin(x*12.113+y*71.719+k*0.827)*43758.5453;return v-Math.floor(v);};
    dots=[];
    for (const q of boundsList) {
      const step=q.guide?3:Math.max(4,Math.round(w/250));
      for (let y=Math.max(0,Math.floor(q.y-q.line));y<Math.min(h,Math.ceil(q.y+7));y+=step)
        for (let x=Math.max(0,Math.floor(q.x));x<Math.min(w,Math.ceil(q.x+q.width));x+=step) {
          if (data[(y*w+x)*4+3]<120) continue;
          const angle=noise(x,y,1)*Math.PI*2;
          const speed=(q.guide?22:40)+noise(x,y,7)*(q.guide?40:105);
          dots.push({x,y,guide:q.guide, fraction:clamp((x-q.x)/Math.max(q.width,1)),
            vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed-30,r:1+1.25*noise(x,y,2)});
        }
    }
    requestPaint();
  }
  function drawGlyphs(p) {
    if (!ctx) return;
    ctx.clearRect(0,0,particles.width,particles.height);
    if (p<=0 || p>=1) return;
    ctx.fillStyle="#f8fcff";
    for (const d of dots) {
      const start=d.guide?.06+d.fraction*.43:d.fraction*.82;
      const t=phase(p,start,start+.35);
      if (!t || t>=1) continue;
      ctx.globalAlpha=Math.min(1,t*9)*(1-t)**.65;
      const v=d.r*(1-t*.65);
      ctx.fillRect(d.x+d.vx*t,d.y+d.vy*t,v,v);
    }
    ctx.globalAlpha=1;
  }
  function requestPaint() {
    if (!paintRequest && desktop.matches) paintRequest=requestAnimationFrame(paint);
  }
  function paint(time) {
    paintRequest=0;if(!desktop.matches)return;
    const y=scrollY,{h,flight,end,hold}=box();
    if (y>end+h) return;
    const p=clamp(y/Math.max(flight,1));
    const title=phase(p,...TUNE.title);
    css(hero,"--clear-sky",smooth(phase(p,.18,.68)).toFixed(3));
    css(hero,"--letters-edge",Math.min(100,title*126)+"%");
    css(hero,"--letter-opacity",(1-phase(title,.72,1)).toFixed(3));
    css(guide,"--guide-opacity",(1-smooth(phase(title,.03,.88))).toFixed(3));
    const guideVisible=title<.66;
    guide.tabIndex=guideVisible?0:-1;
    if(guideVisible) guide.removeAttribute("aria-hidden"); else guide.setAttribute("aria-hidden","true");
    clouds.forEach((node,i)=>{
      const level=Math.floor(i/2);
      const offset=i%2? .018:0;
      const cloudP=phase(p,.07+offset,.78+offset);
      const visible=smooth(phase(p,.04+offset,.20+offset))*(1-smooth(phase(p,.68,.83)));
      const idle=i===0&&p<.08 ? Math.sin((time-idleStart)/6200)*3:0;
      const idleVisible=i===0 ? .26*(1-phase(p,.035,.12)):0;
      css(node,"--cloud-y",(-h*cloudP*TUNE.velocities[level]+idle)+"px");
      css(node,"--cloud-o",Math.max(visible,idleVisible).toFixed(3));
    });
    css(journey,"--cloud-interior",(smooth(phase(p,.29,.44))*(1-smooth(phase(p,.53,.75)))).toFixed(3));
    const descent=phase(p,...TUNE.coastEntry);
    css(coast,"--coast-y",((1-damp(descent))*101)+"%");
    css(coast,"--coast-feather",((1-descent)*29)+"%");
    const landed=descent>=.999;
    css(coast,"--coast-shade",smooth(phase(descent,.74,1)).toFixed(3));
    coast.dataset.landed=String(landed);
    coast.inert=!landed;
    const name=smooth(phase((y-flight)/Math.max(hold,1),...TUNE.name));
    css(coast,"--name-opacity",name.toFixed(3));
    css(coast,"--name-y",((1-name)*26)+"px");
    css(coast,"--contact-visible",landed?"visible":"hidden");
    drawGlyphs(title);
    const nearBottom=getMax()-y<2;
    if(!nearBottom)bottomAt=0;else if(!bottomAt)bottomAt=time;
    // Only the opening cloud drifts while idle; no continuous full-page work.
    if (y<h*.045 && !document.hidden && !ambient){
      ambient=setTimeout(()=>{ambient=0;requestPaint();},85);
    }
  }

  function stopScroll() {
    cancelAnimationFrame(scrollFrame);scrollFrame=0;scrollDir=0;
  }
  function move(y) {instant(y);scrollPainted=scrollY;requestPaint();}
  function scrollTick(time) {
    if (Math.abs(scrollY-scrollPainted)>1.1){stopScroll();return;}
    const left=clamp(scrollTarget,0,getMax())-scrollY;
    if(Math.abs(left)<=2){move(scrollTarget);stopScroll();return;}
    const dt=clamp(time-scrollTime,1,34);
    move(scrollY+Math.sign(left)*Math.max(1,Math.abs(left)*(1-Math.exp(-dt/65))));
    scrollTime=time;scrollFrame=requestAnimationFrame(scrollTick);
  }
  function unsetDust() {
    cancelAnimationFrame(dustFrame);dustFrame=0;dustState=null;
    dust.dataset.active="false";
  }
  function startDust(dir,now=performance.now()) {
    stopScroll();
    if(dustState){
      if(dustState.dir!==dir){dustState.dir=dir;dustState.last=now;}
      return;
    }
    const s=box();
    dustState={dir,p:dir>0?0:1,last:now,a:s.startDust,b:s.endDust,from:scrollY,to:dir>0?s.endDust:s.startDust};
    dust.dataset.active="true";
    dustFrame=requestAnimationFrame(dustTick);
  }
  function dustTick(t) {
    const s=dustState;if(!s)return;
    s.p=clamp(s.p+s.dir*clamp(t-s.last,0,45)/TUNE.dustMs);s.last=t;
    const flow=smooth(phase(s.p,0,.46));
    css(dust,"--dust-x",(flow*150)+"%");
    css(dust,"--dust-y",(Math.max(0,flow*150-43))+"%");
    css(dust,"--dust-o",(smooth(phase(s.p,0,.25))*(1-smooth(phase(s.p,.54,1)))).toFixed(3));
    // Swap which world is visible only while the dust covers the screen.
    if(s.p>=.53 && scrollY<s.a+(s.b-s.a)*.60)move(s.b);
    if(s.p<.53 && scrollY>s.a+(s.b-s.a)*.40)move(s.a);
    if((s.dir>0&&s.p>=1)||(s.dir<0&&s.p<=0)){
      move(s.dir>0?s.b:s.a);unsetDust();return;
    }
    dustFrame=requestAnimationFrame(dustTick);
  }
  function unblockWave() {
    const old=waveState;
    cancelAnimationFrame(waveFrame);waveFrame=0;waveState=null;root.classList.remove("wave-running");
    if(old){
      main.inert=false;
      const target=old.crossed&&(old.keyboard||old.priorFocus)?anchor:old.priorFocus;
      if(target?.isConnected)target.focus({preventScroll:true});
    }
    wave.dataset.active="false";wave.dataset.crossed="false";
    css(root,"--wave-push","0px");
    waveWater.style.removeProperty("--wave-y");
    bottomAt=0;
  }
  function startWave(keyboard=false) {
    if (waveState || dustState || root.classList.contains("intro-active"))return;
    stopScroll();
    waveState={start:performance.now(),crossed:false,keyboard,priorFocus:main.contains(document.activeElement)?document.activeElement:null};
    main.inert=true;
    wave.dataset.active="true";wave.dataset.crossed="false";
    root.classList.add("wave-running");
    css(wave,"--wave-o","1");
    css(waveWater,"--wave-y","112%");
    waveFrame=requestAnimationFrame(waveTick);
  }
  function waveTick(t) {
    const s=waveState;if(!s)return;
    const time=t-s.start;
    if(time<TUNE.waveInMs){
      const p=smooth(clamp(time/TUNE.waveInMs));
      css(waveWater,"--wave-y",(112-138*p)+"%");
      css(root,"--wave-push",(-innerHeight*.35*smooth(phase(p,.20,1)))+"px");
    } else {
      if(!s.crossed){
        s.crossed=true;wave.dataset.crossed="true";
        css(waveWater,"--wave-y","-17%");
        move(anchor.offsetTop + Math.max(0,(box().hold*.35)-(box().h*.45)));
        css(root,"--wave-push","0px");
      }
      const p=clamp((time-TUNE.waveInMs)/TUNE.waveOutMs);
      css(wave,"--wave-o",(1-smooth(p)).toFixed(3));
      if(p>=1){quietUntil=t+110;unblockWave();requestPaint();return;}
    }
    waveFrame=requestAnimationFrame(waveTick);
  }

  window.addEventListener("wheel",event=>{
    if(!desktop.matches||event.ctrlKey||event.metaKey||event.shiftKey||!event.cancelable||event.defaultPrevented)return;
    if(!event.deltaY||Math.abs(event.deltaX)>Math.abs(event.deltaY))return;
    if(root.classList.contains("intro-active")||waveState||performance.now()<quietUntil){event.preventDefault();return;}
    const {h,startDust:dustStart,endDust:dustEnd}=box();
    const unit=event.deltaMode===1?16:event.deltaMode===2?h:1;
    const delta=event.deltaY*unit, direction=Math.sign(delta), current=scrollY, now=performance.now();
    event.preventDefault();
    if(dustState){
      if(Math.abs(delta)>h*.9){
        const target=clamp(current+delta,0,getMax());
        unsetDust();move(target);return;
      }
      if(direction!==dustState.dir)startDust(direction,now);
      return;
    }
    const max=getMax();
    if(direction>0&&max-current<2){
      if(!bottomAt)bottomAt=now;
      if(now-bottomAt>=TUNE.bottomPauseMs)startWave();
      return;
    }
    if(!scrollFrame||direction!==scrollDir||Math.abs(current-scrollPainted)>1.1)scrollTarget=current;
    scrollTarget=clamp(scrollTarget+delta,0,max);
    if(Math.abs(scrollTarget-current)>=h*.9){stopScroll();move(scrollTarget);return;}
    if(direction>0 && current<dustStart && scrollTarget>=dustStart){startDust(1);return;}
    if(direction<0 && current>dustEnd && scrollTarget<=dustEnd){startDust(-1);return;}
    scrollDir=direction;
    if(!scrollFrame&&scrollTarget!==current){move(current);scrollTime=now;scrollFrame=requestAnimationFrame(scrollTick);}
  },{passive:false});

  const scrollKeys=new Set(["ArrowUp","ArrowDown","PageUp","PageDown","Home","End"," "]);
  window.addEventListener("keydown",event=>{
    if(!desktop.matches||!scrollKeys.has(event.key)||event.altKey||event.metaKey||event.ctrlKey)return;
    if(waveState||root.classList.contains("intro-active")){event.preventDefault();return;}
    if(event.target instanceof Element&&event.target.closest("button,input,textarea,select,[contenteditable]"))return;
    stopScroll();
    if(dustState){unsetDust();return;}
    if(["ArrowDown","PageDown","End"," "].includes(event.key)&&!event.shiftKey&&getMax()-scrollY<2){
      event.preventDefault();
      if(!event.repeat)startWave(true);
    }
  });
  window.addEventListener("scroll",()=>{if(getMax()-scrollY>=2)bottomAt=0;else if(!bottomAt)bottomAt=performance.now();requestPaint();},{passive:true});
  for (const e of ["pointerdown","hashchange","pagehide"]){
    window.addEventListener(e,()=>{
      stopScroll();
      if(dustState)unsetDust();
      if(e==="pagehide")unblockWave();
      requestPaint();
    });
  }
  window.addEventListener("blur",()=>{if(waveState)unblockWave();});
  let resizeId;
  function refresh(){
    clearTimeout(resizeId);
    resizeId=setTimeout(()=>{if(desktop.matches){sampleGlyphs();requestPaint();}},90);
  }
  const headings=[...document.querySelectorAll("#about-title,#projects-title")];
  let observer = null;
  if("IntersectionObserver" in window){
    observer=new IntersectionObserver(entries=>{
      for(const x of entries) if(x.isIntersecting){x.target.classList.add("motion-shown");observer.unobserve(x.target);}
    },{threshold:.16});
  }
  function configure(){
    root.classList.toggle("journey-enabled",desktop.matches);
    if(!desktop.matches){
      stopScroll();unsetDust();unblockWave();cancelAnimationFrame(paintRequest);paintRequest=0;
      coast.inert=false;guide.removeAttribute("aria-hidden");guide.removeAttribute("tabindex");
      headings.forEach(h=>h.classList.remove("motion-reveal"));
      if(observer)observer.disconnect();
      return;
    }
    idleStart=performance.now();
    if(observer)for(const h of headings){if(!h.classList.contains("motion-shown")){h.classList.add("motion-reveal");observer.observe(h);}}
    refresh();requestPaint();
  }
  desktop.addEventListener("change",configure);
  addEventListener("resize",refresh,{passive:true});
  if(document.fonts)document.fonts.ready.then(refresh);
  configure();
})();
