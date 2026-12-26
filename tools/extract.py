"""Atlas of Everywhere: turn the PDF back into data.
usage: python extract.py BOOK.pdf OUT_DIR
Writes OUT_DIR/places.json, OUT_DIR/figures.json, OUT_DIR/credits.json, OUT_DIR/front.json"""
import sys, os, re, json, unicodedata, collections, math
from concurrent.futures import ProcessPoolExecutor
import pymupdf

def slug(s):
    s = s.replace('ø','o').replace('ı','i').replace('’','')
    s = unicodedata.normalize('NFKD', s).encode('ascii','ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+','-',s).strip('-')

def adopt(sp):
    """Letters borrowed from another font take the style of the letters beside them."""
    real=[(i,x) for i,x in enumerate(sp) if x['f']!='T3']
    for i,x in enumerate(sp):
        near=sorted((abs(i-j),j) for j,y in real if y['c']==x['c'])
        if x['f']=='T3' and near: x['w']=sp[near[0][1]]['w']
    return sp

def lines(p):
    out=[]
    for b in p.get_text('dict', flags=pymupdf.TEXT_PRESERVE_WHITESPACE|pymupdf.TEXT_PRESERVE_LIGATURES)['blocks']:
        if b['type']: continue
        for l in b['lines']:
            sp=[]
            for s in l['spans']:
                t3=s['font'].startswith('Type3')
                if t3 and s['color']==0xffffff: continue
                f='T3' if t3 or not s['font'].startswith(('Sofia','Source')) else ('XC' if 'ExtraCondensed' in s['font'] else 'S4' if 'Serif' in s['font'] else 'SC')
                w=s['font'].split('-')[-1]
                sp.append(dict(f=f,w=w,z=s['size'],c=s['color'],t=s['text'],b=s['bbox']))
            if not ''.join(x['t'] for x in sp).strip(): continue
            adopt(sp)
            first=next((x for x in sp if x['t'].strip() and x['f']!='T3'), next(x for x in sp if x['t'].strip()))
            out.append(dict(b=l['bbox'],d=l['dir'],s=sp,f=first['f'],w=first['w'],z=first['z'],c=first['c'],t=''.join(x['t'] for x in sp).strip()))
    return out

def hexc(c): return '#%02x%02x%02x'%tuple(round(v*255) for v in c)
def join(ls):
    s=''
    for l in ls:
        t=l if isinstance(l,str) else l['t']
        t=t.strip()
        if not s: s=t
        elif re.search(r'[—–/]$',s) or (s.endswith('-') and re.search(r'\w-$',s)): s+=t
        else: s+=' '+t
    return re.sub(r'\s+',' ',s).replace(' ,',',').strip()

def merge_rows(ls, tol=2.5):
    """Text lines that share a baseline and touch become one."""
    ls=sorted(ls,key=lambda l:(round((l['b'][1]+l['b'][3])/2/tol),l['b'][0])); out=[]
    for l in sorted(ls,key=lambda l:((l['b'][1]+l['b'][3])/2,l['b'][0])):
        for o in out:
            if abs((o['b'][1]+o['b'][3])/2-(l['b'][1]+l['b'][3])/2)<tol and -2<l['b'][0]-o['b'][2]<(8 if l['f']=='T3' else 6):
                gap=' ' if l['b'][0]-o['b'][2]>1 else ''
                o['t']=(o['t']+gap+l['t']); o['b']=(o['b'][0],min(o['b'][1],l['b'][1]),l['b'][2],max(o['b'][3],l['b'][3])); o['s']=o['s']+l['s']; break
        else: out.append(dict(l))
    for o in out: adopt(o['s'])
    return out

GREY=0x5b6773; INK=0x17202a
def inside(b,r,m=1): return b[0]>=r[0]-m and b[1]>=r[1]-m and b[2]<=r[2]+m and b[3]<=r[3]+m
def num(t):
    m=re.search(r'[-−+]?[\d,]*\.?\d+',t); return float(m[0].replace(',','').replace('−','-')) if m else None

