"""A height field, a skin and an outline for each place, for the models you can turn.
usage: python terrain.py WORK_DIR PUBLIC_DIR [names...]"""
import sys, os, re, json, struct, math
import numpy as np
from concurrent.futures import ThreadPoolExecutor, ProcessPoolExecutor
from PIL import Image, ImageDraw
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import georef, tiles
S=None; POOL=None
SLAB=set('kiribati micronesia samoa solomon-islands fiji us-hawaii comoros cabo-verde bahamas marshall-islands seychelles tuvalu maldives palau saint-vincent-and-the-grenadines sao-tome-and-principe vanuatu dominica malta nauru saint-kitts-and-nevis saint-lucia tonga antigua-and-barbuda barbados grenada mauritius'.split())
GOLAN=[[35.62,33.25],[35.66,33.28],[35.78,33.33],[35.82,33.32],[35.84,33.1],[35.89,32.94],[35.84,32.86],[35.75,32.74],[35.65,32.69],[35.65,32.85],[35.62,33.0],[35.62,33.25]]
MEND=set('andorra liechtenstein luxembourg san-marino israel palestine'.split())
def north_of(r,la):
    out=[]
    for a,b in zip(r,r[1:]+r[:1]):
        if a[1]>=la: out.append(a)
        if (a[1]>=la)!=(b[1]>=la): t=(la-a[1])/(b[1]-a[1]); out.append([a[0]+t*(b[0]-a[0]),la])
    return out+out[:1]
def fix_borders(p,cs):
    """The book draws Crimea as Ukrainian and the Golan Heights as Syrian."""
    crimea=lambda q: 32.4<np.mean(np.array(q[0])[:,0])<36.7 and 44.3<np.mean(np.array(q[0])[:,1])<46.2
    if p['key']=='russia': p['polys']=[q for q in p['polys'] if not crimea(q)]
    if p['key']=='ukraine' and not any(crimea(q) for q in p['polys']): p['polys']=p['polys']+[q for q in cs['russia'] if crimea(q)]
    if p['key']=='syria': p['polys']=p['polys']+[[GOLAN]]
    if p['key']=='kazakhstan': p['polys']=[[q[0]] for q in p['polys']]     # Baikonur is leased, not a hole
    if p['key']=='morocco': p['polys']=[[c] for q in p['polys'] for c in [north_of(q[0],27.667)] if len(c)>3]
    for k,more in dict(somalia=['somaliland'],cyprus=['n cyprus','cyprus un buffer zone'],kazakhstan=['baikonur']).items():
        if p['key']==k: p['polys']=p['polys']+[q for m in more for q in cs.get(m,[])]
def simplify(P,tol):
    if len(P)<5: return P
    keep=np.zeros(len(P),bool); keep[0]=keep[-1]=True; far=int(np.argmax(np.hypot(*(P-P[0]).T))); keep[far]=True; st=[(0,far),(far,len(P)-1)]
    while st:
        a,b=st.pop()
        if b<=a+1: continue
        d=P[b]-P[a]; L=np.hypot(*d); q=P[a+1:b]-P[a]; e=np.abs(q[:,0]*d[1]-q[:,1]*d[0])/L if L>1e-12 else np.hypot(*q.T); i=int(np.argmax(e))
        if e[i]>tol: keep[a+1+i]=True; st+=[(a,a+1+i),(a+1+i,b)]
    return P[keep]
def area(P): return abs(np.sum(P[:-1,0]*P[1:,1]-P[1:,0]*P[:-1,1]))/2
def mend(im,m,km,k):
    """Border data is coarse for small countries. Where the book's own colours disagree near the edge, believe the book."""
    from scipy import ndimage as nd
    a=np.asarray(im).astype(int); M=np.asarray(m)>127; ch=nd.uniform_filter((a.max(-1)-a.min(-1)).astype(float),5); warm=(a[...,0]>=a[...,2]-4)
    n=max(3,round(max(im.size)*.03)); band=M&~nd.binary_erosion(M,iterations=n,border_value=1); grey=(ch<36)&warm; e=(grey&band).sum()/max(1,band.sum())
    if k not in MEND: return m,e,None
    n=round(max(im.size)*(.34 if k=='san-marino' else .16 if km<60 else .05)); core=nd.binary_erosion(M,iterations=n,border_value=0); reach=nd.binary_dilation(M,iterations=n)
    good=(ch>44)&(a[...,0]>a[...,2]-10); new=core|(reach&good); new=nd.binary_opening(new,iterations=2); lab,nl=nd.label(new)
    if nl>1: sz=nd.sum(new,lab,range(1,nl+1)); new=np.isin(lab,[i+1 for i,v in enumerate(sz) if v>sz.max()*.01])
    new=nd.binary_fill_holes(nd.binary_closing(new,iterations=4)); f=nd.gaussian_filter(new.astype(float),2.2)
    import contourpy; P=np.pad(f,1); cs=contourpy.contour_generator(z=P,line_type='Separate').lines(.5)
    rings=[(np.clip((c-1)/[f.shape[1]-1,f.shape[0]-1],0,1),False) for c in cs if len(c)>20]
    return Image.fromarray((np.clip((f-.5)*3+.5,0,1)*255).astype('u1')),e,rings
