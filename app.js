const $ = q => document.querySelector(q);
const pages = [...document.querySelectorAll(".page")];
const links = [...document.querySelectorAll("nav a")];
const languages = [...document.querySelectorAll(".languages button")];
const clips = pages.map(page=>page.querySelector("audio"));
const header = $("header");
let current=0, english=false, playing=null, start=null;
const menu = $(".menu");
function showMenu(open) {
  header.classList.toggle("open", open);
  menu.setAttribute("aria-expanded",String(open));
  menu.setAttribute("aria-label",english?(open?"Close menu":"Open menu"):(open?"关闭导航":"打开导航"));
}
menu.onclick=()=>showMenu(!header.classList.contains("open"));
document.addEventListener("click", e=>{if(!e.target.closest("header")) showMenu(false)});
function stopSound(){
  if(!playing)return;
  playing.pause();
  playing.currentTime=0;
  playing=null;
}
// Play during the originating click, touchend or key event, without waiting for the fade.
function playScene(index){
  stopSound();
  if(document.hidden)return;
  const clip=clips[index];
  playing=clip;
  clip.play().catch(()=>{
    // If playback is restricted, leave navigation usable and retry only on a new switch.
    if(playing===clip && clip.paused)playing=null;
  });
}
function show(idx,initial=false){
  showMenu(false);
  const next=(idx+pages.length)%pages.length;
  if(!initial && current===next)return;
  current=next;
  if(!initial)playScene(current);
  pages.forEach((p,i)=>{
    p.classList.toggle("active",i===current);
    p.inert=i!==current;
    if(i===current) links[i].setAttribute("aria-current","page");
    else links[i].removeAttribute("aria-current");
  });
  sceneEffects.activate(pages[current]);
  $(".rail div").style.transform="translateX("+current*100+"%)";
  $(".counter b").textContent="0"+(current+1);
}
function fromURL(initial=false){
  show(Math.max(0,pages.findIndex(p=>"#"+p.id===location.hash)),initial);
}
function go(i){
  show(i);
  history.replaceState(null,"","#"+pages[current].id);
}
window.addEventListener("hashchange",()=>fromURL());
document.querySelectorAll('a[href^="#"]').forEach(a=>a.onclick=e=>{
  if(e.metaKey||e.ctrlKey||e.shiftKey)return;
  e.preventDefault(); go(pages.findIndex(p=>a.hash==="#"+p.id));
});
$(".next").onclick=()=>go(current+1);
$(".prev").onclick=()=>go(current-1);
document.addEventListener("keydown",e=>{
  if(e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==="ArrowRight") go(current+1);
  if(e.key==="ArrowLeft") go(current-1);
  if(e.key==="Escape"){showMenu(false);stopSound()}
});
document.addEventListener("touchstart",e=>{start=e.touches.length===1?e.touches[0]:null},{passive:true});
document.addEventListener("touchcancel",()=>{start=null});
document.addEventListener("touchend",e=>{
  if(!start||header.classList.contains("open"))return;
  const dx=e.changedTouches[0].clientX-start.clientX, dy=e.changedTouches[0].clientY-start.clientY;
  if(Math.abs(dx)>48 && Math.abs(dx)>Math.abs(dy)*1.3)go(current+(dx<0?1:-1));
  start=null;
},{passive:true});
document.addEventListener("visibilitychange",()=>{if(document.hidden)stopSound()});
const translations = [...document.querySelectorAll("[data-en]")];
translations.forEach(el=>el.dataset.zh=el.textContent);
languages.forEach((b,i)=>b.onclick=()=>{
  english=i===1;
  document.documentElement.lang=b.lang;
  document.title = english?"9DU.BEER — Ice cold. Just right.":"9DU.BEER — 冰爽刚刚好";
  languages.forEach(el=>el.setAttribute("aria-pressed",String(el===b)));
  translations.forEach(el=>el.textContent=english?el.dataset.en:el.dataset.zh);
  $("nav").setAttribute("aria-label",english?"Main navigation":"主导航");
  $(".next").setAttribute("aria-label",english?"Next slide":"下一屏");
  $(".prev").setAttribute("aria-label",english?"Previous slide":"上一屏");
  showMenu(false);
});
fromURL(true);
