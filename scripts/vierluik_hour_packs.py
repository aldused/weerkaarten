#!/usr/bin/env python3
'''Publish lossless, independently compressed forecast hours from the existing
public, version-verified model assets. Original products never change.
The dedicated prefix retains one pack/index per field (bounded storage).
'''
import argparse
import concurrent.futures
import fcntl
import gzip
import json
import os
import pathlib
import re
import struct
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

BASE = 'https://harmonie-data.weerlab.nl/'
REMOTE = 'r2:weerlab-harmonie/vierluik-uren/'
RCLONE = '/opt/homebrew/bin/rclone'
MODELS = ('harmonie', 'harmonie46', 'icond2', 'icond2ruc')
FIELDS = ('windstoten_hr','wind_hr','bewolking_hr','temp_hr','neerslag','cumul',
          'zicht_hr','wolkenbasis_hr','radar','windstoten','wind','druk','bewolking',
          'temp','zicht','wolkenbasis','dauwpunt','zon','temperature_850hPa',
          'snow_depth','cloud_total','cape')
FILE = re.compile(r'^(?:harmonie(?:46)?_(?:data|native)_|wolken_native_|icond2(?:ruc)?_data_)[a-z0-9_]+\.bin$')
CLOUD_SLOT = re.compile(r'^(icond2(?:ruc)?_data_wolkenbasis)_\d{10}_[a-f0-9]{12}\.bin$')
MAX_BYTES = 400 * 1024**2

def slot_for(name):
    return CLOUD_SLOT.sub(r'\1.bin', name)

def clean_etag(value):
    return (value or '').removeprefix('W/')

def request(path, method='GET', etag=None):
    url = BASE + urllib.parse.quote(path, safe='/')
    headers = {'User-Agent': 'Mozilla/5.0 (Weerlab forecast publisher)', 'Accept-Encoding': 'gzip', 'Cache-Control': 'no-cache'}
    if etag:
        headers['If-Match'] = etag
    return urllib.request.urlopen(urllib.request.Request(url, headers=headers, method=method), timeout=90)

def json_read(path):
    with request(path) as r:
        body = r.read(2*1024**2+1)
        if r.headers.get('Content-Encoding') == 'gzip':
            body = gzip.decompress(body)
        return json.loads(body)

def object_head(path):
    with request(path, 'HEAD') as r:
        return clean_etag(r.headers.get('ETag')), int(r.headers.get('Content-Length', 0))

def read_source(name, etag):
    with request(name, etag=etag) as r:
        if clean_etag(r.headers.get('ETag')) != etag:
            raise ValueError('Bronversie inmiddels gewijzigd')
        payload = r.read(MAX_BYTES+1)
        if len(payload) > MAX_BYTES:
            raise ValueError('Bron te groot')
        if r.headers.get('Content-Encoding') == 'gzip' or payload[:2] == b'\x1f\x8b':
            payload = gzip.decompress(payload)
        if len(payload) > MAX_BYTES:
            raise ValueError('Bron te groot')
        return payload

def pack_bytes(payload, info, meta, output):
    if len(payload) < 16:
        raise ValueError('Bronkop ontbreekt')
    header=payload[:16]
    nl,no,nt,nc=struct.unpack_from('<HHHH',header)
    dtype=header[8]
    grid=info.get('grid') or meta['grid']
    if (nl,no,nc,nt)!=(grid['n_lat'],grid['n_lon'],info['components'],len(meta['tijden'])) or dtype not in (0,1,2) or not (2<=nl and 2<=no and 0<nt<=400 and 1<=nc<=3 and nl*no<=1000000):
        raise ValueError('Rooster wijkt af van bronmetadata')
    size=nl*no*nc*(4 if dtype==0 else 1)
    if len(payload)!=16+size*nt:
        raise ValueError('Onvolledig modelbestand')
    offsets=[0]
    with open(output,'wb') as f:
        for i in range(nt):
            raw=payload[16+i*size:16+(i+1)*size]
            blob=gzip.compress(raw,compresslevel=3,mtime=0)
            if gzip.decompress(blob)!=raw:
                raise ValueError('Verliesloze controle mislukt')
            f.write(blob)
            offsets.append(offsets[-1]+len(blob))
    return list(header),offsets

