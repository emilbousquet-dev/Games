# Downloads the aerial photos of Paris (BD ORTHO 2021, (c) IGN, Licence Ouverte 2.0) into a folder called "tiles".
# python get-photos.py zoom west east south north (meters from the Eiffel Tower) [e = only an oval around Paris]
# We used: 15 -10000 15500 -10200 10200,  17 -4900 11900 -6800 6600 e,  17 -6200 -2600 2200 5200,  18 -2860 2860 -2860 2860,  18 2110 3545 -10 1425,  18 2820 4250 -715 715,  18 3525 4960 -1425 10,  18 2820 4250 2110 3545
import sys,os,math,time,urllib.request,concurrent.futures as cf
LON,LAT=2.2945,48.8584; KX=111320*math.cos(math.radians(LAT)); KY=110574
z=int(sys.argv[1]); W,E,S,N=map(float,sys.argv[2:6]); ell=len(sys.argv)>6
def tile(lon,lat): n=2**z; return (lon+180)/360*n,(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n
x0,y0=tile(LON+W/KX,LAT+N/KY); x1,y1=tile(LON+E/KX,LAT+S/KY); todo=[]
for x in range(int(x0),int(x1)+1):
    for y in range(int(y0),int(y1)+1):
        if ell:
            e=W+(x+.5-x0)/(x1-x0)*(E-W); n=N+(y+.5-y0)/(y1-y0)*(S-N)
            if ((e-3500)/7900)**2+((n+200)/6700)**2>1: continue
        if not os.path.exists(f'tiles/{z}_{x}_{y}.jpg'): todo.append((x,y))
def get(t):
    x,y=t; u=f"https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS2021&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}"
    for k in range(5):
        try:
            d=urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"Mozilla/5.0 (compatible; map-fetch)"}),timeout=30).read(); open(f'tiles/{z}_{x}_{y}.jpg','wb').write(d); return len(d)
        except Exception as ex: err=ex; time.sleep(1.5*(k+1))
    return -1
os.makedirs('tiles',exist_ok=True); t=time.time(); print('todo',len(todo),flush=True); ok=bad=size=0
with cf.ThreadPoolExecutor(14) as ex:
    for r in ex.map(get,todo):
        if r<0: bad+=1
        else: ok+=1; size+=r
        if (ok+bad)%500==0: print(z,ok,bad,round(size/1e6),'MB',round(time.time()-t),'s',flush=True)
print(z,'DONE ok',ok,'bad',bad,round(size/1e6),'MB',round(time.time()-t),'s',flush=True)
