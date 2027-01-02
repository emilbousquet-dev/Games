# Downloads the plant map (CoSIA) and the laser heights (LiDAR HD) of Paris, (c) IGN, French Open Licence 2.0.
# python get-ground.py <folder> <meters per pixel> west east south north (meters from the Eiffel Tower) <downloads at the same time>
# We used: one 1 -5600 10400 -6000 6000 5   and   two 2 -10000 16000 -10200 11800 5
import sys,os,math,time,io,urllib.request,concurrent.futures as cf
import numpy as np
from PIL import Image
LON,LAT=2.2945,48.8584; KX=111320*math.cos(math.radians(LAT)); KY=110574
name,S,W,E,So,N=sys.argv[1],float(sys.argv[2]),*map(float,sys.argv[3:7]); P=2000; D=P*S
LAY={'mnh':('IGNF_LIDAR-HD_MNH_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G','image/x-bil%3Bbits=32'),'cosia':('IGNF_COSIA_2021-2023','image/png')}
COL=np.array([(206,112,121),(166,170,183),(152,119,82),(51,117,161),(76,145,41),(140,215,106),(24,74,54),(181,195,53)],'i4')
def job(t):
    k,i,j=t; f=f'{name}/{k}_{i}_{j}.npy'
    if os.path.exists(f): return 0
    w=W+i*D; n=N-j*D; b=f"{LAT+(n-D)/KY},{LON+w/KX},{LAT+n/KY},{LON+(w+D)/KX}"; l,fm=LAY[k]
    u=f"https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS={l}&STYLES=&CRS=EPSG:4326&BBOX={b}&WIDTH={P}&HEIGHT={P}&FORMAT={fm}"
    for q in range(5):
        try:
            d=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0 (compatible; map-fetch)'}),timeout=80).read()
            if k=='mnh': a=np.clip(np.nan_to_num(np.frombuffer(d,'<f4').reshape(P,P))*10,0,4000).astype('u2')
            else: a=np.asarray(Image.open(io.BytesIO(d)).convert('RGB')).copy()
            np.save(f,a); return len(d)
        except Exception as ex: err=ex; time.sleep(2*(q+1))
    print('BAD',t,err,flush=True); return 0
os.makedirs(f'{name}',exist_ok=True); todo=[(k,i,j) for k in LAY for i in range(math.ceil((E-W)/D)) for j in range(math.ceil((N-So)/D))]; t=time.time(); print(len(todo),flush=True); m=0
with cf.ThreadPoolExecutor(int(sys.argv[7])) as ex:
    for q,r in enumerate(ex.map(job,todo)): m+=r; (q%8==7) and print(q+1,round(m/1e6),'MB',round(time.time()-t),'s',flush=True)
print('DONE',round(time.time()-t),'s')
