"""Controleer de gepubliceerde temperatuurreeksen als één geheel."""
import calendar, math, csv, gzip, json, statistics, subprocess, sys
from pathlib import Path
from datetime import date, datetime, timedelta, timezone

root = Path(__file__).parent
target = root / 'temperatuur.gz'
files = dict(day='timeseries_daily', year='timeseries_annual', month='monthly_projection',
             annual='annual_prediction', history='projection_history', rank='rank_probabilities',
             context='year_context_anomaly', absolute='year_context_absolute',
             matrix='heatmap_absolute', nino='nino_daily_years_nino34')

def check(ok, msg):
    if not ok:
        raise ValueError(msg)

def load(name):
    file = name + '.csv'
    if len(sys.argv)>1:
        text = (Path(sys.argv[1])/file).read_text()
    else:
        text = subprocess.check_output(['curl','-fsSL','--retry','3','--max-time','90',
            'https://dashboard.theclimatebrink.com/assets/data/'+file], text=True)
    rows = csv.reader(line for line in text.splitlines() if not line.startswith('#'))
    keys = next(rows)
    def parse(k,v):
        if k in ('date','method','status','rank_label'):
            return v
        return float(v) if v else None
    data = []
    for row in rows:
        check(len(row)==len(keys),file)
        data.append([parse(k,v) for k,v in zip(keys,row)])
    check(data,file)
    return [keys,*data]

def compare_pulse(d):
    url='https://sites.ecmwf.int/data/climatepulse/data/series/era5_daily_series_2t_global.csv'
    text=((Path(sys.argv[1])/'pulse.csv').read_text() if len(sys.argv)>1 else
          subprocess.check_output(['curl','-fsSL','--retry','3','--max-time','90',url],text=True))
    pulse=list(csv.DictReader(line for line in text.splitlines() if not line.startswith('#')))
    check(len(pulse)>=len(d['day'])-1,'Climate Pulse loopt achter')
    # C3S-dagcorrectie zoals gedocumenteerd in hausfath/climate-dashboard, models_vs_obs.py.
    def offset(n):
        angle=math.tau*n/365
        return .88+.06957*math.cos(angle)+.05060*math.sin(angle)
    last=date.fromisoformat(d['day'][-1][0])
    months={}
    maximum=0
    d['preliminary']=[]
    for row,(stamp,a,*_) in zip(pulse,d['day'][1:]):
        dt=date.fromisoformat(stamp)
        n=dt.timetuple().tm_yday
        check(row['date']==stamp and row['status'] in ('FINAL','PRELIMINARY'),stamp)
        check(abs(float(row['2t'])-d['matrix'][n][dt.year-1939])<.0011,'Absolute temperatuur '+stamp)
        if dt.month==last.month:
            months.setdefault(dt.year,[]).append(float(row['ano_91-20']))
        if row['status']=='PRELIMINARY':
            d['preliminary'].append(stamp)
        if calendar.isleap(dt.year) and n>=60:
            correction=(offset(59)+offset(60))/2 if n==60 else offset(n-1)
        else:
            correction=offset(n)
        delta=abs(float(row['ano_91-20'])+correction-a)
        check(delta<.002,'Afwijking '+stamp+' '+str(delta))
        maximum=max(maximum,delta)
    # De maandklimatologie verschilt iets van het gemiddelde van de dagklimatologie.
    idx=last.month-1
    base=(.96,.96,.95,.91,.87,.83,.80,.80,.81,.85,.89,.93)[idx]
    adj=(.00118,-.00536,-.00364,-.00012,.00469,-.00067,-.00085,-.00058,.00478,.00018,-.00246,.00126)[idx]
    for year,series in months.items():
        bias=.00385 if idx==1 and calendar.isleap(year) else adj
        reported=d['month'][year-1939][2 if year==last.year else 1]
        check(abs(statistics.mean(series)+base+bias-reported)<.002,'Maandgemiddelde '+str(year))
    print('Grootste verschil t.o.v. Climate Pulse na dagcorrectie',maximum)

