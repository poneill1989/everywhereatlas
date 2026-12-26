"""Cuba and Kansas lost their maps in the PDF. Draw the ground again from elevation, and put the book's own labels back on top.
usage: python redraw.py BOOK.pdf WORK_DIR PUBLIC_DIR"""
import sys, os, json
import numpy as np, pymupdf
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw, ImageFilter
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import georef, tiles, terrain
def shade(z,cell,ex):
    gy,gx=np.gradient(z*ex/cell); s=np.zeros_like(z)
    for az,w in((315,.6),(270,.2),(0,.2)):
        a=np.radians(360-az+90); alt=np.radians(45); sl=np.arctan(np.hypot(gx,gy)); asp=np.arctan2(gy,-gx); s+=w*(np.sin(alt)*np.cos(sl)+np.cos(alt)*np.sin(sl)*np.cos(a-asp))
    return s/np.sin(np.radians(45))
def ramp(z,st):
    v=np.array([a for a,_ in st],float); c=np.array([b for _,b in st],float); return np.stack([np.interp(z,v,c[:,i]) for i in range(3)],-1)
pdf,work,out=sys.argv[1:4]; P,cs=georef.load(work); pool=ThreadPoolExecutor(12); d=pymupdf.open(pdf)
hx=lambda h:[int(h[i:i+2],16) for i in(1,3,5)]
for p in P:
    if p['key'] not in('cuba','us-kansas'): continue
    g=georef.best_fit(p); b=p['map']['box']; W,H=b[2]-b[0],b[3]-b[1]; t=1500/max(W,H); w,h=round(W*t),round(H*t)
    X,Y=np.meshgrid(b[0]+(np.arange(w)+.5)/t,b[1]+(np.arange(h)+.5)/t); lon,lat=g['proj'].inv(*g['back'](X,Y)); x,y=g['back'](X[h//2,[0,-1]],Y[h//2,[0,-1]]); cell=float(np.hypot(x[1]-x[0],y[1]-y[0]))*1000/w
    z,zoom,n=tiles.sample(lon,lat,cell,pool); print(p['key'],w,h,zoom,n,z.min(),z.max())
    rg=np.array(Image.fromarray(z).filter(ImageFilter.GaussianBlur(.6)) if False else z)
    st=[]
    for txt,c in p['legend']:
        f=0 if 'below' in txt else float(''.join(q for q in txt if q.isdigit())); st.append((f*.3048,hx(c)))
    st=sorted(st,key=lambda s:s[0]); st=[(-5,st[0][1])]+st if st[0][0]>0 else st; st.append((st[-1][0]+700,[170,128,96]))
    ex=9 if p['key']=='us-kansas' else 4; s=shade(rg,cell,ex); land=ramp(z,st)*np.clip(.42+.6*s,.35,1.22)[...,None]
    ss=2; m=Image.new('L',(w*ss,h*ss),0); dr=ImageDraw.Draw(m)
    for q in p['polys']:
        for i,r in enumerate(q): r=np.array(r); px,py=g['to'](*g['proj'].fwd(r[:,0],r[:,1])); dr.polygon(list(zip((px-b[0])*t*ss,(py-b[1])*t*ss)),fill=0 if i else 255)
    me=np.asarray(m.resize((w,h),Image.LANCZOS),float)/255
    other=np.zeros((h,w),bool)
    allp=[f for k,f in cs.items()]; m2=Image.new('L',(w,h),0); dr=ImageDraw.Draw(m2)
    lo0,lo1,la0,la1=lon.min()-1,lon.max()+1,lat.min()-1,lat.max()+1
    for polys in allp:
        for q in polys:
            r=np.array(q[0]); 
            if r[:,0].max()<lo0 or r[:,0].min()>lo1 or r[:,1].max()<la0 or r[:,1].min()>la1: continue
            r=r[(r[:,0]>lo0-20)&(r[:,0]<lo1+20)]; 
            if len(r)<3: continue
            px,py=g['to'](*g['proj'].fwd(r[:,0],r[:,1])); dr.polygon(list(zip((px-b[0])*t,(py-b[1])*t)),fill=255)
    ln=np.maximum(np.asarray(m2,float)/255,me)
    grey=np.array([214,207,190.])*np.clip(.5+.5*shade(z,cell,ex*.8),.6,1.1)[...,None]
    dist=np.asarray(Image.fromarray((ln*255).astype('u1')).filter(ImageFilter.GaussianBlur(w*.02)),float)/255
    sea=ramp(-np.minimum(z,0),[(0,[158,212,224]),(60,[130,196,216]),(400,[84,152,190]),(1500,[58,124,168]),(5000,[40,96,142])]); sea=sea*np.clip(.72+.3*shade(np.minimum(z,0),cell,2),.8,1.1)[...,None]; sea=sea+(np.array([190,228,236])-sea)*np.clip(dist*1.1,0,.75)[...,None]
    img=sea*(1-ln[...,None])+ln[...,None]*(grey*(1-me[...,None])+land*me[...,None])
    sh=np.asarray(m.resize((w,h)).filter(ImageFilter.GaussianBlur(w*.006)),float)/255; img*=(1-.28*np.clip(sh-me,0,1))[...,None]
    base=Image.fromarray(np.clip(img,0,255).astype('u1')); base.save(f"{work}/redrawn/{p['key']}.webp",quality=88)
    # the labels: everything that is not the empty frame's own colour
    zz=3.4; pm=d[p['page']-1].get_pixmap(matrix=pymupdf.Matrix(zz,zz),clip=pymupdf.Rect(b)); a=np.frombuffer(pm.samples,'u1').reshape(pm.height,pm.width,3).astype(float)
    bg=np.array([a[pm.height//2,3*pm.width//4],a[pm.height//6,pm.width//3],a[pm.height//2,pm.width//40]]); bg=np.median(bg,0); al=np.clip(np.abs(a-bg).max(-1)/46,0,1); al[:70,:70]=0; al[:4]=al[-4:]=0; al[:,:4]=al[:,-4:]=0
    al=al[...,None]; col=np.where(al>.02,np.clip((a-bg*(1-al))/np.maximum(al,.02),0,255),a)
    B=np.asarray(base.resize((pm.width,pm.height),Image.LANCZOS),float); f=Image.fromarray((B*(1-al)+col*al).clip(0,255).astype('u1')); f.save(f"{out}/map/{p['key']}.webp",quality=72,method=4); f.thumbnail((760,760),Image.LANCZOS); f.save(f"{out}/map/{p['key']}-s.webp",quality=70,method=4)
