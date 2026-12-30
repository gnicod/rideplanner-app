// Bundle the chase-camera JPEGs and profile data in a portable offline gallery.
// node tools/grand-tour-review/race-days.mjs Race-days/20 Grand-rides/20 Race-days.html
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [, , folder, previous, destination] = process.argv
const json = path => JSON.parse(readFileSync(path, 'utf8'))
const jpeg = path => 'data:image/jpeg;base64,' + readFileSync(path).toString('base64')
const stages = Array.from({length:42},(_,i)=>{
  const id = String(i).padStart(2,'0')
  const {name,frames,raceLines,total,heights} = json(join(folder,id+'.json'))
  const old = json(join(previous,id+'.json'))
  const gates = raceLines.filter(l=>['sprint','checkpoint'].includes(l.kind))
  if (!gates.length || frames.length !== 2*gates.length+4) throw Error('Missing race views on '+name)
  if (Math.abs(old.frames[2].metres-frames.at(-2).metres)>.1) throw Error('Inconsistent comparison on '+name)
  const shots=frames.map((f,n)=>({ m:f.metres, src:jpeg(join(folder,id+'-'+n+'.jpg')) }))
  shots.push({m:old.frames[2].metres,src:jpeg(join(previous,id+'-2.jpg'))})
  return {name,gates,total,heights,shots}
})

writeFileSync(destination,`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Race days · Grand Tours 2027</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#f4f3e8;background:#101b1c;font:16px/1.45 system-ui,sans-serif}
main{width:min(96%,1540px);margin:2.5vh auto;padding-bottom:24px}
header,nav,section,footer{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
header{border-top:4px solid var(--leader);padding:19px 0 16px}
strong,small,figcaption{font-size:13px;font-weight:650;letter-spacing:.08em;text-transform:uppercase}
strong{color:var(--leader);margin-right:auto}nav{gap:4px;padding-top:8px;border-top:1px solid #435355}
button,select{cursor:pointer;background:#233637;color:#ecefe9;border:1px solid #435355;border-radius:6px;padding:.62em .95em;font:600 14px/1.24 system-ui}
button:hover,select:hover{border-color:var(--leader)}
button[aria-pressed=true]{color:#102120;background:var(--leader);border-color:var(--leader)}
nav button{flex:1;min-width:36px;font-variant-numeric:tabular-nums;padding:.72em .3em}
h1{font-size:clamp(23px,2.4vw,36px);line-height:1.13;font-weight:640;letter-spacing:-.04em;margin:.48em 0;flex:1}
small{color:var(--leader);display:block;margin:0 12px 0 0}
#bar{padding:10px 0}#modes{display:flex;gap:5px;flex-wrap:wrap}
#photos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
figure{margin:0}img{width:100%;display:block;border-radius:6px;aspect-ratio:16/9}
figcaption{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:12px 2px;color:#bdccc9}
svg{display:block;width:100%;height:auto;max-height:120px}
footer{justify-content:space-between;font-size:13px;color:#b6c8c0;margin-top:8px}
#info{font-size:16px;font-weight:650;color:var(--mark)}
@media(max-width:850px){#photos{grid-template-columns:1fr}#modes{width:100%}button{padding:.52em .7em;font-size:13px}nav button{min-width:29px}h1{margin:.16em 0}main{margin:8px auto}figcaption{font-size:11px;padding:6px 0}header{padding:10px 0}strong{width:100%}small{font-size:11px}}
</style>
<main><header><strong>Grand Tours 2027 &nbsp; / &nbsp; Race days</strong><button>Giro delle Terre</button><button>Tour des Régions</button></header>
<nav aria-label="Stage"></nav>
<section id="bar"><small id="day"></small><h1></h1><div id="modes"></div></section>
<div id="photos"></div><div id="profile"></div>
<footer><span id="info"></span><span>20 min · Rider camera · In-game locations · ← → change stage</span></footer>
</main>
<script>
const data=${JSON.stringify(stages).replaceAll('<','\\u003c')}
const $=q=>document.querySelector(q)
const km=d=>(d/1000).toFixed(2)+' km'
let index=3, view=0
function button(parent,label,selected,action){
  const b=document.createElement('button')
  b.textContent=label
  b.setAttribute('aria-pressed',String(selected))
  b.onclick=action
  $(parent).appendChild(b)
}
function render(){
  const s=data[index], giro=index<21, tt=s.gates[0].kind==='checkpoint', n=index%21
  const root=document.documentElement.style
  root.setProperty('--leader',giro?'#ffaacc':'#ffdc66')
  root.setProperty('--mark',tt?'#ffa990':giro?'#ff8bcb':'#90e4a4')
  document.querySelectorAll('header button').forEach((b,k)=>{
    b.setAttribute('aria-pressed',String(k===Math.floor(index/21)))
    b.onclick=()=>{index=n+21*k;view=0;render()}
  })
  $('nav').replaceChildren()
  for(let i=0;i<21;i++)button('nav',String(i+1).padStart(2,'0'),i===n,()=>{
    index=i+(giro?0:21)
    if(view>=0)view=0
    render()
  })
  $('#day').textContent='Stage '+(n+1)
  $('h1').textContent=s.name
  $('#modes').replaceChildren()
  const gate=tt?'Split':'Sprint'
  const modes=[...s.gates.map((g,i)=>[i,gate+(s.gates.length>1?' '+(i+1):'')]),[-1,'Landscape'],[-2,'Landmarks'],[-3,'Before / after']]
  for(const [v,label] of modes)button('#modes',label,v===view,()=>{view=v;render()})
  const base=s.shots.length-5
  const pair=view===-1?[base,base+1]:view===-2?[base+3,base+2]:view===-3?[base+4,base+2]:[2*view,2*view+1]
  const labels=view===-3?['Before','After']:view<0?['On the road','On the road']:['Approach',gate+' line']
  $('#photos').replaceChildren()
  pair.forEach((v,i)=>{
    const f=s.shots[v], figure=document.createElement('figure'), image=document.createElement('img'), cap=document.createElement('figcaption')
    image.alt=s.name+' · '+labels[i]+' · '+km(f.m)
    image.src=f.src
    cap.innerHTML='<span>'+labels[i]+'</span><span>'+(view<0?km(f.m):Math.round(s.gates[view].at-f.m)+' m to go')+'</span>'
    figure.append(image,cap)
    $('#photos').appendChild(figure)
  })
  const lo=Math.min(...s.heights), range=Math.max(60,Math.max(...s.heights)-lo)
  const pts=s.heights.map((h,i)=>(6+988*i/(s.heights.length-1))+','+(80-58*(h-lo)/range)).join(' ')
  const poles=s.gates.map((g,i)=>{
    const x=6+988*g.at/s.total
    return '<g transform="translate('+x+' 0)"><path d="M0 16V84" stroke="var(--mark)" stroke-width="2"/><circle cy="12" r="'+(view===i?9:6)+'" fill="var(--mark)"/></g>'
  }).join('')
  $('#profile').innerHTML='<svg viewBox="0 0 1000 88" aria-label="Stage elevation and race lines"><polygon fill="#3c5451" points="6,84 '+pts+' 994,84"/><polyline fill="none" stroke="#bccec2" stroke-width="2.5" points="'+pts+'"/>'+poles+'</svg>'
  $('#info').textContent=s.gates.map((g,i)=>gate+' '+km(g.at)).join('   ·   ')+'   /   Finish '+km(s.total)
}
document.addEventListener('keydown',e=>{
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
    index=(index+(e.key==='ArrowRight'?1:-1)+42)%42
    if(view>=0)view=0
    render()
  }
})
render()
</script></html>`)