def upload(file,key,content_type):
    subprocess.run([RCLONE,'copyto',str(file),REMOTE+key,'--ignore-times',
                    '--header-upload','Cache-Control: no-store',
                    '--header-upload','Content-Type: '+content_type,
                    '--no-traverse','--retries','2'],check=True,timeout=240,
                   stdout=subprocess.DEVNULL)

def publish_one(task):
    name,info,meta=task
    slot=slot_for(name)
    index_key=slot+'.json'
    pack_key=slot+'.pack'
    try:
        etag,_=object_head(name)
        if not etag:
            raise ValueError('ETag ontbreekt')
        try:
            old=json_read('vierluik-uren/'+index_key)
            if old['file']==name and old['sourceEtag']==etag:
                pe,ps=object_head('vierluik-uren/'+pack_key)
                if pe==old['packEtag'] and ps==old['offsets'][-1]:
                    return (name,'current',0,0)
        except (urllib.error.HTTPError,ValueError,KeyError,IndexError):
            pass
        payload=read_source(name,etag)
        with tempfile.TemporaryDirectory(prefix='weerlab-hour-pack-') as d:
            pack=pathlib.Path(d)/'hours.pack'
            header,offsets=pack_bytes(payload,info,meta,pack)
            del payload
            # A source run may advance while we build: recheck the original.
            if object_head(name)[0]!=etag:
                return (name,'changed',0,0)
            upload(pack,pack_key,'application/octet-stream')
            pack_etag,pack_size=object_head('vierluik-uren/'+pack_key)
            if not pack_etag or pack_size!=offsets[-1]:
                raise ValueError('Uurbestand niet volledig gepubliceerd')
            index=pathlib.Path(d)/'index.json'
            index.write_text(json.dumps({'schema':1,'file':name,'sourceEtag':etag,
                                         'packEtag':pack_etag,'header':header,
                                         'offsets':offsets},separators=(',',':')))
            upload(index,index_key,'application/json')
            check=json_read('vierluik-uren/'+index_key)
            if check!=json.loads(index.read_text()):
                raise ValueError('Uurindex niet teruggelezen')
            return (name,'published',len(offsets)-1,pack_size)
    except Exception as error:
        return (name,'fallback: '+str(error)[:160],0,0)

def tasks(models):
    all_fields=[]
    for model in models:
        try:
            meta=json_read(model+'_canvas_meta.json')
        except Exception as error:
            print(model,'metadata niet beschikbaar:',str(error)[:100],flush=True)
            continue
        for rank,field in enumerate(FIELDS):
            info=meta.get('parameters',{}).get(field) or {}
            name=info.get('file','')
            if FILE.fullmatch(name):
                all_fields.append((rank,(name,info,meta)))
    seen=set()
    for _,task in sorted(all_fields,key=lambda x:x[0]):
        name=slot_for(task[0])
        if name not in seen:
            seen.add(name)
            yield task

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--models',nargs='+',choices=MODELS,default=MODELS)
    parser.add_argument('--only',nargs='+')
    parser.add_argument('--workers',type=int,default=3)
    args=parser.parse_args()
    lock=pathlib.Path(tempfile.gettempdir())/'weerlab-vierluik-hour-packs.lock'
    with lock.open('w') as f:
        try: fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            print('Uurblokken: vorige run nog actief',flush=True)
            return
        selected=[t for t in tasks(args.models) if not args.only or t[0] in args.only]
        started=time.monotonic()
        published=0; fallback=0; total=0
        with concurrent.futures.ThreadPoolExecutor(max_workers=max(1,min(3,args.workers))) as pool:
            for name,status,steps,size in pool.map(publish_one,selected):
                if status!='current': print(name,status,steps,size,flush=True)
                published+=status=='published'; fallback+=status.startswith('fallback'); total+=size
        print(json.dumps({'checked':len(selected),'published':published,'fallback':fallback,
                          'bytes':total,'seconds':round(time.monotonic()-started,1)}),flush=True)

if __name__=='__main__':
    main()
