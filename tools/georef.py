"""Work out where each map in the book sits on Earth, from the towns printed on it."""
import json, sys, re, unicodedata, itertools
import numpy as np
R=6371.0088
def norm(s): return re.sub(r'[^a-z]','',unicodedata.normalize('NFKD',s.replace('ı','i').replace('ø','o').replace('ł','l').replace('đ','d').replace('ð','d')).encode('ascii','ignore').decode().lower())
class Laea:
    def __init__(s,lon0,lat0): s.l0,s.p0=np.radians(lon0),np.radians(lat0)
    def fwd(s,lon,lat):
        l=np.radians(np.asarray(lon,float))-s.l0; p=np.radians(np.asarray(lat,float)); d=1+np.sin(s.p0)*np.sin(p)+np.cos(s.p0)*np.cos(p)*np.cos(l); k=np.sqrt(2/np.maximum(d,1e-9))
        return R*k*np.cos(p)*np.sin(l), R*k*(np.cos(s.p0)*np.sin(p)-np.sin(s.p0)*np.cos(p)*np.cos(l))
    def inv(s,x,y):
        x=np.asarray(x,float);y=np.asarray(y,float); r=np.hypot(x,y); r=np.where(r==0,1e-12,r); c=2*np.arcsin(np.clip(r/(2*R),-1,1))
        lat=np.arcsin(np.clip(np.cos(c)*np.sin(s.p0)+y*np.sin(c)*np.cos(s.p0)/r,-1,1)); lon=s.l0+np.arctan2(x*np.sin(c),r*np.cos(s.p0)*np.cos(c)-y*np.sin(s.p0)*np.sin(c))
        return (np.degrees(lon)+540)%360-180, np.degrees(lat)
def basis(x,y,deg):
    x=np.asarray(x,float);y=np.asarray(y,float); return np.stack([x**i*y**j for t in range(deg+1) for i in range(t,-1,-1) for j in [t-i]],-1)
class Poly:
    def __init__(s,A,B,deg):
        s.deg=deg; s.m=A.mean(0); s.k=np.abs(A-s.m).max() or 1; Q=basis(*(((A-s.m)/s.k).T),deg); s.c=np.linalg.lstsq(Q,B,rcond=None)[0]
    def __call__(s,x,y): 
        q=basis((np.asarray(x,float)-s.m[0])/s.k,(np.asarray(y,float)-s.m[1])/s.k,s.deg)@s.c; return q[...,0],q[...,1]
def solve(r,cities,center):
    box=r['map']['box']; dots=[d for d in r['dots'] if d[2]>2]; P=[];G=[];N=[]
    idx={}
    for c in cities: idx.setdefault(norm(c[0]),[]).append(c)
    for l in r['labels']:
        if l['k'] not in('town','capital'): continue
        b=l['b']; c=sorted((np.hypot(max(b[0]-d[0],0,d[0]-b[2]),max(b[1]-d[1],0,d[1]-b[3])),d) for d in dots)
        if not c or c[0][0]>8: continue
        n=norm(l['t']); m=idx.get(n) or [x for k,v in idx.items() if len(n)>4 and (k.startswith(n) or n.startswith(k) and len(k)>4) for x in v]
        if not m: continue
        m=sorted(m,key=lambda x:-x[3]); m=[m[0]]
        P.append(c[0][1][:2]); G.append(m[0][1:3]); N.append(l['t'])
    if len(P)<3: return None,len(P)
    P=np.array(P,float); G=np.array(G,float); pr=Laea(*center); X=np.stack(pr.fwd(G[:,0],G[:,1]),-1); size=max(box[2]-box[0],box[3]-box[1])
    best=None; rng=np.random.default_rng(1); pairs=list(itertools.combinations(range(len(P)),2)); 
    if len(pairs)>1500: pairs=[pairs[i] for i in rng.choice(len(pairs),1500,replace=False)]
    zx=X[:,0]-1j*X[:,1]; zp=P[:,0]+1j*P[:,1]
    for i,j in pairs:
        if abs(zx[i]-zx[j])<1e-6 or abs(zp[i]-zp[j])<size*.08: continue
        a=(zp[i]-zp[j])/(zx[i]-zx[j]); 
        if abs(np.angle(a))>.6: continue
        e=np.abs(zx*a+(zp[i]-a*zx[i])-zp); ok=e<size*.03; q=(ok.sum(),-e[ok].mean())
        if best is None or q>best[0]: best=(q,ok)
    if best is None or best[0][0]<3: return None,len(P)
    ok=best[1]
    for it in range(4):
        n=ok.sum(); deg=1 if n<14 else 2 if n<30 else 3
        if n<3: return None,len(P)
        f=Poly(X[ok],P[ok],deg); e=np.hypot(*(np.stack(f(X[:,0],X[:,1]),-1)-P).T); lim=max(2.2,3*np.median(e[ok])); ok2=e<lim
        if ok2.sum()<max(3,n*.6): break
        ok=ok2
    n=ok.sum(); deg=1 if n<14 else 2 if n<30 else 3
    f=Poly(X[ok],P[ok],deg); g=Poly(P[ok],X[ok],deg); e=np.hypot(*(np.stack(f(X[ok][:,0],X[ok][:,1]),-1)-P[ok]).T)
    return dict(proj=pr,to=f,back=g,rms=float(np.sqrt((e**2).mean())),n=int(n),of=len(P),deg=deg,spread=float((np.ptp(P[ok][:,0])/(box[2]-box[0])+np.ptp(P[ok][:,1])/(box[3]-box[1]))/2)),len(P)
