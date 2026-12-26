// Borders for the globe, as short line segments. usage: node lines.mjs PUBLIC_DIR
import fs from 'node:fs'; import {createRequire} from 'node:module';
const require=createRequire(import.meta.url), out=process.argv[2];
const topo=require('world-atlas/countries-50m.json'), us=require('us-atlas/states-10m.json');
const arcs=t=>{const {scale:[kx,ky],translate:[dx,dy]}=t.transform; return t.arcs.map(a=>{let x=0,y=0; return a.map(p=>[(x+=p[0])*kx+dx,(y+=p[1])*ky+dy])})};
function shared(t,obj,owner,min=0){ const A=arcs(t), use=new Map();
  for(const g of obj.geometries){ const polys=g.type==='Polygon'?[g.arcs]:g.type==='MultiPolygon'?g.arcs:[];
    for(const q of polys){ const own=owner(g,q,A); for(const r of q) for(const i of r){ const k=i<0?~i:i; (use.get(k)||use.set(k,new Set()).get(k)).add(own) } } }
  return [...use].filter(([,s])=>s.size>1).map(([k])=>A[k]) }
const mid=(q,A)=>{const p=q[0].flatMap(i=>A[i<0?~i:i]); return [p.reduce((s,a)=>s+a[0],0)/p.length,p.reduce((s,a)=>s+a[1],0)/p.length]};
const same={'Somaliland':'Somalia','N. Cyprus':'Cyprus'};
let L=shared(topo,topo.objects.countries,(g,q,A)=>{const n=g.properties.name,[x,y]=mid(q,A); if(n==='Russia'&&x>32.4&&x<36.7&&y>44.3&&y<46.2) return 'Ukraine'; return same[n]||n});
// The Golan Heights are drawn as Syrian, as in the book
const inGolan=([x,y])=>x>35.66&&x<36.1&&y>32.72&&y<33.3; L=L.flatMap(l=>{const o=[];let c=[];for(const p of l){if(inGolan(p)){if(c.length>1)o.push(c);c=[]}else c.push(p)} if(c.length>1)o.push(c); return o}); L.push([[35.65,32.69],[35.65,32.85],[35.62,33.0],[35.62,33.25]]);
function simp(P,t){ if(P.length<3)return P; let m=0,i=0;const [a,b]=[P[0],P.at(-1)],L=Math.hypot(b[0]-a[0],b[1]-a[1]); for(let j=1;j<P.length-1;j++){const e=L<1e-9?Math.hypot(P[j][0]-a[0],P[j][1]-a[1]):Math.abs((P[j][0]-a[0])*(b[1]-a[1])-(P[j][1]-a[1])*(b[0]-a[0]))/L; if(e>m){m=e;i=j}} return m>t?[...simp(P.slice(0,i+1),t).slice(0,-1),...simp(P.slice(i),t)]:[a,b] }
function dense(P){const o=[P[0]];for(let i=1;i<P.length;i++){const a=P[i-1],b=P[i],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/2.5);for(let k=1;k<=n;k++)o.push([a[0]+(b[0]-a[0])*k/n,a[1]+(b[1]-a[1])*k/n])}return o}
function write(name,lines){ const flat=[]; let n=0; for(const l of lines){const P=dense(simp(l,.02)); n+=P.length; flat.push(P)} const b=Buffer.alloc(2+flat.length*2+n*4); let o=0; b.writeUInt16LE(flat.length,o);o+=2; for(const P of flat){b.writeUInt16LE(P.length,o);o+=2} for(const P of flat)for(const [x,y] of P){b.writeInt16LE(Math.round(Math.max(-180,Math.min(180,x))*182),o);b.writeInt16LE(Math.round(y*182),o+2);o+=4} fs.writeFileSync(`${out}/${name}`,b); console.log(name,flat.length,'lines',n,'points',b.length>>10,'KB') }
write('borders.bin',L); write('state-lines.bin',shared(us,us.objects.states,g=>g.properties.name));
