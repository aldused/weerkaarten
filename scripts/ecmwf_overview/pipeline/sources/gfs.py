"""NOAA GFS 0.25 degree European subset for the Overview renderer."""
import re
import tempfile
import time
from xml.etree import ElementTree

import eccodes as ec
import numpy as np
import requests

from .ecmwf_opendata import feels_like, list_runs

BUCKET = 'https://noaa-gfs-bdp-pds.s3.amazonaws.com'
FILTER = 'https://nomads.ncep.noaa.gov/cgi-bin/filter_gfs_0p25.pl'
VARIABLES = 'TMP DPT PRMSL HGT UGRD VGRD TCDC LCDC MCDC HCDC PRATE CSNOW CFRZR CICEP LAND GUST CAPE PWAT'
LEVELS = ('surface 2_m_above_ground 10_m_above_ground 850_mb 500_mb 1000_mb mean_sea_level '
          'entire_atmosphere entire_atmosphere_(considered_as_a_single_layer) low_cloud_layer middle_cloud_layer high_cloud_layer')
FIELDS = {'2t':'t2m','2d':'td2m','10u':'u10','10v':'v10','prmsl':'msl','gust':'gust',
          'orog':'orog','lsm':'lsm','cape':'cape','pwat':'tcwv','lcc':'lcc','mcc':'mcc',
          'hcc':'hcc','tcc':'tcc','prate':'prate','csnow':'csnow','cicep':'cicep','cfrzr':'cfrzr'}


def expected_steps(cycle):
    return list(range(0, 385, 6))


def available_steps(run, res):
    prefix = f'gfs.{run:%Y%m%d}/{run:%H}/atmos/gfs.t{run:%H}z.pgrb2.0p25.f'
    response = requests.get(BUCKET, params={'list-type':2,'prefix':prefix}, timeout=30)
    response.raise_for_status()
    keys = ElementTree.fromstring(response.content).findall('.//{*}Key')
    return sorted(int(m[1]) for key in keys if (m := re.fullmatch(re.escape(prefix)+r'(\d{3})\.idx', key.text)))


_last_request = 0


def fetch_step(run, step, domain, res):
    global _last_request
    time.sleep(max(0, 10 - (time.monotonic() - _last_request)))
    params = dict(file=f'gfs.t{run:%H}z.pgrb2.0p25.f{step:03}',dir=f'/gfs.{run:%Y%m%d}/{run:%H}/atmos',
                  subregion='',leftlon=domain['lon_min'],rightlon=domain['lon_max'],
                  toplat=domain['lat_max'],bottomlat=domain['lat_min'])
    params.update({'var_'+v:'on' for v in VARIABLES.split()})
    params.update({'lev_'+v:'on' for v in LEVELS.split()})
    _last_request = time.monotonic()
    response = requests.get(FILTER, params=params, timeout=100)
    response.raise_for_status()
    fields = {}
    with tempfile.TemporaryFile() as f:
        f.write(response.content)
        f.seek(0)
        while (gid := ec.codes_grib_new_from_file(f)) is not None:
            try:
                if ec.codes_get(gid,'stepType') != 'instant': continue
                name, kind, level = [ec.codes_get(gid,k) for k in ('shortName','typeOfLevel','level')]
                if kind == 'isobaricInhPa':
                    if name not in ('t','gh','u','v'): continue
                    key = ('z' if name == 'gh' else name)+str(level)
                else:
                    key = FIELDS.get(name)
                if not key: continue
                if ec.codes_get(gid,'dataDate') != int(run.strftime('%Y%m%d')) or ec.codes_get(gid,'dataTime') != run.hour*100 or ec.codes_get(gid,'endStep') != step:
                    raise ValueError('GFS-run of tijdstap wijkt af')
                nx, ny = (ec.codes_get(gid,k) for k in ('Ni','Nj'))
                spacing = domain['step']
                if (nx != round((domain['lon_max']-domain['lon_min'])/spacing)+1 or
                    ny != round((domain['lat_max']-domain['lat_min'])/spacing)+1 or
                    ec.codes_get(gid,'latitudeOfFirstGridPointInDegrees') != domain['lat_min'] or
                    ec.codes_get(gid,'longitudeOfFirstGridPointInDegrees')%360 != domain['lon_min']%360 or
                    not ec.codes_get(gid,'jScansPositively')):
                    raise ValueError('Onverwacht GFS-rooster')
                fields[key] = ec.codes_get_values(gid).reshape(ny,nx)[::-1].astype(np.float32)
            finally:
                ec.codes_release(gid)
    required = {'t2m','msl','u10','v10','t850','t500','tcc','lsm','orog'}
    if not required <= fields.keys(): raise ValueError('Ontbrekende GFS-velden: '+str(required-fields.keys()))
    for key in ('t2m','td2m','t850','t500'):
        if key in fields: fields[key] -= 273.15
    fields['msl'] /= 100
    fields['gust'] *= 3.6
    fields['z500'] /= 10
    fields['thk'] = fields['z500'] - fields['z1000']/10
    fields['w850'] = np.hypot(fields['u850'], fields['v850'])*1.943844
    fields['feel'] = feels_like(fields['t2m'],fields['td2m'],np.hypot(fields['u10'],fields['v10'])*3.6)
    if {'prate','csnow','cicep','cfrzr'} <= fields.keys():
        fields['prate'] *= 3600
        fields['ptype'] = np.select([fields['cicep']>0,fields['csnow']>0,fields['cfrzr']>0],[8,5,3],default=1)
    return fields
