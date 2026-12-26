"""A lighter copy of the book for downloading: the same pages and words, with each picture
kept only as large as its printed size needs, so the maps stay sharp and small photographs carry the saving.
usage: python book.py BOOK.pdf OUT.pdf"""
import sys, os, io, zlib, pymupdf
from concurrent.futures import ProcessPoolExecutor
from PIL import Image
def picture(a):
    x,raw,big,q=a; im=Image.open(io.BytesIO(raw))
    if im.mode not in('RGB','L'): return x,None,0,0
    k=min(1,big/max(im.size)); im=im.resize((round(im.width*k),round(im.height*k)),Image.LANCZOS) if k<1 else im
    b=io.BytesIO(); im.save(b,'JPEG',quality=q,optimize=True,progressive=True,subsampling=2)
    return (x,b.getvalue(),im.width,im.height) if b.tell()<len(raw)*.95 else (x,None,0,0)
def mask(a):
    x,raw,w,h,big=a; k=big/max(w,h); im=Image.frombytes('L',(w,h),raw).resize((round(w*k),round(h*k)),Image.LANCZOS)
    return x,zlib.compress(im.tobytes(),9),im.width,im.height
def pack(a): return a[0],zlib.compress(a[1],9)
if __name__=='__main__':
    d=pymupdf.open(sys.argv[1]); size={}; soft={}; g=lambda x,k:d.xref_get_key(x,k)[1]
    for p in d:
        for i in p.get_image_info(xrefs=True):
            if i['xref']: size[i['xref']]=max(size.get(i['xref'],0),max(i['bbox'][2]-i['bbox'][0],i['bbox'][3]-i['bbox'][1])/72)
        for i in p.get_images(full=True):
            if i[1]: soft[i[1]]=i[0]
    # printed inches x dots per inch; big pictures are the maps and get the most care
    want=lambda inch: round(inch*(184 if inch>4.5 else 150)); jobs=[]; masks=[]; rest=[]; tally={}
    for x in range(1,d.xref_length()):
        if not d.xref_is_stream(x): continue
        f=g(x,'Filter')
        if g(x,'Subtype')=='/Image':
            inch=size.get(x) or size.get(soft.get(x),0)
            if not inch: continue
            if f in('/DCTDecode','[/DCTDecode]'): jobs.append((x,d.xref_stream_raw(x),want(inch),56 if inch>4.5 else 55))
            elif f=='/FlateDecode' and g(x,'ColorSpace')=='/DeviceGray' and g(x,'BitsPerComponent')=='8':
                w,h=int(g(x,'Width')),int(g(x,'Height')); raw=d.xref_stream(x)
                if len(raw)==w*h and max(w,h)>want(inch)*1.1: masks.append((x,raw,w,h,want(inch)))
        elif f=='/FlateDecode' and g(x,'DecodeParms')=='null' and g(x,'Type') not in('/XRef','/ObjStm') and len(d.xref_stream_raw(x))>4000: rest.append((x,d.xref_stream(x)))
    def put(x,b,f,w=0,h=0):
        d.update_stream(x,b,new=1,compress=0); d.xref_set_key(x,'Filter',f); d.xref_set_key(x,'DecodeParms','null')
        if w: d.xref_set_key(x,'Width',str(w)); d.xref_set_key(x,'Height',str(h))
    maps=other=n=0; big={j[0] for j in jobs if j[2]>900}
    with ProcessPoolExecutor(7) as p:
        a=p.map(picture,jobs,chunksize=8); b=p.map(mask,masks,chunksize=8); c=p.map(pack,rest,chunksize=16)
        for x,s,w,h in a:
            if s: put(x,s,'/DCTDecode',w,h); n+=1
            l=len(d.xref_stream_raw(x)); maps+=l*(x in big); other+=l*(x not in big)
        for x,s,w,h in b: put(x,s,'/FlateDecode',w,h)
        for x,s in c:
            if len(s)<len(d.xref_stream_raw(x)): put(x,s,'/FlateDecode')
    d.save(sys.argv[2],garbage=1,deflate=True,use_objstms=1)
    print(round(os.path.getsize(sys.argv[2])/1e6,1),'MB',len(d),'pages;',n,'of',len(jobs),'pictures and',len(masks),'soft edges made smaller; maps',round(maps/1e6,1),'MB, the rest',round(other/1e6,1),'MB')
