#!/usr/bin/env python3
"""Archive a single complete De Bilt 00 UTC IFS-ENS six-panel forecast daily."""
from __future__ import annotations
import argparse, datetime as dt, fcntl, gzip, json, math, re, subprocess, tempfile
from pathlib import Path
RCLONE='/opt/homebrew/bin/rclone'
ROOT='r2:weerlab-data/'
PREFIX='pluimarchief/'
INDEX=PREFIX+'debilt-00-index.json'
REQUIRED={'temperature_2m','precipitation','wind_speed_10m','wind_gusts_10m','snowfall'}
TOKEN=re.compile(r'\d{8}T00')
def cli(*args):
    return subprocess.run([RCLONE,*args],check=True,capture_output=True,timeout=180).stdout
def read(key):return cli('cat',ROOT+key)
def decode(raw):return json.loads(gzip.decompress(raw) if raw[:2]==b'\x1f\x8b' else raw)
def parse_token(token):
    if not TOKEN.fullmatch(token):raise ValueError('Alleen 00 UTC')
    return dt.datetime.strptime(token,'%Y%m%dT%H').replace(tzinfo=dt.timezone.utc)
def validate(raw,token):
    d=decode(raw);date=parse_token(token);start=int(date.timestamp()*1000)
    if d.get('schema')!=1 or d.get('run')!=date.isoformat().replace('+00:00','Z') or (d.get('latitude'),d.get('longitude'))!=(52.0,5.25):raise ValueError('Verkeerd run/gridpunt')
    if d.get('times_ms') != [start+i*3600000 for i in range(361)]:raise ValueError('Onvolledige 15-daagse tijdas')
    m=d.get('members',{})
    if not REQUIRED.issubset(m):raise ValueError('Zesluik-kernvelden ontbreken')
    for field in REQUIRED:
        rows=m[field]
        if len(rows)!=51 or any(len(row)!=361 or any(not isinstance(v,(float,int)) or not math.isfinite(v) for v in row) for row in rows):raise ValueError('Onvolledige leden '+field)
    return dict(run=d['run'],hours=360,fields=sorted(m),path=PREFIX+token+'/debilt.json')
def token_from(run):return run[:10].replace('-','')+'T'+run[11:13]
def upload_index(index):
    with tempfile.TemporaryDirectory() as temp:
        p=Path(temp)/'index.json';p.write_text(json.dumps(index,separators=(',',':')))
        cli('copyto',str(p),ROOT+INDEX,'--header-upload','Content-Type: application/json','--header-upload','Cache-Control: public, max-age=60')
    if decode(read(INDEX))!=index:raise ValueError('Index kon niet teruggelezen worden')
def main():
    parser=argparse.ArgumentParser();parser.add_argument('--initialize',action='store_true');parser.add_argument('--checkpoint',action='append',default=[]);args=parser.parse_args()
    with open('/tmp/weerlab-debilt-00-archief.lock','a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        raw=read(INDEX)
        if raw:
            index=decode(raw)
            if index.get('schema')!=1 or index.get('station')!='debilt' or index.get('cycle')!='00':raise ValueError('Onverwacht indexformaat')
        elif args.initialize:
            old=decode(read(PREFIX+'index.json'))
            entries=[r for r in old['stations']['debilt'] if r['run'][11:13]=='00' and r['hours']==360 and REQUIRED.issubset(r['fields'])]
            index={'schema':1,'station':'debilt','cycle':'00','runs':entries}
        else:raise ValueError('Index ontbreekt; initialisatie is afzonderlijk nodig')
        known={token_from(r['run']):r for r in index['runs']}
        manifest=decode(read('pluimstudio-nl-runs.json'))
        for source in manifest['runs']:
            token=token_from(source['run'])
            if not TOKEN.fullmatch(token) or token in known:continue
            base=source['path']
            if not re.fullmatch(r'pluimstudio-nl/\d{8}T00/[a-f0-9]{64}',base):raise ValueError('Ongeldig bronpad')
            key=base+'/208_21.json';original=read(key);entry=validate(original,token)
            cli('copyto',ROOT+key,ROOT+entry['path'],'--immutable','--metadata')
            if decode(read(entry['path']))!=decode(original):raise ValueError('Kopie wijkt af')
            known[token]=entry
        # Optionele, eenmalige herstelbestanden uit de originele lokale checkpoints.
        for filename in args.checkpoint:
            original=Path(filename).read_bytes();d=decode(original);token=token_from(d['run']);entry=validate(original,token)
            if token in known:continue
            cli('copyto',filename,ROOT+entry['path'],'--immutable','--header-upload','Content-Type: application/json','--header-upload','Content-Encoding: gzip','--header-upload','Cache-Control: public, max-age=86400, immutable')
            if decode(read(entry['path']))!=d:raise ValueError('Checkpoint-kopie wijkt af')
            known[token]=entry
        if args.initialize or len(known)!=len(index['runs']):
            index={'schema':1,'station':'debilt','cycle':'00','updated':dt.datetime.now(dt.timezone.utc).isoformat(),'runs':sorted(known.values(),key=lambda r:r['run'],reverse=True)}
            upload_index(index)
        print(json.dumps({'count':len(known),'earliest':min(known),'latest':max(known),'today_00':dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT00') in known},ensure_ascii=False))
if __name__=='__main__':main()