def simple(P,X):
    """North up, one scale: enough for two or three towns."""
    A=[];b=[]
    for (px,py),(x,y) in zip(P,X): A+=[[x,1,0],[-y,0,1]]; b+=[px,py]
    k,tx,ty=np.linalg.lstsq(np.array(A,float),np.array(b,float),rcond=None)[0]
    return k,tx,ty
def solve_simple(r,cities,center):
    """Fall back for places with very few towns."""
    box=r['map']['box']; dots=[d for d in r['dots'] if d[2]>2]; idx={}; P=[];G=[]
    for c in cities: idx.setdefault(norm(c[0]),[]).append(c)
    for l in r['labels']:
        if l['k'] not in('town','capital'): continue
        b=l['b']; c=sorted((np.hypot(max(b[0]-d[0],0,d[0]-b[2]),max(b[1]-d[1],0,d[1]-b[3])),d) for d in dots); m=idx.get(norm(l['t']))
        if c and c[0][0]<9 and m: P.append(c[0][1][:2]); G.append(max(m,key=lambda x:x[3])[1:3])
    if len(P)<2: return None
    P=np.array(P,float);G=np.array(G,float);pr=Laea(*center);X=np.stack(pr.fwd(G[:,0],G[:,1]),-1); best=None
    for n in range(len(P),1,-1):
        for c in itertools.combinations(range(len(P)),n):
            c=list(c); k,tx,ty=simple(P[c],X[c]); e=np.hypot(P[c][:,0]-(k*X[c][:,0]+tx),P[c][:,1]-(-k*X[c][:,1]+ty)); q=float(np.sqrt((e**2).mean()))
            if k>0 and (best is None or q<best[0]): best=(q,k,tx,ty,n)
        if best and best[0]<2.5: break
    if not best or best[0]>4: return None
    q,k,tx,ty,n=best
    return dict(proj=pr,to=lambda x,y:(k*np.asarray(x)+tx,-k*np.asarray(y)+ty),back=lambda px,py:((np.asarray(px)-tx)/k,-(np.asarray(py)-ty)/k),rms=q,n=n,of=len(P),deg=0,spread=1.)
def best_fit(p):
    c=center_of(p['polys']); g,_=solve(p,p['cities'],c)
    if g and g['n']>=4 and g['rms']<=2 and (g['spread']>=.25 or g['n']>=6 and g['rms']<.3): return g
    return solve_simple(p,p['cities'],c)
def center_of(polys):
    big=max(polys,key=lambda p:abs(np.sum(np.array(p[0])[:-1,0]*np.array(p[0])[1:,1]-np.array(p[0])[1:,0]*np.array(p[0])[:-1,1]))); a=np.array(big[0]);
    if np.ptp(a[:,0])>180: a[:,0]=np.where(a[:,0]<0,a[:,0]+360,a[:,0])
    allp=np.concatenate([np.array(p[0]) for p in polys]); w=allp[:,0].copy()
    if np.ptp(w)>180:
        w=np.where(w<0,w+360,w); 
        if np.ptp(w)<200: return ((w.min()+w.max())/2+540)%360-180,(allp[:,1].min()+allp[:,1].max())/2
    return (a[:,0].min()+a[:,0].max())/2,(a[:,1].min()+a[:,1].max())/2
def load(S):
    P=json.load(open(S+'/raw/places.json')); C=json.load(open(S+'/geo/cities.json')); I=json.load(open(S+'/geo/iso.json')); H=json.load(open(S+'/geo/shapes.json'))
    al={'saint vincent and the grenadines':'saint vincent and the grenadines'}
    nn=lambda s: re.sub(r'^the ','',unicodedata.normalize('NFKD',s).encode('ascii','ignore').decode().lower().replace("'",'').replace('.',''))
    cs={}
    for f in H['countries']: cs.setdefault(f['key'],[]).extend(f['polys'])
    ss={f['name']:f['polys'] for f in H['states']}
    for p in P:
        p['key']=('us-' if p['kind']=='state' else '')+p['slug']; p['cities']=C.get(I[p['key']],[]); p['polys']=ss[p['name']] if p['kind']=='state' else cs[nn(p['name'].replace('’',''))]
    return P,cs
if __name__=='__main__':
    P,cs=load(sys.argv[1]); bad=[]; rm=[]
    for p in P:
        g=best_fit(p)
        if g is None or g['deg']==0: bad.append((p['name'],g and (g['n'],g['of'],round(g['rms'],2))))
        else: rm.append((g['rms'],g['n'],g['of'],g['deg'],p['name']))
    print(len(rm),'good; median rms',np.median([r[0] for r in rm])); print(sorted(rm)[-12:]); print(len(bad),bad)
