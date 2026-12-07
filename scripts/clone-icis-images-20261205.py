import sqlite3, re, unicodedata, os, csv, json, urllib.request, concurrent.futures, hashlib
ICIS='/var/APP-KATALOG-GUDANG-IKARAL/icis-app-katalog-update-versi/apps/backend/production.db'
MK='/opt/marketing-ikaral/.data/ikaral.db'
OUT='/opt/marketing-ikaral/public/product-images'
os.makedirs(OUT, exist_ok=True)

def norm(s):
    s=unicodedata.normalize('NFKD',str(s or '')).encode('ascii','ignore').decode().lower()
    s=re.sub(r'\b-pl\b',' ',s); s=re.sub(r'[^a-z0-9]+',' ',s)
    return ' '.join(s.split())
def slug(s):
    s=unicodedata.normalize('NFKD',str(s or '')).encode('ascii','ignore').decode().lower()
    s=re.sub(r'[^a-z0-9]+','-',s).strip('-')
    return s[:70].strip('-')
def fname(sku,name):
    a=re.sub(r'[^A-Za-z0-9]+','-',str(sku)).strip('-').lower()
    return f'{a}-{slug(name)}.webp'[:120]

ic=sqlite3.connect(ICIS); ic.row_factory=sqlite3.Row
mk=sqlite3.connect(MK); mk.row_factory=sqlite3.Row
master={norm(x['name']):x for x in ic.execute('SELECT name,catalogProductId FROM MasterItem').fetchall()}
prod={x['id']:x for x in ic.execute('SELECT id,name FROM Product').fetchall()}
imgs={}
for im in ic.execute('SELECT productId,watermarkedUrl,originalUrl,isPrimary,"order" FROM ProductImage ORDER BY isPrimary DESC, "order" ASC'):
    imgs.setdefault(im['productId'],[]).append(dict(im))
rows=mk.execute('SELECT sku,name FROM products WHERE active=1 ORDER BY sku').fetchall()
jobs=[]
for r in rows:
    m=master.get(norm(r['name']))
    pid=m['catalogProductId'] if m else None
    im=(imgs.get(pid) or [None])[0] if pid else None
    url=(im or {}).get('watermarkedUrl') or (im or {}).get('originalUrl')
    jobs.append({'sku':r['sku'],'name':r['name'],'url':url,'file':fname(r['sku'],r['name'])})
print('total',len(jobs),'with_url',sum(1 for j in jobs if j['url']))

def dl(url,path):
    req=urllib.request.Request(url,headers={'User-Agent':'iKARAL-Marketing/1.0'})
    with urllib.request.urlopen(req,timeout=30) as r:
        data=r.read(12*1024*1024)
        ct=r.headers.get('content-type','')
    if len(data)<2000 or 'image' not in ct: raise ValueError(f'bad content {ct} {len(data)}')
    open(path,'wb').write(data); return len(data)

cache={}
def work(j):
    if not j['url']: return {**j,'status':'no_image','bytes':0}
    try:
        if j['url'] not in cache:
            tmp=os.path.join(OUT,'.'+hashlib.sha1(j['url'].encode()).hexdigest()+'.tmp')
            n=dl(j['url'],tmp); cache[j['url']]=(n,tmp)
        n,tmp=cache[j['url']]
        dst=os.path.join(OUT,j['file'])
        if not os.path.exists(dst):
            try: os.link(tmp,dst)
            except Exception: open(dst,'wb').write(open(tmp,'rb').read())
        return {**j,'status':'ok','bytes':n}
    except Exception as e:
        return {**j,'status':'fail','bytes':0,'error':str(e)[:120]}

res=[]
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
    for i,x in enumerate(ex.map(work,jobs),1):
        res.append(x)
        if i%50==0: print('progress',i,'ok',sum(1 for y in res if y['status']=='ok'),'no',sum(1 for y in res if y['status']=='no_image'),'fail',sum(1 for y in res if y['status']=='fail'))
for f in os.listdir(OUT):
    if f.endswith('.tmp'): os.remove(os.path.join(OUT,f))

man='/opt/marketing-ikaral/.data/product-images-20261205'
os.makedirs(man,exist_ok=True)
with open(os.path.join(man,'manifest.csv'),'w',newline='') as fh:
    w=csv.DictWriter(fh,fieldnames=['sku','name','file','status','bytes','url','error']); w.writeheader()
    for x in res: w.writerow({'sku':x['sku'],'name':x['name'],'file':x['file'] if x['status']=='ok' else '', 'status':x['status'],'bytes':x['bytes'],'url':x['url'] or '','error':x.get('error','')})
print(json.dumps({'total':len(res),'ok':sum(1 for x in res if x['status']=='ok'),'no_image':sum(1 for x in res if x['status']=='no_image'),'fail':sum(1 for x in res if x['status']=='fail'),'manifest':man},indent=1))