def left(p, rec, warn):
    L=lines(p); ims=p.get_image_info(xrefs=True)
    mp=max(ims,key=lambda i:(i['bbox'][2]-i['bbox'][0])*(i['bbox'][3]-i['bbox'][1])); M=mp['bbox']
    if M[0]>60 or mp['width']<300: # the map picture is missing from the book: its frame is still there
        fr=[g['rect'] for g in p.get_drawings() if g.get('fill') and abs(g['fill'][0]-.81)<.02 and g['rect'].width>250 and g['rect'].height>250]
        M=tuple(fr[0]); mp=dict(xref=0,width=0,height=0); warn('MISSING map')
    rec['map']=dict(xref=mp['xref'],box=[round(v,2) for v in M],px=[mp['width'],mp['height']])
    small=[i for i in ims if i is not mp and i['width']>60]
    loc=next((i for i in small if i['width']==i['height']==184),None); fl=next((i for i in small if i is not loc),None)
    if fl: rec['flag']=dict(xref=fl['xref'],px=[fl['width'],fl['height']])
    else: warn('flag')
    onmap=[l for l in L if inside(l['b'],M,3)]; L=[l for l in L if l not in onmap]
    ws=next(l for l in L if l['t']=='Where things stand'); acc=ws['c']; rec['accent']='#%06x'%acc
    # what is written on the map
    labs=[]
    for l in onmap:
        t=re.sub(r'\s+',' ',l['t']).strip()
        if l['c']==0xffffff: continue
        kind={0x1a1a22:'town',0x4a2015:'peak1',0x4b3024:'peak',0x6b655f:'neighbor',0x12558c:'river',0x0d4a77:'lake',0xeef8fc:'sea',0x3d3a26:'region',0x4b2a18:'range'}.get(l['c'],'other')
        if kind=='town' and l['w'].startswith('Extra'): kind='capital'
        labs.append(dict(k=kind,t=t,b=[round(v,1) for v in l['b']],z=round(l['z'],1)))
    rec['labels']=labs
    dr=p.get_drawings()
    pins={}
    for l in onmap:
        if l['c']==0xffffff and l['w'].startswith('Extra') and re.fullmatch(r'[1-9]',l['t']):
            x=(l['b'][0]+l['b'][2])/2; y=(l['b'][1]+l['b'][3])/2; pins[int(l['t'])]=[round((x-M[0])/(M[2]-M[0]),4),round((y-M[1])/(M[3]-M[1]),4)]
    rec['pins']=[pins[k] for k in sorted(pins)]
    # dots: small round shapes on the map
    dots=[]
    for g in dr:
        r=g['rect']
        if g.get('fill') is None or not inside(r,M,2): continue
        w,h=r.width,r.height
        if w<8 and h<8 and abs(w-h)<.6 and len(g['items'])>=8: dots.append([round((r.x0+r.x1)/2,2),round((r.y0+r.y1)/2,2),round(w,1)])
        elif len(g['items'])==3 and w<9 and h<9: dots.append([round((r.x0+r.x1)/2,2),round(r.y0+h*.6,2),-round(w,1)])
    rec['dots']=dots
    sc=[l for l in onmap if l['c']==0x22303c]
    if sc: rec['scale']=max((l['t'] for l in sc),key=len)
    # legend under the map
    leg=[l for l in L if l['b'][1]>M[3]-1 and l['b'][1]<M[3]+18 and l['b'][0]<M[2] and l['c']==INK and l['w'].startswith('Med') and re.search(r'(ft|level)$',l['t'])]
    sw=[g for g in dr if g.get('fill') and g['rect'].y0>M[3] and g['rect'].y1<M[3]+20 and 6<g['rect'].width<18 and g['rect'].height<9]
    rec['legend']=[]
    for l in sorted(leg,key=lambda l:l['b'][0]):
        s=[g for g in sw if -8<l['b'][0]-g['rect'].x1<8]
        rec['legend'].append([l['t'],hexc(s[0]['fill']) if s else None])
    L=[l for l in L if l not in leg]
    # tagline, greeting
    rec['tagline']=join(sorted([l for l in L if l['f']=='S4' and 'It' in l['w']],key=lambda l:l['b'][1]))
    top=loc['bbox'] if loc else None
    if top:
        g=[l for l in L if l['b'][0]>=top[2]-1 and top[1]-14<l['b'][1]<top[3]+14 and l is not ws]
        rec['hello']=join(merge_rows([l for l in g if l['c']==acc])); say=[l for l in g if l['c']==GREY]
        rec['say']=join(sorted(merge_rows(say),key=lambda l:l['b'][1]))
        L=[l for l in L if l not in g]
    # intro and "where things stand"
    serif=sorted([l for l in L if l['f'] in('S4','T3') and 'It' not in l['w'] and l['b'][0]>M[2]],key=lambda l:l['b'][1])
    intro=[l for l in serif if l['b'][1]<ws['b'][1]]; status=[l for l in serif if l['b'][1]>ws['b'][3]]
    intro=merge_rows(intro); status=merge_rows(status)
    def paras(ls):
        out=[]; prev=None
        for l in sorted(ls,key=lambda l:l['b'][1]):
            if prev and (abs(l['z']-prev['z'])>.3 or l['b'][1]-prev['b'][1]>prev['z']*1.85): out.append([])
            elif not prev: out.append([])
            out[-1].append(l); prev=l
        return [join(o) for o in out]
    rec['intro']=paras(intro); rec['status']=paras(status)
    y1=min((l['b'][1] for l in status),default=0)
    box=[l for l in L if ws['b'][3]-4<l['b'][1]<y1 and l['b'][0]>M[2] and l is not ws]
    date=next((l for l in box if re.fullmatch(r'(December|November) 2026',l['t'])),None); rec['asof']=date['t'] if date else ''
    lab=sorted([l for l in merge_rows([x for x in box if x['c']==GREY and x is not date])],key=lambda l:(round(l['b'][1]/6),l['b'][0]))
    val=merge_rows([l for l in box if l['c']==INK])
    rec['leaders']=[]
    used=set()
    for l in lab:
        v=[(i,x) for i,x in enumerate(val) if i not in used and abs(x['b'][0]-l['b'][0])<4 and -2<x['b'][1]-l['b'][3]<8]
        if v: used.add(v[0][0]); rec['leaders'].append([l['t'],v[0][1]['t']])
        else: warn('leader '+l['t'])
    if len(used)!=len(val): warn('leader values')
    L=[l for l in L if l not in box and l is not ws and l not in serif]
    # eight figures
    fl=[l for l in L if l['w'].startswith('Semi') and l['c']==GREY]; rec['figures']=[]
    big=[l for l in L if l['f']=='XC' and l['b'][1]>ws['b'][3]]
    marks=[g['rect'] for g in dr if g.get('fill') and hexc(g['fill'])==rec['accent'] and len(g['items'])==3]
    for l in sorted(fl,key=lambda l:(round(l['b'][1]/8),l['b'][0])):
        b=[x for x in big if abs(x['b'][0]-l['b'][0])<4 and 0<x['b'][1]-l['b'][1]<14]
        r=[x for x in L if x['w'].startswith('Bold') and abs(x['b'][0]-l['b'][0])<4 and 15<x['b'][1]-l['b'][1]<60 and re.search(r'^\d+(st|nd|rd|th)',x['t'])]
        nx=[x for x in L if x['c']==GREY and x['w'].startswith('Med') and abs(x['b'][0]-l['b'][0])<4 and r and 0<x['b'][1]-r[0]['b'][1]<14]
        if not b: warn('figure '+l['t']); continue
        rk=join([r[0]]+nx) if r else ''
        m=re.match(r'(\d+)(?:st|nd|rd|th) of (\d+)(?: · (.*))?',rk)
        rec['figures'].append(dict(k=l['t'],v=re.sub(r'\s+',' ',b[0]['t']),rank=int(m[1]) if m else None,of=int(m[2]) if m else None,note=(m[3] or '') if m else rk))
    # fact table
    lab=[l for l in L if l['c']==GREY and l['w'].startswith('Med') and l['b'][1]>200 and l['z']<9 and not re.match(r'of \d+',l['t'])]
    fy=min([l['b'][1] for l in lab if l['t'] in('Official name','Nickname','Motto','Capital','Local name')],default=0)
    figx=min([l['b'][0] for l in fl],default=9e9); figy=min([l['b'][1] for l in fl],default=9e9)
    infig=lambda l:l['b'][0]>=figx-3 and l['b'][1]>=figy-3
    lab=[l for l in lab if l['b'][1]>=fy-1 and not infig(l)]
    vals=merge_rows([l for l in L if l['c'] in(INK,) and l['b'][1]>=fy-1 and not infig(l) and l['f'] in('SC','T3','S4') and not l['w'].startswith('Semi') and l['f']!='XC'])
    rec['facts']=[]; taken=set()
    for l in sorted(lab,key=lambda l:(round(l['b'][1]/5),l['b'][0])):
        below=[x for x in lab if x is not l and abs(x['b'][0]-l['b'][0])<3 and x['b'][1]>l['b'][1]+4]
        ylim=min((x['b'][1] for x in below),default=9e9)
        v=[(i,x) for i,x in enumerate(vals) if abs(x['b'][0]-l['b'][0])<5 and l['b'][1]+3<x['b'][1]<ylim-2 and x['b'][1]<l['b'][1]+60]
        if not v: warn('fact '+l['t']); continue
        taken|={i for i,_ in v}; rec['facts'].append([l['t'],join([x for _,x in sorted(v,key=lambda q:q[1]['b'][1])])])
    miss=[x['t'] for i,x in enumerate(vals) if i not in taken]
    if miss: warn('unplaced facts '+str(miss[:4]))

