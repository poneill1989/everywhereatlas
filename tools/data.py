"""Turns the raw book extract into the site's data.
usage: python data.py WORK_DIR BOOK.pdf
Writes data/*.json (read by the server) and public/g/*.json (read by the browser)."""
import sys, os, re, json, unicodedata, math
import pymupdf
from PIL import Image
work,book=sys.argv[1:3]; raw=lambda n: json.load(open(f'{work}/raw/{n}.json'))
P,C,F,FR,R,G,PX=[raw(n) for n in('places','credits','figures','front','relief','globe','pictures')]
key=lambda p: ('us-' if p['kind']=='state' else '')+p['slug']
FOUND=json.load(open('tools/found-pictures.json')) # pictures the book left blank, found later on Wikimedia Commons
norm=lambda s: re.sub(r'[^a-z0-9]','',unicodedata.normalize('NFKD',s).lower())
# The PDF stores these scripts in drawing order, so they were read by eye from the printed page
HELLO={'Afghanistan':'ستړی مه شې','Bahrain':'السلام عليكم','Oman':'السلام عليكم','Yemen':'السلام عليكم','Mauritania':'السلام عليكم','Sudan':'السلام عليكم','Pakistan':'السلام علیکم','Kuwait':'هلا والله','Lebanon':'مرحبا، كيفك؟','Maldives':'އައްސަލާމް ޢަލައިކުމް','Palestine':'أهلًا وسهلًا','Saudi Arabia':'حياك الله','Syria':'أهلين','United Arab Emirates':'مرحبا الساع','Algeria':'واش راك','Libya':'شن جوك؟','Morocco':'لاباس؟','Tunisia':'عسلامة'}
LOCAL={'Brunei':'Brunei Darussalam / بروني دارالسلام','Jordan':'الأردن (al-Urdun)','Maldives':'ދިވެހިރާއްޖެ (Dhivehi Raajje)','Oman':'عُمان (ʿUmān)','Palestine':'فلسطين (Filasṭīn)','Saudi Arabia':'المملكة العربية السعودية (al-Mamlaka al-ʿArabiyya as-Suʿūdiyya)','Sri Lanka':'ශ්‍රී ලංකා / இலங்கை','United Arab Emirates':'الإمارات العربية المتحدة (al-Imārāt al-ʿArabiyya al-Muttaḥida)','Comoros':'Umoja wa Komori / الاتحاد القمري','Libya':'دولة ليبيا (Dawlat Libya)','Mauritania':'الجمهورية الإسلامية الموريتانية','Morocco':'المملكة المغربية / ⵜⴰⴳⵍⴷⵉⵜ ⵏ ⵍⵎⵖⵔⵉⴱ','Mali':'ߡߊ߬ߟߌ (Mali)','Fiji':'Viti / फ़िजी'}
names={p['name'] for p in P}; assert set(HELLO)|set(LOCAL)<=names,(set(HELLO)|set(LOCAL))-names
def num(v):
    m=re.search(r'([-−+]?)\$?([\d,]*\.?\d+)\s*(trillion|billion|million|k\b|bn|tn|m\b)?',v)
    if not m: return None
    x=float(m[2].replace(',',''))*{'trillion':1e12,'tn':1e12,'billion':1e9,'bn':1e9,'million':1e6,'m':1e6,'k':1e3,None:1}[m[3]]; return -x if m[1] in '-−' and m[1] else x
def year(s):
    t=s.replace(',','').replace('−','-'); m=re.search(r'([\d.]+)\s*(million)?\+?\s*(?:years|yrs) ago',t)
    if m: return -int(float(m[1])*(1e6 if m[2] else 1)-(0 if m[2] else 2000))
    m=re.search(r'(\d+)(?:st|nd|rd|th)(?:[–-]\d+(?:st|nd|rd|th))? centur',t)
    if m: return -(int(m[1])*100-50) if 'BCE' in t else int(m[1])*100-50
    m=re.search(r'\d+',t); 
    if not m: return None
    y=int(m[0]); head=t[m.end():]; bce='BCE' in t and not re.search(r'[–-]\s*\d+\s*CE',t) or bool(re.match(r's?\s*BCE',head)); return -y if bce else y
