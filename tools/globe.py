"""The globe: the book's world map unwrapped, sharpened with real relief, plus a grid that knows which country every point belongs to.
usage: python globe.py WORK_DIR PUBLIC_DIR"""
import sys, os, json, struct, math, unicodedata, re
import numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw
from scipy import ndimage as nd
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import georef, tiles, terrain
work,out=sys.argv[1:3]; W,H=8192,4096
A1,A2,A3,A4,M=1.340264,-.081106,.000893,.003796,math.sqrt(3)/2
def ee(l,p):
    t=np.arcsin(M*np.sin(p)); t2=t*t; t6=t2**3; return l*np.cos(t)/(M*(A1+3*A2*t2+t6*(7*A3+9*A4*t2))), t*(A1+A2*t2+t6*(A3+A4*t2))
P,cs=georef.load(work)
for p in P: terrain.fix_borders(p,cs)
countries=[p for p in P if p['kind']=='country']; states=[p for p in P if p['kind']=='state']
def draw(items,w,h):
    m=Image.new('L',(w,h),0); d=ImageDraw.Draw(m)
    for v,polys in items:
        for q in polys:
            o=np.array(q[0],float); 
            if len(o)<3: continue
            wrap=np.ptp(o[:,0])>300 and o[:,1].min()>-60     # rings that cross the date line (Fiji)
            if wrap: o[:,0]=np.where(o[:,0]<0,o[:,0]+360,o[:,0])
            for sh in ((0,-360) if wrap else (0,)): d.polygon([((x+sh+180)/360*w-.5,(90-y)/180*h-.5) for x,y in o],fill=v)
    return m