def legend_items(L,dr):
    """'Muslim 75%' with a colour swatch in front."""
    out=[]
    for l in L:
        m=re.match(r'^(.*?)\s*(<?\d[\d.]*%)?$',l['t'])
        s=[g for g in dr if g.get('fill') and abs((g['rect'].y0+g['rect'].y1)/2-(l['b'][1]+l['b'][3])/2)<6 and 0<l['b'][0]-g['rect'].x1<8 and 4<g['rect'].width<10 and 4<g['rect'].height<9]
        out.append([m[1].strip(),m[2],hexc(s[0]['fill']) if s else None,l['b']])
    return out

def right(p, rec, warn):
    L=lines(p); acc=int(rec['accent'][1:],16); dr=p.get_drawings(); fills=[g for g in dr if g.get('fill') is not None and (g.get('fill_opacity') or 1)>.02]
    ims=p.get_image_info(xrefs=True)
    H={l['t']:l for l in L if l['f']=='XC' and l['c']==acc}
    B={}
    for l in L:
        if l['w'].startswith('Bold') and l['c']==INK and l['f']=='SC' and 7.9<l['z']<9.2 and l['b'][1]<300 and not l['t'].startswith('Exports'): B[re.sub(r'(at|in|,|since) .*','',l['t']).strip()]=l
    def body(h):
        hd=H.get(h)
        if not hd: warn('heading '+h); return []
        ls=sorted([l for l in L if (l['f'] in('S4','T3')) and abs(l['b'][0]-hd['b'][0])<4 or (l['f']=='S4' and hd['b'][0]-2<l['b'][0]<hd['b'][0]+245 and l['b'][1]>hd['b'][1])],key=lambda l:l['b'][1])
        ls=merge_rows([l for l in ls if l['b'][1]>hd['b'][1]+8]); out=[]
        ls.sort(key=lambda l:l['b'][1]); py=hd['b'][3]
        for l in ls:
            if l['b'][1]-py>16: break
            out.append(l); py=l['b'][3]
        return out
    rec['land']=join(body('The land')); pb=body('The people'); rec['people']=join(pb); eb=body('The economy'); rec['economy']=join(eb)
    pend=max((l['b'][3] for l in pb),default=0)
    # model
    timeline=[l for l in L if l['f']=='XC' and l['c']==INK and 380<l['b'][1]<470]
    left_im=[i for i in ims if i['bbox'][0]<372 and i['bbox'][1]<200 and i['bbox'][2]<390]
    if left_im:
        m=max(left_im,key=lambda i:i['width']*i['height']); rec['model']=dict(xref=m['xref'],px=[m['width'],m['height']],box=[round(v,1) for v in m['bbox']])
        rec['model']['tags']=[]
        for l in sorted([l for l in L if l['w'].startswith('Black') and l['b'][0]<380 and l['b'][1]<262],key=lambda l:l['b'][1]):
            t=rec['model']['tags']
            if t and abs(t[-1]['x']-(l['b'][0]+l['b'][2])/2)<60 and l['b'][1]-t[-1]['y']<10 and re.search(r'ft$|level$',l['t']): t[-1]['t']+=' '+l['t']; continue
            t.append(dict(t=l['t'],x=(l['b'][0]+l['b'][2])/2,y=l['b'][1]))
    else: warn('model')
    cap=sorted([l for l in L if l['c']==GREY and l['w'].startswith('Med') and l['b'][0]<40 and 90<l['b'][1]<275 and l['z']>6.5],key=lambda l:l['b'][1]); rec['modelCaption']=join(cap)
    # climate
    y=next((l for l in L if l['t'].startswith('The year in')),None)
    if y:
        ax=[l for l in L if 628<l['b'][0]<650 and 30<l['b'][1]<150 and l['c']==GREY]
        deg=[(num(l['t']),(l['b'][1]+l['b'][3])/2) for l in ax if '°' in l['t']]; rain=next((l for l in ax if re.search(r'in$',l['t'])),None)
        o=sorted([g['rect'] for g in fills if hexc(g['fill'])=='#d9602b' or (abs(g['fill'][0]-.85)<.02 and abs(g['fill'][1]-.38)<.02) if 640<g['rect'].x0<790 and g['rect'].y1<112 and g['rect'].width<12],key=lambda r:r.x0)
        bl=sorted([g['rect'] for g in fills if abs(g['fill'][0]-.13)<.02 and abs(g['fill'][2]-.71)<.02 and 640<g['rect'].x0<790 and g['rect'].y1<150 and g['rect'].width<12],key=lambda r:r.x0)
        if len(deg)>=2 and len(o)==12:
            (v1,y1),(v2,y2)=min(deg),max(deg); k=(v2-v1)/(y2-y1); rec['climate']=dict(city=y['t'][12:],hi=[round(v1+(r.y0-y1)*k) for r in o],lo=[round(v1+(r.y1-y1)*k) for r in o])
            if rain:
                mx=num(rain['t']); base=max([r.y1 for r in bl],default=136); hmax=max([base-r.y0 for r in bl],default=1); ax12=[0]*12; x0=o[0].x0; st=(o[11].x0-o[0].x0)/11
                for r in bl:
                    j=round(((r.x0+r.x1)/2-(o[0].x0+o[0].x1)/2)/st)
                    if 0<=j<12: ax12[j]=round(mx*(base-r.y0)/hmax,2)
                rec['climate']['rain']=ax12
        else: warn(f'climate {len(deg)} {len(o)}')
    else: warn('climate none')
    # how big
    hb=next((l for l in L if l['t']=='How big is it?'),None)
    if hb:
        t=[l for l in L if l['c']==GREY and abs(l['b'][0]-hb['b'][0])<3 and 0<l['b'][1]-hb['b'][1]<26 and l['w'].startswith('Med')]; rec['size']=join(sorted(t,key=lambda l:l['b'][1]))
        def path(g,ox,oy,s):
            out=[]; last=None
            for it in g['items']:
                if it[0]=='l': a,b=it[1],it[2]
                elif it[0]=='c': a,b=it[1],it[4]
                elif it[0]=='re': r=it[1]; out.append(f'M{(r.x0-ox)*s:.0f} {(r.y0-oy)*s:.0f}H{(r.x1-ox)*s:.0f}V{(r.y1-oy)*s:.0f}H{(r.x0-ox)*s:.0f}Z'); continue
                else: continue
                if last is None or abs(a.x-last.x)+abs(a.y-last.y)>.01: out.append(f'M{(a.x-ox)*s:.0f} {(a.y-oy)*s:.0f}')
                out.append(f'L{(b.x-ox)*s:.0f} {(b.y-oy)*s:.0f}'); last=b
            return ''.join(out)
        sh=[g for g in fills if g['rect'].x0>625 and g['rect'].x1<795 and g['rect'].y0>hb['b'][3]+6 and g['rect'].y1<276]
        if sh:
            x0=min(g['rect'].x0 for g in sh); y0=min(g['rect'].y0 for g in sh); x1=max(g['rect'].x1 for g in sh); y1=max(g['rect'].y1 for g in sh)
            me=[g for g in sh if hexc(g['fill'])==rec['accent']]; ot=[g for g in sh if g not in me]
            rec['sizeShapes']=dict(w=round((x1-x0)*10),h=round((y1-y0)*10),me=''.join(path(g,x0,y0,10) for g in me),other=''.join(path(g,x0,y0,10) for g in ot))
        else: warn('size shapes')
    else: warn('how big')
    # people bar
    prof=next((l for l in L if re.match(r'(West to east|South to north|North to south|East to west) at ',l['t'])),None); py=prof['b'][1] if prof else 270
    leg=[l for l in L if l['b'][0]>800 and pend-1<l['b'][1]<py-2 and l['f']=='SC' and l['w'].startswith('Med')]
    rec['faith']=[x[:3] for x in legend_items(sorted(merge_rows(leg),key=lambda l:(round(l['b'][1]/4),l['b'][0])),fills) if x[2]]
    # profile
    if prof:
        g=[g for g in fills if abs(g['fill'][0]-.54)<.02 and abs(g['fill'][1]-.42)<.02 and g['rect'].x0>795 and py<g['rect'].y0<275]
        ax=[l for l in L if l['b'][0]>1015 and py<l['b'][1]<275 and re.search(r'(ft|level)$',l['t'])]; ticks=sorted([(0 if 'sea' in l['t'] else num(l['t']),(l['b'][1]+l['b'][3])/2) for l in ax])
        if g and len(ticks)>=2 and ticks[-1][0]!=ticks[0][0]:
            (v1,y1),(v2,y2)=ticks[0],ticks[-1]; k=(v2-v1)/(y2-y1); segs=[]; X0=min(q['rect'].x0 for q in g); X1=max(q['rect'].x1 for q in g)
            grid=[q for q in dr if q['type']=='s' and len(q['items'])==1 and q['rect'].x0>795 and py<q['rect'].y0<275 and q['rect'].width>150]
            if grid: X0,X1=max(X0-3,grid[0]['rect'].x0),min(X1+3,grid[0]['rect'].x1)
            # axis text sits a little below its line, so lean on the grid lines when there are as many
            gy=sorted({round(q['rect'].y0,1) for q in grid},reverse=True)
            if len(gy)==len(ticks): y1,y2=gy[0],gy[-1]; k=(v2-v1)/(y2-y1)
            for q in g:
                pts=[]
                for it in q['items']:
                    if it[0]=='l': pts+=[it[1],it[2]]
                top={}
                for a in pts: 
                    xx=round((a.x-X0)/(X1-X0)*1000); v=round(v1+(a.y-y1)*k); top[xx]=v if abs(v)>abs(top.get(xx,0)) else top.get(xx,0)
                segs.append([[a,b] for a,b in sorted(top.items())])
            rec['profile']=dict(title=prof['t'],seg=segs,top=join([l for l in L if l['z']<6 and l['w'].startswith('Extra') and l['b'][0]>800 and py<l['b'][1]<275]),miles=next((l['t'] for l in L if re.search(r'miles?$',l['t']) and l['b'][0]>800 and l['z']<6),''))
        else: warn(f'profile {len(g)} {len(ticks)}')
    else: warn('profile none')
    # economy
    sec=next((l for l in L if l['t'] in('Economy by sector','What the economy is made of')),None); par=next((l for l in L if l['t']=='Who buys its exports'),None); el=next((l for l in L if re.match(r'Electricity, \d+',l['t'])),None)
    def rows(a,b):
        R=[l for l in L if a<l['b'][1]<b and 285<l['b'][0]<455 and l['f']=='SC']
        name=merge_rows([l for l in R if l['b'][0]<370 and l['w'].startswith('Med')]); val=[l for l in R if l['w'].startswith('Extra') and '%' in l['t']]; out=[]
        for v in sorted(val,key=lambda l:l['b'][1]):
            n=[x for x in name if abs(x['b'][1]-v['b'][1])<7]; out.append([join(sorted(n,key=lambda l:l['b'][1])),v['t']])
        return out
    if sec and sec['t']=='Economy by sector':
        ls=[l for l in L if 285<l['b'][0]<456 and sec['b'][3]<l['b'][1]<(par['b'][1]-1 if par else sec['b'][1]+55) and '%' in l['t']]
        rec['sectors']=[x[:3] for x in legend_items(sorted(ls,key=lambda l:(round(l['b'][1]/5),l['b'][0])),fills)]
    elif sec: rec['industries']=rows(sec['b'][3]-2,410)
    else: warn('sectors')
    if par: rec['partners']=rows(par['b'][3]-2,412)
    if el:
        ls=[l for l in L if 520<l['b'][0]<628 and el['b'][1]-4<l['b'][1]<405 and l['f']=='SC' and l['w'][:3] in('Med','Ext')]
        sw=sorted([g for g in fills if 520<g['rect'].x0<535 and 4<g['rect'].width<10 and el['b'][1]-6<g['rect'].y0<405],key=lambda g:g['rect'].y0); it=[]
        mid=lambda r:(r.y0+r.y1)/2
        own={id(l):min(range(len(sw)),key=lambda j:abs(mid(sw[j]['rect'])-(l['b'][1]+l['b'][3])/2)) for l in ls} if sw else {}
        for i,g in enumerate(sw):
            m=[l for l in ls if own[id(l)]==i]; nm=join([re.sub(r'\s*<?\d[\d.]*%$','',l['t']) for l in sorted(m,key=lambda l:l['b'][1]) if re.sub(r'\s*<?\d[\d.]*%$','',l['t'])]); pc=next((re.search(r'<?\d[\d.]*%',l['t'])[0] for l in m if re.search(r'<?\d[\d.]*%',l['t'])),None)
            it.append([nm,pc,hexc(g['fill'])])
        rec['power']=dict(year=int(el['t'][-4:]),mix=it)
        if any(not a or not b for a,b,_ in it): warn('power legend '+str(it))
    # a few small countries show land use in place of electricity
    us=next((l for l in L if l['t']=='Use of the land'),None)
    if us: rec['use']=[x[:3] for x in legend_items(sorted([l for l in L if 440<l['b'][0]<628 and us['b'][3]<l['b'][1]<us['b'][3]+48 and '%' in l['t']],key=lambda l:(round(l['b'][1]/5),l['b'][0])),fills)]
    ex=next((l for l in L if l['t'].startswith('Exports') and 380<l['b'][1]<415),None) or next((l for l in L if l['t'].startswith('Exports') and l['b'][0]<40),None)
    if ex:
        more=[l for l in L if l is not ex and abs(l['b'][0]-ex['b'][0])<3 and 0<l['b'][1]-ex['b'][1]<12 and l['f']=='SC']; rec['exports']=[x.strip() for x in join([ex]+more)[7:].split('·') if x.strip()]
    # ages
    ag=next((l for l in L if l['t']=='Everyone, by age'),None)
    if ag:
        lab=[l for l in L if re.fullmatch(r'\d+(\.\d+)?%',l['t']) and 630<l['b'][0]<790 and 375<l['b'][1]<412]; mx=num(lab[0]['t']) if lab else None
        ba=[q for q in dr if q['type']=='s' and len(q['items'])==2 and 630<q['rect'].x0<640 and q['rect'].y0>370]
        def side(lo,hi,c): return sorted([g['rect'] for g in fills if lo<=g['rect'].x0 and g['rect'].x1<=hi and ag['b'][3]<g['rect'].y0<400 and g['rect'].height<8 and abs(g['fill'][0]-c)<.02 and g['rect'].width>.01],key=lambda r:-r.y0)
        m,w=side(632,705,.13),side(717,790,.85)
        if mx and ba:
            wd=abs(ba[0]['items'][0][2].x-ba[0]['items'][0][1].x); f=lambda rs:[round(r.width/wd*mx,2) for r in rs]; rec['ages']=dict(men=f(m),women=f(w))
            if abs(len(m)-len(w))>1 or len(m)<15: warn(f'ages {len(m)} {len(w)}')
        else: warn('ages scale')
    else: warn('ages none')
    # population line
    po=next((l for l in L if l['t'].startswith('Population') and l['b'][0]>795),None)
    if po:
        yl=[(int(l['t']),(l['b'][0]+l['b'][2])/2) for l in L if re.fullmatch(r'(19|20|21)\d\d',l['t']) and l['b'][0]>795 and 375<l['b'][1]<412]
        def big(t):
            v=num(t); return v*({'bn':1e9,'m':1e6,'k':1e3}.get(re.sub(r'[\d.,]','',t).strip(),1))
        vl=sorted([(big(l['t']),(l['b'][1]+l['b'][3])/2) for l in L if l['b'][0]>1012 and po['b'][3]<l['b'][1]<388 and re.match(r'^[\d.,]+(bn|m|k)?$',l['t'])])
        base=[q for q in dr if q['type']=='s' and len(q['items'])==1 and q['rect'].x0>800 and q['rect'].y0>370 and q['rect'].y0<405]
        ln=[g for g in dr if g['type']=='s' and g.get('color') and hexc(g['color'])==rec['accent'] and g['rect'].x0>800 and po['b'][3]<g['rect'].y0<392 and len(g['items'])>3]
        gr=sorted([q['rect'].y0 for q in dr if q['type']=='s' and len(q['items'])==1 and q['rect'].x0>800 and po['b'][3]<q['rect'].y0<388 and q['rect'].width>150],reverse=True)
        gr=[g for g in gr if not base or abs(g-base[-1]['rect'].y0)>1]
        if ln and vl and base:
            by=base[-1]['rect'].y0; X0,X1=base[-1]['rect'].x0,base[-1]['rect'].x1
            y0v=1950 if '1950' in po['t'] else 1910; y1v=2100 if '2100' in po['t'] else 2026
            tv,ty=vl[-1]; ty=min(gr,key=lambda g:abs(g-ty)) if gr else ty; k=tv/(by-ty)
            def pts(items):
                o=[]
                for it in items:
                    if it[0]=='l': o+=[it[1],it[2]]
                    elif it[0]=='c': o+=[it[1],it[4]]
                d={}
                for a in o: d[round(y0v+(a.x-X0)/(X1-X0)*(y1v-y0v),1)]=round((by-a.y)*k)
                return sorted(d.items())
            main=pts(ln[0]['items']); rec['population']=dict(past=main)
            fut=[g for g in fills if hexc(g['fill'])==rec['accent'] and g['rect'].x0>850 and po['b'][3]<g['rect'].y0<388 and len(g['items'])>60]
            if fut and y1v==2100:
                # the forecast is a dotted line drawn as one shape: take the middle of each dot
                cur=[];dots=[];last=None
                for it in fut[0]['items']:
                    a=it[1]; b=it[4] if it[0]=='c' else it[2]
                    if last and abs(a.x-last.x)+abs(a.y-last.y)>.05: dots.append(cur); cur=[]
                    cur+=[a,b]; last=b
                dots.append(cur); q=sorted([(sum(a.x for a in c)/len(c),sum(a.y for a in c)/len(c)) for c in dots if c])
                f=[(round(y0v+(x-X0)/(X1-X0)*(y1v-y0v),1),round((by-y)*k)) for x,y in q]
                rec['population']['next']=[f[i] for i in sorted(set(list(range(0,len(f),max(1,len(f)//14)))+[len(f)-1]))]
            elif y1v==2100: warn('population forecast')
        else: warn(f'population {len(ln)} {len(vl)} {len(base)}')
    else: warn('population none')
    # timeline
    photos=sorted([i for i in ims if i['bbox'][1]>440 and i['bbox'][3]-i['bbox'][1]<100 and i['bbox'][0]<590],key=lambda i:i['bbox'][0])
    pt=min((i['bbox'][1] for i in photos),default=480); rec['timeline']=[]
    ty=[l for l in L if l['f'] in('XC','T3') and l['c']==INK and l['z']>8.2 and 395<l['b'][1]<440 and l['t']]
    ty=merge_rows(ty)
    # long dates are set in the ordinary face
    ty+= [l for l in L if l['f']=='SC' and l['c']==INK and l['z']>8 and 400<l['b'][1]<436 and l['w'][:3] in('Bla','Ext','Bol') and l not in ty and not l['t'].startswith('Exports')]
    for l in sorted(ty,key=lambda l:l['b'][0]):
        t=[x for x in L if x['f'] in('SC','T3') and x['w'].startswith('Med') and abs(x['b'][0]-l['b'][0])<4 and l['b'][3]<x['b'][1]+3<pt+3 and x['z']>7]
        rec['timeline'].append([l['t'],join(sorted(merge_rows(t),key=lambda x:x['b'][1]))])
    if len(rec['timeline'])<7 or any(not b for a,b in rec['timeline']): warn(f"timeline {len(rec['timeline'])}")
    # photographs and things
    bot=next((g['rect'].y0 for g in fills if g['rect'].width>1000 and 590<g['rect'].y0<650 and g['rect'].height<4),612); rec['photos']=[]; rec['things']=[]
    caps=[l for l in L if l['w'].startswith('Extra') and l['c']==INK and 8.2<l['z']<9.6 and l['f']=='SC']
    def caption(x0,x1,y0,y1):
        n=[l for l in L if (l in caps or (l['f']=='T3' and l['c']==INK)) and x0-3<=l['b'][0]<=x1 and y0<l['b'][1]<y1]
        d=[l for l in L if l['c']==0x33414d and x0-3<=l['b'][0]<=x1 and y0<l['b'][1]<y1 and l['f'] in('SC','T3')]
        ls=sorted(merge_rows(n+d),key=lambda l:l['b'][1]); name=[];desc=[]
        for l in ls:
            for s in l['s']:
                (name if s['w'].startswith('Extra') or s['c']==INK else desc).append(s['t'])
            desc.append(' ')
        return join([''.join(name)]),re.sub(r'(\w)- (?=\w)',r'\1-',re.sub(r'\s+',' ',''.join(desc)).strip())
    for i in photos[:5]:
        b=i['bbox']; n,d=caption(b[0],b[2]+2,b[3]-1,bot+1); ok=i['width']>100; rec['photos'].append(dict(xref=i['xref'] if ok else 0,px=[i['width'],i['height']],name=n,text=d)); ok or warn('MISSING photo '+n)
        if not n or not d: warn('photo caption')
    if len(rec['photos'])!=5: warn(f"photos {len(rec['photos'])}")
    mx=rec.get('model',{}).get('xref')
    for i in sorted([i for i in ims if i['xref']!=mx and i not in photos[:5]],key=lambda i:(i['bbox'][1]>400,i['bbox'][0])):
        b=i['bbox']; cx=(b[0]+b[2])/2
        if b[1]<300: x0,x1,y0,y1=374,626,b[3]-14,275
        else: x0=716 if cx<882 else 886; x1=x0+162; y0=b[3]-14; y1=bot+1
        c=[l for l in caps if y0<l['b'][1]<y1 and x0-4<=l['b'][0]<=x0+120]
        if c: x0=min(l['b'][0] for l in c)
        n,d=caption(x0,x1,y0,y1)
        if not n: warn('thing caption')
        ok=i['width']>60; ok or warn('MISSING thing '+n); rec['things'].append(dict(xref=i['xref'] if ok else 0,px=[i['width'],i['height']],name=n,text=d,where='land' if b[1]<300 else 'life'))
    # a caption whose picture is not in the file still belongs to the page
    if not any(t['where']=='land' for t in rec['things']) and any(374<=l['b'][0]<=380 and 235<l['b'][1]<270 for l in caps):
        n,d=caption(374,626,235,275); warn('MISSING thing '+n); rec['things'].append(dict(xref=0,px=[0,0],name=n,text=d,where='land'))
    # bottom band, read column by column
    cols=collections.defaultdict(list)
    for l in L:
        if l['b'][1]>bot+2 and l['b'][1]<697 and l['b'][0]>30 and l['b'][0]<1050 and l['f'] in('SC','T3') and l['d'][0]>.9: cols[min([33,204,374,545,716,887],key=lambda x:abs(x-l['b'][0]))].append(l)
    sect=None; bag=collections.OrderedDict(); prev=None
    for x in sorted(cols):
        prev=None
        for l in sorted(merge_rows(cols[x]),key=lambda l:l['b'][1]):
            sp=l['s']
            if sp[0]['c']==acc:
                sect=''.join(s['t'] for s in sp if s['c']==acc).strip(); bag.setdefault(sect,[]); rest=''.join(s['t'] for s in sp if s['c']!=acc).strip()
                if rest: bag[sect].append([rest])
                prev=l if rest else None; continue
            if not sect: continue
            new=prev is None or l['b'][1]-prev['b'][1]>l['z']*1.55 or sp[0]['w'].startswith('Extra')
            if new and prev is None and bag[sect] and x!=min(cols) and not re.search(r'[.!?”)]$',' '.join(bag[sect][-1]) ) and not sp[0]['w'].startswith('Extra') and sect=='Worth knowing': new=False
            if new and sect=='People to know' and not sp[0]['w'].startswith('Extra'): new=False
            if new: bag[sect].append([])
            if sect=='People to know' and sp[0]['w'].startswith('Extra'):
                nm=''.join(s['t'] for s in sp if s['w'].startswith('Extra')).strip(); dt=''.join(s['t'] for s in sp if s['c']==GREY).strip(); rs=''.join(s['t'] for s in sp if not s['w'].startswith('Extra') and s['c']!=GREY); bag[sect][-1]=['\x01'+nm+'\x01'+dt.strip(' ,')+'\x01',rs.strip(' ,')]
            else: bag[sect][-1].append(l['t'])
            prev=l
    rec['life']={k:join([y for x in v for y in x]) for k,v in bag.items() if k in('On the table','In the ears','On the calendar','At play')}
    rec['worth']=[join(v) for v in bag.get('Worth knowing',[])]; rec['folk']=[]
    for v in bag.get('People to know',[]):
        s=join(v)
        if s.startswith('\x01'): _,n,d,r=s.split('\x01'); rec['folk'].append([n,d.strip(),r.strip(' ,')])
        else: warn('person '+s[:30])
    for k in('On the table','In the ears','On the calendar','At play'):
        if not rec['life'].get(k): warn('life '+k)
    if len(rec['worth'])<2: warn(f"worth {len(rec['worth'])}")
    if len(rec['folk'])<2: warn(f"folk {len(rec['folk'])}")

def one(a):
    pdf,name,cont,pg=a; d=pymupdf.open(pdf); st=cont=='The 50 states'; w=[]
    rec=dict(name=name,slug=slug(name),kind='state' if st else 'country',continent=cont,page=pg)
    try: left(d[pg-1],rec,w.append)
    except Exception as e: w.append(f'LEFT {type(e).__name__} {e} line {e.__traceback__.tb_next.tb_lineno if e.__traceback__.tb_next else 0}')
    try: right(d[pg],rec,w.append)
    except Exception as e: w.append(f'RIGHT {type(e).__name__} {e} line {e.__traceback__.tb_next.tb_lineno if e.__traceback__.tb_next else 0}')
    return rec,w

def tables(d,n):
    L=lines(d[n-1]); heads=[l for l in L if l['c'] not in(INK,GREY) and 9<l['z']<14 and l['f'] in('SC','XC','T3')]; heads=merge_rows(heads); out=[]
    for h in sorted(heads,key=lambda l:(round(l['b'][1]/20),l['b'][0])):
        ny=min([x['b'][1] for x in heads if x['b'][1]>h['b'][1]+20],default=690)
        r=[l for l in L if h['b'][0]-3<=l['b'][0]<h['b'][0]+155 and h['b'][3]<l['b'][1]<ny and l['c']==INK]
        nm=[l for l in r if abs(l['b'][0]-h['b'][0])<4]; out.append(dict(title=h['t'],rows=[[a['t'],next((v['t'] for v in r if v is not a and abs(v['b'][1]-a['b'][1])<4),'')] for a in sorted(nm,key=lambda l:l['b'][1])]))
    return out

def credits(d,names):
    got=collections.OrderedDict(); cur=None
    for n in range(514,d.page_count+1):
        L=[l for l in lines(d[n-1]) if 95<l['b'][1]<695]; cols=collections.defaultdict(list)
        for l in L: cols[round((l['b'][0]-38)/169.6)].append(l)
        for c in sorted(cols):
            for l in sorted(merge_rows(cols[c],1.5),key=lambda l:l['b'][1]):
                if l['z']>6.8 and l['w'].startswith('Bold') and l['t'] in names or (l['z']>6.8 and l['w'].startswith('Bold')):
                    cur=l['t']; k=cur
                    while k in got: k+=' (state)'
                    cur=k; got[cur]=[]; continue
                if cur is None: continue
                b=''.join(s['t'] for s in l['s'] if s['w'].startswith('Bold')).strip(); r=''.join(s['t'] for s in l['s'] if not s['w'].startswith('Bold')).strip()
                if b: got[cur].append([b,r])
                elif got[cur]: got[cur][-1][1]=join([got[cur][-1][1],r])
    return got

if __name__=='__main__':
    pdf,out=sys.argv[1:3]; only=set(sys.argv[3:]); d=pymupdf.open(pdf); jobs=[]; cont=None
    for lv,t,pg in d.get_toc():
        if lv==1: cont=t
        elif not only or t in only: jobs.append((pdf,t,cont,pg))
    with ProcessPoolExecutor(max(2,(os.cpu_count() or 4)-2)) as ex: res=list(ex.map(one,jobs,chunksize=1 if only else 4))
    places=[r for r,_ in res]; tally=collections.Counter()
    for r,w in res:
        for x in w: tally[x.split(' ')[0]]+=1; print(f"{r['page']:>3} {r['name']}: {x}")
    json.dump(places,open(f'{out}/places.json','w'),ensure_ascii=False)
    json.dump(dict(world=tables(d,5),states=tables(d,6)),open(f'{out}/figures.json','w'),ensure_ascii=False)
    json.dump(credits(d,{r['name'] for r in places}),open(f'{out}/credits.json','w'),ensure_ascii=False)
    json.dump(dict(howto=[(l['f'],round(l['z'],1),l['t'],[round(v) for v in l['b']]) for l in lines(d[1])]),open(f'{out}/front.json','w'),ensure_ascii=False)
    print(len(places),dict(tally))