def one(a):
    global S,POOL
    p,pic,work,out=a; POOL=POOL or ThreadPoolExecutor(8); g=georef.best_fit(p); k=p['key']
    if not g: return k,None
    box=p['map']['box']; W,H=box[2]-box[0],box[3]-box[1]; rings=[]
    for q in p['polys']:
        for i,r in enumerate(q):
            r=np.array(r,float); x,y=g['proj'].fwd(r[:,0],r[:,1]); px,py=g['to'](x,y); R=np.stack([px-box[0],py-box[1]],-1); rings.append((R,i>0))
    inside=[(R,h) for R,h in rings if R[:,0].max()>0 and R[:,1].max()>0 and R[:,0].min()<W and R[:,1].min()<H]
    if not inside: return k,None
    tot=sum(area(R) for R,h in inside if not h); big=[R for R,h in inside if not h and area(R)>tot*.0004]
    x0=max(0,min(R[:,0].min() for R in big)); x1=min(W,max(R[:,0].max() for R in big)); y0=max(0,min(R[:,1].min() for R in big)); y1=min(H,max(R[:,1].max() for R in big))
    # Islands with their sea drained away are cut as a block, as in the book
    slab=k in SLAB
    pad=(.10 if slab else .34 if k=='san-marino' else .10 if k in MEND and tot/W/H>.02 and k not in('israel','palestine') else .012)*max(x1-x0,y1-y0); x0,x1,y0,y1=max(0,x0-pad),min(W,x1+pad),max(0,y0-pad),min(H,y1+pad); w,h=x1-x0,y1-y0; L=max(w,h); N=min(420,round(math.sqrt(50000/(w*h/L/L))))
    gw,gh=max(24,round(N*w/L)),max(24,round(N*h/L)); X,Y=np.meshgrid(x0+box[0]+(np.arange(gw)+.0)/(gw-1)*w,y0+box[1]+np.arange(gh)/(gh-1)*h)
    lon,lat=g['proj'].inv(*g['back'](X,Y)); a0=g['back'](x0+box[0],(y0+y1)/2+box[1]); a1=g['back'](x1+box[0],(y0+y1)/2+box[1]); km=float(np.hypot(a1[0]-a0[0],a1[1]-a0[1]))
    z,zoom,n=tiles.sample(lon,lat,km*1000/gw,POOL)
    norm=lambda R: np.stack([(R[:,0]-x0)/w,(R[:,1]-y0)/h],-1)
    # skin: the book's own map, cut to the coast and border
    edge,mended=0,None; src=f'{work}/base/{k}.webp'
    if os.path.exists(src): im=Image.open(src).convert('RGB')
    else: im=Image.open(f'{work}/redrawn/{k}.webp').convert('RGB')
    sx,sy=im.width/W,im.height/H; im=im.crop((round(x0*sx),round(y0*sy),round(x1*sx),round(y1*sy))); t=1024/max(im.size)
    if t<1: im=im.resize((round(im.width*t),round(im.height*t)),Image.LANCZOS)
    if not slab:
        ss=3; m=Image.new('L',(im.width*ss,im.height*ss),0); d=ImageDraw.Draw(m)
        for hole in(False,True):
            for R,hh in inside:
                if hh==hole and len(R)>3: d.polygon([tuple(q) for q in norm(R)*[m.width,m.height]],fill=0 if hole else 255)
        m=m.resize(im.size,Image.LANCZOS); m,edge,mended=mend(im,m,km,k); im.putalpha(m)
    os.makedirs(f'{out}/skin',exist_ok=True); os.makedirs(f'{out}/relief',exist_ok=True); im.save(f'{out}/skin/{k}.webp',quality=78,method=4)
    outl=[]
    if mended is not None: inside=[(q*[w,h]+[x0,y0],hh) for q,hh in mended]
    if slab: outl=[np.array([[0,0],[1,0],[1,1],[0,1],[0,0]],float)]
    else:
        asp=np.array([w/L,h/L])
        for R,hh in inside:
            Q=norm(R); 
            if area(Q*asp)<2.5e-5: continue
            Q=simplify(Q*asp,.0012)/asp
            if len(Q)>=4: outl.append(np.clip(Q,0,1))
        outl.sort(key=lambda Q:-area(Q))
    lo,hi=float(z.min()),float(z.max())
    if not slab:
        m=np.asarray(im.getchannel('A').resize((gw,gh)))>60; 
        if m.any(): lo,hi=float(z[m].min()),float(z[m].max())
        z=np.clip(z,min(lo,-30)-5,None)
    step=max((float(z.max())-float(z.min()))/4000,.05); q=np.round((z-z.min())/step).astype(np.int32); d=q.copy(); d[:,1:]-=q[:,:-1]; d[1:,0]-=q[:-1,0]
    with open(f'{out}/relief/{k}.bin','wb') as f:
        f.write(struct.pack('<HHffH',gw,gh,float(z.min()),step,len(outl))); f.write(struct.pack(f'<{len(outl)}H',*[len(o) for o in outl]))
        for o in outl: f.write(np.round(o*65535).astype('<u2').tobytes())
        if f.tell()%2: f.write(b'\0')
        f.write(d.astype('<i2').tobytes())
    m=re.search(r'×(\d+(?:\.\d+)?)',p.get('modelCaption') or ''); pins=[]
    for px,py in p.get('pins') or []:
        lo_,la_=g['proj'].inv(*g['back'](px*W+box[0],py*H+box[1])); pins.append([round(float(lo_),3),round(float(la_),3)])
    pinm=[[round((px*W-x0)/w,4),round((py*H-y0)/h,4)] for px,py in p.get('pins') or []]
    tags=[]
    for l in p['labels']:
        if l['k'] in('capital','peak1'):
            b=l['b']; c=min(p['dots'],key=lambda d:np.hypot(max(b[0]-d[0],0,d[0]-b[2]),max(b[1]-d[1],0,d[1]-b[3])),default=None)
            if c is not None: tags.append([l['t'],round((c[0]-box[0]-x0)/w,4),round((c[1]-box[1]-y0)/h,4),l['k']])
    clon,clat=g['proj'].inv(*g['back'](x0+box[0]+w/2,y0+box[1]+h/2))
    return k,dict(w=round(w/L,4),h=round(h/L,4),km=round(km,2),lo=round(lo),hi=round(hi),times=float(m[1]) if m else None,slab=bool(slab),pins=pinm,at=pins,tags=tags,center=[round(float(clon),3),round(float(clat),3)],edge=round(float(edge),2),mended=mended is not None,zoom=zoom,tiles=n,kb=round(os.path.getsize(f'{out}/relief/{k}.bin')/1024))
def safe(a):
    try: return one(a)
    except Exception as e:
        import traceback; print(a[0]['key'],traceback.format_exc()[-600:],file=sys.stderr); return a[0]['key'],None
if __name__=='__main__':
    work,out=sys.argv[1:3]; only=set(sys.argv[3:]); P,cs=georef.load(work); pics=json.load(open(work+'/raw/pictures.json'))
    for p in P: fix_borders(p,cs)
    J=[(p,pics[p['key']],work,out) for p in P if not only or p['name'] in only]
    with ProcessPoolExecutor(6) as ex: res=dict(ex.map(safe,J,chunksize=1))
    old=json.load(open(work+'/raw/relief.json')) if only and os.path.exists(work+'/raw/relief.json') else {}
    old.update(res); json.dump(old,open(work+'/raw/relief.json','w')); print(len(res),[k for k,v in res.items() if not v]); 
    if only: print({k:{a:b for a,b in v.items() if a not in('pins','at')} for k,v in res.items() if v})