area=lambda polys: sum(terrain.area(np.array(q[0],float)) for q in polys)
if __name__=='__main__':
    # who owns every point. Large first, so that enclaves such as Lesotho land on top
    terr=[k for k in cs if k not in {georef_k for georef_k in []}]
    names={re.sub(r'^the ','',unicodedata.normalize('NFKD',p['name'].replace('’','')).encode('ascii','ignore').decode().lower()) for p in countries}
    skip={'somaliland','n cyprus','cyprus un buffer zone','baikonur','saint vin and gren','saint vincent and the grenadines','siachen glacier','dhekelia','akrotiri'}
    extra=sorted([k for k in cs if k not in names and k not in skip and k!='antarctica'],key=lambda k:-area(cs[k]))[:40]
    cs['western sahara']=cs.get('western sahara',[])+[q for q in json.load(open(work+'/geo/shapes.json'))['countries'] if q['key']=='morocco'][0]['polys']
    items=sorted([(i+1,p['polys']) for i,p in enumerate(countries)],key=lambda t:-area(t[1]))
    lay=[(len(countries)+1+i,cs[k]) for i,k in enumerate(extra)]; items=sorted(lay+items,key=lambda t:-area(t[1])); ws=[t for t in items if t[0]==len(countries)+1+extra.index('western sahara')][0]; items.remove(ws); items.insert(0,ws)
    syr=next(i+1 for i,p in enumerate(countries) if p['key']=='syria'); items.append((syr,[[terrain.GOLAN]]))
    rle=lambda a: b''.join(encode(r) for r in a)
    def encode(r):
        cut=np.flatnonzero(np.diff(r))+1; st=np.concatenate([[0],cut]); en=np.concatenate([cut,[len(r)]]); o=struct.pack('<H',len(st)); return o+b''.join(struct.pack('<BH',int(r[a]),int(b-a)) for a,b in zip(st,en))
    who=np.asarray(draw(items,4096,2048)); open(out+'/who.bin','wb').write(rle(who))
    us=np.asarray(draw([(i+1,p['polys']) for i,p in enumerate(states)],4096,2048)); open(out+'/states.bin','wb').write(rle(us))
    meta={'countries':[p['key'] for p in countries],'territories':extra,'states':[p['key'] for p in states]}
    def over(r): # land that crosses the date line (Russia, Fiji) is joined up before it is measured
        r=np.array(r,float); 
        if np.ptp(r[:,0])>300: r[:,0]=np.where(r[:,0]<0,r[:,0]+360,r[:,0])
        return r
    def spot(p):
        q=max(p['polys'],key=lambda q:terrain.area(over(q[0]))); a=over(q[0]); c=georef.center_of([[a]+list(q[1:])]); x,y=a[:-1,0]*math.cos(math.radians(c[1])),a[:-1,1]; X,Y=a[1:,0]*math.cos(math.radians(c[1])),a[1:,1]; cr=x*Y-X*y; A=cr.sum()/2
        if abs(A)<1e-6: return [round(float(c[0]),3),round(float(c[1]),3),.02]
        cx,cy=((x+X)*cr).sum()/(6*A)/math.cos(math.radians(c[1])),((y+Y)*cr).sum()/(6*A); al=np.concatenate([over(q[0]) for q in p['polys'] if terrain.area(over(q[0]))>terrain.area(a)*.02]); lo=al[:,0].copy()
        if np.ptp(lo)>180: lo=np.where(lo<0,lo+360,lo)
        r=max(np.ptp(lo)*math.cos(math.radians(cy)),np.ptp(al[:,1]))/2; return [round((cx+180)%360-180,2),round(cy,2),round(float(r),2)]
    meta['spots']={p['key']:spot(p) for p in P}; json.dump(meta,open(work+'/raw/globe.json','w'))
    print('who',os.path.getsize(out+'/who.bin')//1024,'KB states',os.path.getsize(out+'/states.bin')//1024,'KB',extra[:12])
    # relief
    pool=ThreadPoolExecutor(48); z=5; n=1<<z; kept=work+'/geo/z5.npy'; keys=[(z,x,y) for y in range(n) for x in range(n)]; big=np.zeros((n*256,n*256),np.float32)
    if os.path.exists(kept): big=np.load(kept); keys=[]
    for (zz,x,y),t in zip(keys,pool.map(lambda k:tiles.get(*k),keys)): big[y*256:y*256+256,x*256:x*256+256]=t
    la=90-(np.arange(H)+.5)/H*180; s=np.sin(np.radians(np.clip(la,-85.05,85.05))); my=(.5-np.log((1+s)/(1-s))/(4*np.pi))*n*256-.5
    ht=np.stack([(lambda y0,f: big[max(y0,0)]*(1-f)+big[min(y0+1,n*256-1)]*f)(int(math.floor(v)),v-math.floor(v)) for v in my]); del big; print('relief',ht.shape,ht.min(),ht.max())
    # colour, in two layers so that the coast can be redrawn sharp
    cm,sx,sy,cx,cy=json.load(open(work+'/geo/worldfit.json')); src=np.asarray(Image.open(work+'/geo/world.png').convert('RGB'),np.float32)
    w2,h2=W//2,H//2; lo=np.radians(((np.arange(w2)+.5)/w2*360-180-cm+540)%360-180); LA=np.radians(90-(np.arange(h2)+.5)/h2*180); X,Y=ee(lo[None,:]*np.ones((h2,1)),LA[:,None]*np.ones((1,w2))); X=np.clip(cx+X*sx,1,src.shape[1]-2); Y=np.clip(cy-Y*sy,259,1662)
    col=np.stack([nd.map_coordinates(src[...,i],[Y,X],order=1) for i in range(3)],-1); del X,Y
    alll=[(255,q) for q in [[r] for polys in cs.values() for r in polys]]; land=np.asarray(draw(alll,W,H).resize((W,H)),np.float32)/255; land=nd.gaussian_filter(land,.7,mode=['nearest','wrap']); l2=land[::2,::2]>.5
    ln=Image.new('L',(w2,h2),0); d=ImageDraw.Draw(ln)
    for polys in cs.values():
        for q in polys:
            pts=[((x+180)/360*w2-.5,(90-y)/180*h2-.5) for x,y in q[0]]; d.line(pts+pts[:1],fill=255,width=5) if np.ptp([a[0] for a in pts])<w2*.8 else None
    line=np.asarray(ln)>0; thin=line.copy(); near=nd.binary_dilation(line,iterations=7); lum=col.min(-1); base=nd.percentile_filter(lum[::2,::2],35,size=13,mode='nearest'); base=nd.zoom(base,2,order=1)
    line|=nd.binary_dilation(near&(lum>base+9)&(base<205)&(np.abs(np.degrees(LA))[:,None]<70),iterations=2); e=int((cm-180+180)%360/360*w2); line[:,max(e-6,0):e+7]=True; thin[:,max(e-6,0):e+7]=True; far=np.abs(np.degrees(LA))>84; print('edge column',e,'border pixels',round(float(line.mean()),3)); blue=col[...,2]>np.maximum(col[...,0],col[...,1])+6
    def spread(good,rest):
        o=np.zeros_like(col); acc=np.zeros(col.shape[:2],np.float32)
        for sg in(1.2,3,8,24,70):
            k=nd.gaussian_filter(good.astype(np.float32),sg,mode=['nearest','wrap']); c=np.stack([nd.gaussian_filter(col[...,i]*good,sg,mode=['nearest','wrap']) for i in range(3)],-1); w=np.clip(k*(3 if sg<10 else 40),0,1)*(1-acc); o+=c/np.maximum(k,1e-4)[...,None]*w[...,None]; acc+=w
        return o+np.array(rest,np.float32)*(1-acc[...,None]),acc
    core=nd.binary_erosion(l2,iterations=1); gl=core&~line&~blue; gs=~l2&~nd.binary_dilation(l2,iterations=2)&~thin
    L,_=spread(gl,(150,165,96)); Q,_=spread(gs,(44,104,150)); L=np.where((gl&~nd.binary_dilation(line))[...,None],col,L); Q=np.where(gs[...,None],col,Q)
    for A in (L,Q):
        t=np.clip((np.abs(np.degrees(LA))-82)/2.5,0,1)[:,None,None]; A[:]=A*(1-t)+nd.gaussian_filter1d(A,60,axis=1,mode='wrap').mean(1,keepdims=True)*t
    up=lambda a: np.stack([nd.zoom(a[...,i],2,order=1) for i in range(3)],-1)
    cell=40075016/W; cosl=np.maximum(np.cos(np.radians(la)),.15)[:,None]
    def shade(h,ex):
        gx=(np.roll(h,-1,1)-np.roll(h,1,1))/(2*cell*cosl)*ex; gy=np.gradient(h,axis=0)/cell*ex; return (1-.75*gx-.75*gy)/np.sqrt(1+gx*gx+gy*gy)
    sh=shade(np.where(land>.5,np.maximum(ht,0),0),9); det=np.clip(sh/np.maximum(nd.gaussian_filter(sh,5,mode=['nearest','wrap']),.2),.55,1.5)
    ss=shade(np.minimum(ht,0),5); dets=np.clip(ss/np.maximum(nd.gaussian_filter(ss,5,mode=['nearest','wrap']),.2),.75,1.25)
    t=np.clip((np.abs(la)-82)/2.5,0,1)[:,None]; det=det*(1-t)+t; dets=dets*(1-t)+t
    im=up(L)*det[...,None]*land[...,None]+up(Q)*dets[...,None]*(1-land[...,None]); im=np.clip(im,0,255).astype('u1'); I=Image.fromarray(im)
    I.save(out+'/earth-8k.webp',quality=74,method=4); I.resize((4096,2048),Image.LANCZOS).save(out+'/earth-4k.webp',quality=76,method=4); I.resize((1024,512),Image.LANCZOS).save(out+'/earth-1k.webp',quality=60,method=4); I.resize((2048,1024),Image.LANCZOS).save(work+'/pdf/earth.png'); I.crop((3900,900,5100,1700)).save(work+'/pdf/earthcrop.png')
    print({f:os.path.getsize(out+'/'+f)//1024 for f in os.listdir(out)})
