"""Pull every picture out of the PDF, sized for the web.
usage: python pictures.py BOOK.pdf places.json PUBLIC_DIR"""
import sys, os, io, json
from concurrent.futures import ProcessPoolExecutor
import pymupdf
from PIL import Image
D=None
def img(d,xref):
    e=d.extract_image(xref); im=Image.open(io.BytesIO(e['image'])).convert('RGB')
    if e.get('smask'):
        m=Image.open(io.BytesIO(d.extract_image(e['smask'])['image'])).convert('L')
        if m.size!=im.size: m=m.resize(im.size,Image.LANCZOS)
        im.putalpha(m)
    return im
def job(a):
    global D
    pdf,r,out=a; D=D or pymupdf.open(pdf); k=('us-' if r['kind']=='state' else '')+r['slug']; res={'key':k}
    if r['map']['xref']:
        b=r['map']['box']; z=3.4
        pm=D[r['page']-1].get_pixmap(matrix=pymupdf.Matrix(z,z),clip=pymupdf.Rect(b)); im=Image.frombytes('RGB',(pm.width,pm.height),pm.samples)
        im.save(f'{out}/map/{k}.webp',quality=70,method=4); res['map']=im.size
        s=im.copy(); s.thumbnail((760,760),Image.LANCZOS); s.save(f'{out}/map/{k}-s.webp',quality=68,method=4)
        img(D,r['map']['xref']).convert('RGB').save(f'{out}/base/{k}.webp',quality=80,method=4)
    if r.get('model'):
        im=img(D,r['model']['xref']); bb=im.getchannel('A').getbbox() if im.mode=='RGBA' else None; res['model']=im.size
        im.save(f'{out}/model/{k}.webp',quality=80,method=4); t=im.copy(); t.thumbnail((260,260),Image.LANCZOS); t.save(f'{out}/thumb/{k}.webp',quality=78,method=4)
        if im.mode=='RGBA': h=im.getchannel('A').resize((64,64)); res['cover']=sum(1 for v in h.getdata() if v>200)/4096
    for i,t in enumerate(r['things']):
        if t['xref']: im=img(D,t['xref']); im.save(f'{out}/thing/{k}-{i+1}.webp',quality=82,method=4)
    for i,t in enumerate(r['photos']):
        if t['xref']: img(D,t['xref']).convert('RGB').save(f'{out}/photo/{k}-{i+1}.webp',quality=80,method=4)
    if r.get('flag'): img(D,r['flag']['xref']).save(f'{out}/flag/{k}.webp',quality=92,method=4)
    return res
if __name__=='__main__':
    pdf,pj,out=sys.argv[1:4]; R=json.load(open(pj)); only=set(sys.argv[4:])
    with ProcessPoolExecutor(8) as ex: res=list(ex.map(job,[(pdf,r,out) for r in R if not only or r['name'] in only],chunksize=3))
    json.dump({r['key']:r for r in res},open(os.path.join(os.path.dirname(pj),'pictures.json'),'w')); print(len(res))
