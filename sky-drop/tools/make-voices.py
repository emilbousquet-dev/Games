# The program that made js/voices.js with the free voice pack Kokoro-82M (Apache License 2.0) and sherpa-onnx. You don't need it to play!
# python make-voices.py <folder of the voice pack kokoro-multi-lang-v1_0> <folder for the sounds>
import sherpa_onnx as so, numpy as np, subprocess, os, base64, json, sys
K=sys.argv[1]+'/'; OUT=sys.argv[2]+'/'; os.makedirs(OUT,exist_ok=True)
def tts(lang=''):
    k=dict(model=K+'model.onnx',voices=K+'voices.bin',tokens=K+'tokens.txt',data_dir=K+'espeak-ng-data',dict_dir=K+'dict',lexicon=K+'lexicon-us-en.txt,'+K+'lexicon-zh.txt')
    if lang: k['lang']=lang; k['lexicon']=''
    try: m=so.OfflineTtsKokoroModelConfig(**k)
    except TypeError: k.pop('dict_dir'); m=so.OfflineTtsKokoroModelConfig(**k)
    return so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(kokoro=m,num_threads=2)))
en=tts(); W=[3,2,9,20,21,7]; M=[16,14,26,11,24,12]; lines=[]
def add(what,who,sid,text,speed=1.0,pitch=1.0,e='en'): lines.append((what,who,sid,text,speed,pitch,e))
add('ready','pilot',17,'You ready?',0.95); add('ready','pilot',17,'Okay, you ready?',1.0); add('ready','pilot',17,'Ready to jump?',1.0)
for t in ["Yeah, I'm ready!","Yeah! I'm ready!","Yes! Let's go!"]: add('yes','you',18,t,1.05)
add('oof','you',18,'Oof!',0.9); add('oof','you',18,'Ouch!',1.0)
E_=["Excuse me!","Excuse me, please!","Oh, sorry!","Hey, excuse me!"]; C=["Woo! Woo!","Yeah!","Bravo!","Wow!","Amazing!","Yay!","Nice landing!","Woo!"]
for i,s in enumerate(W):
    for j in (0,1): add('excuse','woman',s,E_[(i+j*2)%4],1.0)
    for j in (0,1,2): add('cheer','woman',s,C[(i+j*3)%8],1.0)
for i,s in enumerate(M):
    for j in (0,1): add('excuse','man',s,E_[(i+1+j*2)%4],1.0)
    for j in (0,1,2): add('cheer','man',s,C[(i+1+j*3)%8],1.0)
for i,s in enumerate([10,4]):
    for j in (0,1): add('excuse','kid',s,E_[(i+j)%4],0.95,1.24)
    for j in (0,1,2): add('cheer','kid',s,C[(i*2+j*3)%8],0.95,1.24)
for t in ['Pardon!','Oh, pardon!']: add('excuse','woman',30,t)
for t in ['Bravo!','Woo!']: add('cheer','woman',30,t)
out=[]
for n,(what,who,sid,text,speed,pitch,e) in enumerate(lines):
    a=en.generate(text,sid=sid,speed=speed); s=np.array(a.samples,dtype=np.float32); r=a.sample_rate
    if not len(s): print('EMPTY',text,sid); continue
    lv=np.abs(s); on=np.where(lv>0.02*lv.max())[0]; s=s[max(0,on[0]-int(r*.02)):min(len(s),on[-1]+int(r*.08))]; f=int(r*.03); s[-f:]*=np.linspace(1,0,f); s=s/max(1e-4,np.sqrt(np.mean(s**2)))*0.13; s=np.clip(s,-0.98,0.98)
    wav=OUT+f'{n}.f32'; s.tofile(wav); mp3=OUT+f'{n}.mp3'; af=f'asetrate={int(r*pitch)},aresample=24000' if pitch!=1 else 'anull'
    subprocess.run(['ffmpeg','-y','-loglevel','error','-f','f32le','-ar',str(r),'-ac','1','-i',wav,'-af',af,'-ar','24000','-b:a','40k','-write_xing','0','-map_metadata','-1','-fflags','+bitexact',mp3],check=True)
    b=open(mp3,'rb').read(); out.append([what,who,text,base64.b64encode(b).decode()]); print(n,what,who,sid,text,round(len(s)/r,2),'s',len(b),flush=True)
open(OUT+'voices.js','w').write('SD.VOICES = [\n'+',\n'.join(json.dumps(x,ensure_ascii=False) for x in out)+'\n];\n'); print('total',sum(len(o[3]) for o in out))