def size(path): return list(Image.open('public/i/'+path).size) if os.path.exists('public/i/'+path) else None
found=lambda k: {'by':FOUND[k]['by'],'from':FOUND[k]['page']} if k in FOUND else {}
fact=lambda p,k: next((b for a,b in p['facts'] if a==k),None)
fig=lambda p,k: next((f for f in p['figures'] if f['k']==k),None)
ORDER=['Europe','Asia','Africa','North America','South America','Oceania','The 50 states']
out=[]; world=[]; events=[]; things=[]
for i,p in enumerate(P):
    k=key(p); state=p['kind']=='state'; q={x:p.get(x) for x in('name','slug','kind','continent','accent','page','tagline','hello','say','intro','status','asof','leaders','figures','facts','land','people','economy','modelCaption','climate','size','sizeShapes','faith','profile','sectors','industries','partners','power','use','exports','ages','population','timeline','life','worth','folk','scale','legend')}
    q['key']=k; q['url']=('/state/' if state else '/country/')+p['slug']; q['continent']=ORDER[6] if state else p['continent']
    if p['name'] in HELLO and not state: q['hello']=HELLO[p['name']]
    if p['name'] in LOCAL and not state: q['facts']=[[a,LOCAL[p['name']] if a=='Local name' else b] for a,b in p['facts']]
    for f in q['figures']: f['v']=re.sub(r'(\d) %',r'\1%',f['v']); f['n']=num(f['v'])
    # pictures that did not survive in the PDF: the cut-out map stands in for the 3D picture
    if not (p.get('model') or {}).get('xref') and os.path.exists(f'public/i/skin/{k}.webp'):
        im=Image.open(f'public/i/skin/{k}.webp').convert('RGBA')
        for d,s in(('model',820),('thumb',260)): t=im.copy(); t.thumbnail((s,s),Image.LANCZOS); t.save(f'public/i/{d}/{k}.webp',quality=82,method=5)
    q['flag']=bool(size(f'flag/{k}.webp')); q['map']=size(f'map/{k}.webp'); q['mapS']=size(f'map/{k}-s.webp'); q['model']=size(f'model/{k}.webp'); q['thumb']=size(f'thumb/{k}.webp'); q['flagSize']=size(f'flag/{k}.webp')
    q['pins']=p.get('pins') or []
    if f'flag/{k}' in FOUND: q['flagBy']=found(f'flag/{k}')
    r=R.get(k)
    if r:
        q['relief']={a:r[a] for a in('w','h','km','lo','hi','slab')}|{'pins':r.get('pins') or [],'tags':[t[:3]+[t[3]] for t in r.get('tags') or []]}
        n=r.get('times')
        if not n: x=.10*r['km']*1000/max(r['hi']-r['lo'],1); n=round(x) if x>=2 else round(x,1)
        q['relief']['times']=n; q['relief']['computed']=not r.get('times')
    ck=p['name']+' (state)' if state and p['name']+' (state)' in C else p['name']; cr={norm(a):b for a,b in C.get(ck,[])}
    q['photos']=[{'name':x['name'],'text':x['text'],'img':f'photo/{k}-{j+1}.webp' if size(f'photo/{k}-{j+1}.webp') else None,'by':cr.get(norm(x['name']))}|found(f'photo/{k}-{j+1}') for j,x in enumerate(p['photos'])]
    q['things']=[{'name':x['name'],'text':x['text'],'where':x['where'],'img':f'thing/{k}-{j+1}.webp' if size(f'thing/{k}-{j+1}.webp') else None,'px':size(f'thing/{k}-{j+1}.webp'),'by':cr.get(norm(x['name']))}|found(f'thing/{k}-{j+1}') for j,x in enumerate(p['things'])]
    for t in q['things']:
        if t['img']: things.append([t['name'],i,t['text'],t['img'],*t['px'],{'land':1}.get(t['where'],0)])
    ag=p['ages']; u15=sum(ag['men'][:3])+sum(ag['women'][:3]); o65=sum(ag['men'][13:])+sum(ag['women'][13:]); tot=sum(ag['men'])+sum(ag['women']); q['under15']=round(u15/tot*100,1); q['over65']=round(o65/tot*100,1)
    ppl=fig(p,'People')['n'] if fig(p,'People') else None; area=fig(p,'Area')['n'] if fig(p,'Area') else None
    past=p['population']['past']; nxt=p['population'].get('next') or []; allp=past+nxt; peak=max(allp,key=lambda a:a[1])
    # the plotted population is finer than the rounded figure
    now=min(past,key=lambda a:abs(a[0]-2026))[1]
    if ppl and abs(now/ppl-1)<.06: ppl=now
    q['ppl']=ppl; q['area']=area
    s=G['spots'].get(k) or G['spots'].get(p['slug'])
    pw=(p.get('power') or {}).get('mix') or []
    road=fact(p,'Phone · web · roads') or ''
    v=lambda n: (fig(p,n) or {}).get('n')
    w={'k':k,'n':p['name'],'c':ORDER.index(q['continent']),'u':q['url'],'at':s,'hi':q['hello'],'say':q['say'],'tag':q['tagline'],'cap':fact(p,'Capital'),'f':q['flagSize'],'m':q['model'],'pop':ppl,'area':area,'gdp':v('Economy (GDP)'),'t':p['climate']['hi']}
    if state: w|={'inc':v('Median household income'),'home':v('Median home value'),'ba':v('Bachelor’s degree or more')}
    else: w|={'pp':v('GDP per person'),'le':v('Life expectancy'),'kids':v('Children per woman'),'net':v('Online'),'hd':v('Human development'),'left':1 if 'left' in road else 0,'peak':round(peak[0]) if nxt else None}
    w['u15']=q['under15']; w['pw']=pw[0][0] if pw else None; w['pwp']=pw[0][1] if pw else None
    if r: w['r']=[r['w'],r['h'],r['km'],q['relief']['times'],r['lo'],r['hi'],1 if r['slab'] else 0]
    world.append(w)
    for a,b in p['timeline']:
        y=year(a); assert y is not None,(p['name'],a); events.append([y,i,a,b])
    out.append(q)
