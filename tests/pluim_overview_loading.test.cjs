const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('vrije plaats laadt vijf velden tot de laatste echte ECMWF-tijdstap', async () => {
  const start = Date.parse('2026-11-28T18:00:00Z') / 1000;
  const end = start + 144 * 3600;
  const fields = 'temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m,snowfall';
  const base = 'https://ensemble-api.open-meteo.com';
  const metaUrl = base + '/data/ecmwf_ifs025_ensemble/static/meta.json';
  const sent = [];
  const context = {
    URL, Response,
    location: { href: 'https://weerlab.nl/' },
    localStorage: { getItem: () => null, setItem() {} },
    fetch: async url => {
      const request = new URL(url);
      sent.push(request);
      if (request.href === metaUrl) {
        return Response.json({ last_run_initialisation_time: start, data_end_time: end + 3 * 3600 });
      }
      if (request.pathname.endsWith('/latest.json')) return new Response(null, { status: 404 });
      return Response.json({
        hourly: {
          time: ['2026-11-28T18:00', '2026-12-04T18:00'],
          temperature_2m: [5, 6],
        },
      });
    },
  };
  vm.runInNewContext(read('weerlab-native-only.js'), context);
  const meta = await (await context.fetch(metaUrl)).json();
  assert.equal(meta.data_end_time, end);

  const params = new URLSearchParams({
    latitude: '52.0167', longitude: '4.7083', models: 'ecmwf_ifs025',
    hourly: fields, start_hour: '2026-11-28T18:00',
  });
  const response = await context.fetch(base + '/v1/ensemble?' + params);
  assert.deepEqual((await response.json()).hourly.time, [
    '2026-11-28T18:00:00.000Z', '2026-12-04T18:00:00.000Z',
  ]);
  const request = sent.find(url => url.pathname === '/v1/ensemble');
  assert.equal(request.searchParams.get('hourly'), fields);
  assert.equal(request.searchParams.get('end_hour'), '2026-12-04T18:00');
  assert.equal(sent.filter(url => url.href === metaUrl).length, 2);
});

test('06 en 12 UTC tekenen met een complete ENS-run als HRES HTTP 503 geeft', async () => {
  const html = read('weerbewaking_pluim.html');
  const start = html.indexOf('async function fetchCoherentPlumeBatch(');
  const end = html.indexOf('async function fetchMosmix(', start);
  const source = html.slice(start, end);
  for (const hour of ['06', '12']) {
    const run = '2026-11-28T' + hour + ':00:00Z';
    const meta = { last_run_initialisation_time: Date.parse(run) / 1000 };
    const ensemble = { weerlab_run: run };
    const context = {
      window: { WeerlabPlumeRuns: { ensureLocation: async () => ({ archived: true, fallback: false }) } },
      console: { warn() {} },
      fetchRunMeta: async () => meta,
      fetchEnsemble: async () => ensemble,
      embeddedHresFromEnsemble: () => null,
      fetchHres: async () => { throw Error('HTTP 503'); },
      sameRunMeta: (before, after) => before === after,
    };
    vm.runInNewContext(source, context);
    const result = await context.fetchCoherentPlumeBatch(52.101, 5.18);
    assert.equal(result.ens, ensemble);
    assert.equal(result.hres, null);
    assert.equal(result.runMeta, meta);
  }
});
