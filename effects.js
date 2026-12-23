// Each scene uses the photo's own coordinate system, including its responsive crop.
const sceneEffects=(()=>{
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const clamp=x=>Math.max(0,Math.min(1,x));
  const smooth=x=>x*x*(3-2*x);
  const fade=x=>smooth(clamp(x));
  const bell=x=>Math.exp(-x*x);
  let active,render,frame=0,last=0,clock=0,texture;
  const scenes=new Map();

  function photoBox(img){
    const box=img.parentElement.closest('.cover');
    const w=box.clientWidth, h=box.clientHeight;
    const style=getComputedStyle(img);
    const [fx,fy]=style.objectPosition.split(' ').map(a=>parseFloat(a)/100);
    const scale=Math.max(img.offsetWidth/img.naturalWidth,img.offsetHeight/img.naturalHeight);
    const width=img.naturalWidth*scale, height=img.naturalHeight*scale;
    // Only the desktop bottle image uses a translated, intrinsic-width element.
    const shift=style.transform==='none'?0:new DOMMatrixReadOnly(style.transform).m41;
    const left=img.offsetLeft+shift+(img.offsetWidth-width)*fx;
    const top=img.offsetTop+(img.offsetHeight-height)*fy;
    return {w,h,left,top,width,height};
  }

  // Tileable multi-scale noise. Only the small density field is updated on each frame.
  function makeNoise(){
    const map=new Float32Array(512*512);
    for(let step=64;step>=2;step/=2){
      const count=512/step, mask=count-1, gain=Math.pow(step/64,.67);
      const random=Float32Array.from({length:count*count},()=>Math.random()*2-1);
      for(let y=0;y<512;y++){
        const row=Math.floor(y/step), a=row*count,b=((row+1)&mask)*count;
        const v=smooth(y%step/step);
        for(let x=0;x<512;x++){
          const i=Math.floor(x/step),j=(i+1)&mask,u=smooth(x%step/step);
          const lo=random[a+i]*(1-u)+random[a+j]*u;
          const hi=random[b+i]*(1-u)+random[b+j]*u;
          map[y*512+x]+=gain*(lo+(hi-lo)*v);
        }
      }
    }
    return map;
  }
  function noise(x,y){
    const ix=Math.floor(x),iy=Math.floor(y),u=x-ix,v=y-iy;
    const a=(iy&511)*512,b=((iy+1)&511)*512,i=ix&511,j=(ix+1)&511;
    return (texture[a+i]*(1-u)+texture[a+j]*u)*(1-v)+(texture[b+i]*(1-u)+texture[b+j]*u)*v;
  }

  // Local buoyant flow. Advect moisture through a velocity field over the skewers.
  function steam(ctx,box){
    const {width,height,left,top,w,h}=box;
    const W=192,H=148,N=W*H;
    const layer=document.createElement('canvas');
    layer.width=W;layer.height=H;
    const paint=layer.getContext('2d'),image=paint.createImageData(W,H);
    const scale=Math.min(1,1300/w);
    ctx.canvas.width=w*scale;ctx.canvas.height=h*scale;
    ctx.setTransform(scale,0,0,scale,0,0);
    const grid=()=>new Float32Array(N);
    let u=grid(),v=grid(),d=grid(),U=grid(),V=grid(),D=grid();
    const curl=grid(),p=grid(),div=grid(),mask=grid();
    for(let i=0;i<N;i++){
      const x=i%W,y=Math.floor(i/W);
      v[i]=-.68;
      mask[i]=fade(x/34)*fade((W-x)/36)*fade(y/68)*fade((H-y)/19);
      image.data.set([252,246,225,0],4*i);
    }
    function sample(a,x,y){
      x=Math.max(.01,Math.min(W-1.01,x));y=Math.max(.01,Math.min(H-1.01,y));
      const i=(x|0)+(y|0)*W,fx=x%1,fy=y%1;
      return (1-fy)*(a[i]*(1-fx)+a[i+1]*fx)+fy*(a[i+W]*(1-fx)+a[i+W+1]*fx);
    }
    const sources=[[45,130,6],[65,116,6],[89,102,8],[112,88,5],[134,79,5]];
    function advance(t){
      for(const [x,y,r] of sources){
        const phase=t*2.3+x;
        const strength=.06+.24*fade(.46+.42*Math.sin(phase)+.3*Math.sin(phase*1.65));
        for(let j=-6;j<=6;j++)for(let k=-12;k<=12;k++){
          const i=(y+j)*W+x+k;
          const a=bell(j/3.3)*bell((k-3*Math.sin(phase))/r)*strength;
          d[i]=Math.min(1.8,d[i]+a);
          u[i]+=a*.48*Math.sin(t*4+x);v[i]-=a*.86;
        }
      }
      for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){
        const i=x+y*W,X=x-u[i],Y=y-v[i];
        D[i]=sample(d,X,Y)*.986;
        U[i]=.977*sample(u,X,Y)+.023*(.27+.34*Math.sin(.083*y+1.48*t));
        V[i]=.977*sample(v,X,Y)-.018-.064*D[i];
      }
      for(let i=W+1;i<N-W-1;i++)curl[i]=.5*(V[i+1]-V[i-1]-U[i+W]+U[i-W]);
      const abs=Math.abs;
      for(let i=W+1;i<N-W-1;i++){
        const x=abs(curl[i+1])-abs(curl[i-1]),y=abs(curl[i+W])-abs(curl[i-W]);
        const spin=.16*curl[i]/(.001+Math.sqrt(x*x+y*y));
        U[i]+=spin*y;V[i]-=spin*x;
      }
      for(let i=W+1;i<N-W-1;i++)div[i]=.5*(U[i+1]-U[i-1]+V[i+W]-V[i-W]);
      p.fill(0);
      for(let n=0;n<6;n++)for(let i=W+1;i<N-W-1;i++)
        p[i]=(p[i-1]+p[i+1]+p[i-W]+p[i+W]-div[i])*.25;
      for(let i=W+1;i<N-W-1;i++){
        u[i]=Math.max(-1.5,Math.min(1.5,U[i]-.5*(p[i+1]-p[i-1])));
        v[i]=Math.max(-2.1,Math.min(.55,V[i]-.5*(p[i+W]-p[i-W])));
      }
      [d,D]=[D,d];
    }
    let lastTime,elapsed=0;
    return t=>{
      if(lastTime===undefined){
        for(let i=-46;i<0;i++)advance(t+i/32);
        lastTime=t;
      }
      elapsed+=t-lastTime;lastTime=t;
      while(elapsed>=1/32){advance(t-elapsed);elapsed-=1/32}
      for(let i=0;i<N;i++)image.data[4*i+3]=mask[i]*Math.min(67,56*d[i]);
      paint.putImageData(image,0,0);
      ctx.clearRect(0,0,w,h);
      ctx.drawImage(layer,left+.45*width,top+.078*height,width*.37,height*.507);
    };
  }

  function vapor(ctx,box,mobile){
    if(!texture)texture=makeNoise();
    const {w,h,left,top,width,height}=box;
    const factor=Math.min(.55,460/Math.max(w,h));
    const W=ctx.canvas.width=Math.round(w*factor),H=ctx.canvas.height=Math.round(h*factor);
    const pixels=ctx.createImageData(W,H),rgba=pixels.data;
    const samples=[];
    for(let j=0;j<H;j++){
      const y=(j/H*h-top)/height;
      for(let i=0;i<W;i++){
        const x=(i/W*w-left)/width;
        let alpha=0;
          // Drifting chill pools on the ice and slips along the two sides of the glass.
          const foot=mobile?.897:.91, base=mobile?.50:.63;
          const axis=base+(foot-y)*(mobile?.435:.193);
          const side=(x-axis)/(mobile?.162:.104);
          const low=bell((y-foot)/.092)*bell((x-base)/(mobile?.64:.382));
          const edge=bell((Math.abs(side)-1.28)/.68)*bell((y-(mobile?.70:.61))/(mobile?.18:.32));
          const trail=bell((y-(mobile?.78:.755))/.102)*bell((x-(mobile?.25:.44))/(mobile?.33:.20));
          const label=1-.97*bell(side*1.08)*bell((y-(mobile?.73:.67))/.19);
          alpha=(.78*low+.46*edge+.4*trail)*label*fade((1-y)*22)*fade((x-.09)*6);
        if(alpha<.004)continue;
        const k=4*(i+j*W);
        rgba[k]=193; rgba[k+1]=244; rgba[k+2]=252;
        samples.push(k,x*width/height*900,y*900,alpha);
      }
    }
    const pts=new Float32Array(samples);
    return t=>{
      for(let p=0;p<pts.length;p+=4){
        const x=pts[p+1],y=pts[p+2];
        let value;
          const a=x*.8+49*t,b=y*1.61-25*t;
          const curl=noise(a*.78+33,b*.62+48*t);
          const n=noise(a+28*curl,b+curl*52)+.45*noise(a*1.62-33*t,b*1.4+29*curl);
          value=fade(.52+.49*n)*.62;
        rgba[pts[p]+3]=255*pts[p+3]*value;
      }
      ctx.putImageData(pixels,0,0);
    };
  }

  // A dark refracted rim, bright lower arc and a tiny specular highlight.
  function bubbleStamp(){
    const stamp=document.createElement('canvas');
    stamp.width=stamp.height=64;
    const c=stamp.getContext('2d');
    const g=c.createRadialGradient(31,29,5,32,32,30);
    g.addColorStop(0,'rgba(255,226,132,.06)');
    g.addColorStop(.63,'rgba(221,143,3,.22)');
    g.addColorStop(.88,'rgba(88,48,0,.86)');
    g.addColorStop(1,'rgba(255,243,154,.05)');
    c.fillStyle=g;c.fillRect(0,0,64,64);
    c.strokeStyle='#fff3a1';c.lineWidth=5;c.beginPath();c.arc(32,32,26,.28,2.7);c.stroke();
    c.fillStyle='#fffde6';c.beginPath();c.ellipse(24,17,9,5,-.45,0,Math.PI*2);c.fill();
    return stamp;
  }
  function carbonation(ctx,box){
    const {w,h,left,top,width,height}=box;
    const dpr=Math.min(2,devicePixelRatio,2048/Math.max(w,h));
    ctx.canvas.width=Math.round(w*dpr);ctx.canvas.height=Math.round(h*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const stamp=bubbleStamp(), particles=[];
    for(let i=0;i<235;i++){
      const lane=i%17;
      const u=i<125?(lane+.5)/17+(Math.random()-.5)*.027:Math.random();
      const r=.0014+.006*Math.pow(Math.random(),3);
      particles.push({u,r,phase:Math.random(),speed:.11+19*r+Math.random()*.035,glint:.64+Math.random()*.36});
    }
    return t=>{
      ctx.clearRect(0,0,w,h);
      for(const {u,r,phase,speed,glint} of particles){
        const f=(phase+speed*t)%1;
        // Follow the tilted walls and stop below the sloping foam line.
        const y=1.02-f*(.483+.056*u);
        const x=.483+.367*u-(y-.52)*(.047+.055*u)+.0018*Math.sin(f*23+phase*32);
        const radius=Math.max(1.05,r*height*(.7+f*.58));
        ctx.globalAlpha=glint*fade(12*(1-f))*fade(f*16);
        ctx.drawImage(stamp,left+x*width-radius,top+y*height-radius,radius*2,radius*2);
      }
    };
  }
  function tick(now){
    if(!render||document.hidden||reduced.matches)return;
    const dt=now-last;
    if(dt>=(active.id==='label'?1000/55:1000/27)){
      clock+=Math.min(dt,90)/1000;
      render(clock);last=now;
    }
    frame=requestAnimationFrame(tick);
  }
  function refresh(){
    cancelAnimationFrame(frame);
    render=null;
    if(!active||document.hidden||reduced.matches)return;
    const {img,ctx}=scenes.get(active);
    if(!img.naturalWidth||!img.offsetWidth||!ctx)return;
    const box=photoBox(img);
    render=active.id==='label'?carbonation(ctx,box):active.id==='food'?steam(ctx,box):vapor(ctx,box,img.naturalHeight>img.naturalWidth);
    last=performance.now();render(clock);frame=requestAnimationFrame(tick);
  }
  function activate(page){
    active=page;
    if(!scenes.has(page)){
      const cover=page.querySelector('.cover'),img=cover.querySelector('img');
      const layer=document.createElement('canvas');
      layer.setAttribute('aria-hidden','true');
      cover.append(layer);
      scenes.set(page,{img,ctx:layer.getContext('2d')});
      img.addEventListener('load',()=>{if(active===page)refresh()});
    }
    refresh();
  }
  let resize;
  window.addEventListener('resize',()=>{clearTimeout(resize);resize=setTimeout(refresh,100)});
  document.addEventListener('visibilitychange',refresh);
  reduced.addEventListener('change',refresh);
  return {activate};
})();