# neighbours in the book and on the ground
def dist(a,b):
    la,lb=math.radians(a[1]),math.radians(b[1]); return 6371*math.acos(max(-1,min(1,math.sin(la)*math.sin(lb)+math.cos(la)*math.cos(lb)*math.cos(math.radians(a[0]-b[0])))))
for i,q in enumerate(out):
    same=[j for j,x in enumerate(out) if x['kind']==q['kind'] and j!=i]; a=world[i]['at']; edge=lambda j: dist(a,world[j]['at'])-(world[j]['at'][2]+a[2])*70
    q['near']=[out[j]['key'] for j in sorted(same,key=edge)[:6]]
# two lists on page 6 were printed in a way the reader missed
doc=pymupdf.open(book); L=[(l['bbox'],''.join(s['text'] for s in l['spans']).strip()) for b in doc[5].get_text('dict')['blocks'] for l in b.get('lines',[])]
for t in F['states']:
    head=next(b for b,x in L if x==t['title'])
    for r in t['rows']:
        if not r[1]:
            b=next(b for b,x in L if x==r[0] and abs(b[0]-head[0])<3 and b[1]>head[1]); r[1]=next(x for c,x in L if abs(c[1]-b[1])<3 and 100<c[0]-b[0]<190)
assert all(r[1] for g in('world','states') for t in F[g] for r in t['rows'])
events.sort(key=lambda e:(e[0],e[1]))
howto=[]; 
for font,sz,text,box in FR['howto']:
    if font=='XC' and sz<60: howto.append([text,''])
    elif sz<60:
        if not howto: howto.append(['',''])
        howto[-1][1]=(howto[-1][1]+' '+text).strip()
os.makedirs('data',exist_ok=True); D=lambda f,o: (json.dump(o,open(f,'w'),ensure_ascii=False,separators=(',',':')),print(f,os.path.getsize(f)//1024,'KB'))
D('data/places.json',out); D('data/figures.json',F); D('data/howto.json',howto); D('public/g/world.json',{'continents':ORDER,'places':world,'grid':{a:G[a] for a in('countries','territories','states')}}); D('public/g/events.json',events); D('public/g/things.json',things)
print(len(events),'events',events[0],events[5],events[-1]); print(len(things),'things'); print([h[0] for h in howto])
print('no credit:',[(q['name'],x['name']) for q in out for x in q['photos']+q['things'] if x['img'] and not x['by']]); print('no picture:',[(q['name'],x['name']) for q in out for x in q['photos']+q['things'] if not x['img']])
print('no flag',[q['key'] for q in out if not q['flag']],'no 3D',[q['key'] for q in out if not q.get('relief')]); print([ (w['k'],w['at']) for w in world if not w['at']]); print({q['key']:q['relief']['times'] for q in out if q.get('relief') and q['relief']['computed']})
print([ (w['k'],round(w['pop']/w['area'],0)) for w in world if w['pop'] and w['area'] and w['pop']/w['area']>3000]); print([w['k'] for w in world if w['c']<6 and any(w[a] is None for a in('pop','area','pp','le','kids','net'))])
