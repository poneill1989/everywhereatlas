"""Elevation, read straight into memory from the public AWS Terrain Tiles (the source the book used)."""
import io, math, ssl, time, urllib.request
import certifi
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
URL='https://elevation-tiles-prod.s3.amazonaws.com/terrarium/%d/%d/%d.png'
TLS=ssl.create_default_context(cafile=certifi.where())
def get(z,x,y,tries=4):
    n=1<<z
    if y<0 or y>=n: return np.zeros((256,256),np.float32)
    for t in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(URL%(z,x%n,y),headers={'User-Agent':'map-build/1.0'}),timeout=20,context=TLS) as r: a=np.asarray(Image.open(io.BytesIO(r.read())).convert('RGB'),np.float32)
            return a[...,0]*256+a[...,1]+a[...,2]/256-32768
        except Exception:
            if t==tries-1: raise
            time.sleep(.4*(t+1))
def sample(lon,lat,step_m,pool,zmax=13,over=1.0):
    """Heights in metres at every lon/lat (arrays), from tiles about as fine as step_m."""
    la=np.clip(np.asarray(lat,float),-85,85); lo=np.asarray(lon,float); mid=float(np.median(la))
    z=int(np.clip(math.ceil(math.log2(156543.03*math.cos(math.radians(mid))/(step_m/over))),0,zmax)); n=(1<<z)*256
    x=(lo+180)/360*n; s=np.sin(np.radians(la)); y=(.5-np.log((1+s)/(1-s))/(4*np.pi))*n
    x=x%n-.5; y=y-.5; x0=np.floor(x).astype(int); y0=np.floor(y).astype(int); fx=(x-x0).astype(np.float32); fy=(y-y0).astype(np.float32)
    need=set()
    for dx in(0,1):
        for dy in(0,1):
            t=np.unique(((x0+dx)%n>>8)*100000+(np.clip(y0+dy,0,n-1)>>8)); need|={(int(k)//100000,int(k)%100000) for k in t}
    need=sorted(need); T=dict(zip(need,pool.map(lambda k:get(z,*k),need))); out=np.zeros(x.shape,np.float32)
    ix={k:i for i,k in enumerate(need)}; A=np.stack([T[k] for k in need]); lut=lambda a,b:np.vectorize(lambda p,q:ix[(p,q)],otypes=[int])(a,b) if a.size<1e5 else lut2(a,b)
    keys=np.array([a*100000+b for a,b in need]); 
    def lut2(a,b): return np.searchsorted(keys,a*100000+b)
    for dx in(0,1):
        for dy in(0,1):
            xx=(x0+dx)%n; yy=np.clip(y0+dy,0,n-1); out+=A[lut2(xx>>8,yy>>8),yy&255,xx&255]*(fx if dx else 1-fx)*(fy if dy else 1-fy)
    return out,z,len(need)