def refresh():
    d={k:load(v) for k,v in files.items()}
    daily=d['day'][1:]
    last=date.fromisoformat(daily[-1][0])
    year=last.year
    check(last<=datetime.now(timezone.utc).date(),'Peildatum')
    groups={}
    for i,(stamp,a,b,c,e) in enumerate(daily):
        dt=date(1940,1,1)+timedelta(days=i)
        check(stamp==dt.isoformat() and -4<a<5 and -5<b<6,stamp)
        check(not i or abs(a-daily[i-1][1])<1.5,stamp)
        groups.setdefault(dt.year,[]).append(a)
        if 182<=i<len(daily)-182:
            check(-4<c<5 and -5<e<6,'365 dagen '+stamp)
    for k in ('year','annual','month'):
        check([r[0] for r in d[k][1:]]==list(groups),k)
        check(all(-4<r[1]<5 for r in d[k][1:-1]),k)
    for yr,values in groups.items():
        avg=statistics.mean(values)
        check(d['year'][yr-1939][3]==len(values) and -5<d['year'][yr-1939][2]<6,yr)
        check(abs(avg-d['year'][yr-1939][1])<.001 and abs(avg-d['annual'][yr-1939][2 if yr==year else 1])<.001,yr)
    for k in ('context','absolute','matrix'):
        check([r[0] for r in d[k][1:]]==list(range(1,367)),k)
        for r in d[k][1:]:
            if k!='matrix':
                check(all(-5<v<25 for v in r[1:7]),k)
    for yr,values in groups.items():
        for j,a in enumerate(values,1):
            t=d['matrix'][j][yr-1939]
            check(8<t<22,yr)
            for k,v in [('context',a),('absolute',t)]:
                if str(yr) in d[k][0]:
                    check(abs(d[k][j][d[k][0].index(str(yr))]-v)<.002,k)
    compare_pulse(d)
    m=d['month'][-1]
    check(-4<m[2]<5 and -4<m[4]<=m[5]<=m[3]<=m[6]<=m[7]<5,'Maandinterval')
    h=d['history'][1:]
    check(h[-1][0]==str(last) and h[-1][1]==d['annual'][-1][3],'Prognosedatum')
    for i,(stamp,p,s,l,u,ytd) in enumerate(h):
        check((not i or stamp>h[i-1][0]) and -4<l<=p<=u<5 and s>=0 and -4<ytd<5,stamp)
    check(d['annual'][-1][4:]==h[-1][3:5],'Jaarinterval')
    rank=d['rank'][1:]
    check(len(rank)>=2 and all(0<=r[2]<=1 and r[0]==i for i,r in enumerate(rank,1)) and abs(sum(r[2] for r in rank)-1)<.001,'Rangkansen')
    for r,obs in zip(rank,sorted(d['annual'][1:-1],key=lambda x:-x[1])):
        check([r[3],r[4]]==obs[:2],'Ranglijst')
    d['nino']=d['nino'][-1]
    check(abs((last-date.fromisoformat(d['nino'][0])).days)<8 and -8<d['nino'][3]<8,'Niño')
    if target.exists():
        old=json.loads(gzip.decompress(target.read_bytes()))
        check(old['day'][-1][0]<=str(last),'Oudere gegevens')
        check(abs(old['annual'][-1][3]-d['annual'][-1][3])<.6 or old['annual'][-1][0]!=year,'Onwaarschijnlijke prognosesprong')
        if old['history'][-1][0][:4]==str(year):
            check(set(r[0] for r in old['history'][1:])<=set(r[0] for r in h),'Onvolledige historie')
        if all(old.get(k)==v for k,v in d.items()):
            print('Geen wijziging',last)
            return
    d['processed']=datetime.now(timezone.utc).isoformat()
    raw=json.dumps(d,allow_nan=False,separators=(',',':')).encode()
    tmp=target.with_suffix('.tmp')
    tmp.write_bytes(gzip.compress(raw,mtime=0))
    check(gzip.decompress(tmp.read_bytes())==raw,'Compressie')
    tmp.replace(target)
    print(last,len(daily),statistics.mean(x[1] for x in daily[-365:]),m,h[-1])

if __name__=='__main__':
    refresh()
