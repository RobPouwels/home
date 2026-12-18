import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateQuarterCosts, parseHomeWizardCsv } from '../public/quarter-energy-model.js';
import { defaults } from '../public/energy-scenario-model.js';
import { fetchQuarterPrices, quarterPriceUrl } from '../lib/quarter-prices.js';

const header = 'Tijd,Import T1 kWh,Import T2 kWh,Export T1 kWh,Export T2 kWh';
const parse = rows => parseHomeWizardCsv([header, ...rows].join('\n'));

test('HomeWizard telt beide telwerken apart op en prijst geen gat of teruggezet telwerk', () => {
  const meter = parse([
    '2026-01-03 00:00,10,20,30,40',
    '2026-01-03 00:15,11,22,32,41',
    '2026-01-03 00:45,14,24,32,41',
    '2026-01-03 01:00,1,24,32,42',
    '2026-01-03 01:15,2,24,32,42',
  ]);
  assert.equal(meter.expected, 5);
  assert.equal(meter.invalid, 1);
  assert.deepEqual(meter.quarters.map(({ gridIn, gridOut }) => [gridIn, gridOut]), [[3, 3], [1, 0]]);
  assert.equal(meter.quarters[0].time, Date.parse('2026-01-02T23:00:00Z'));
});

test('HomeWizard verwerkt een zomertijdsprong en beide instanties van het wintertijd-uur', () => {
  const spring = parse(['2026-03-29 01:45,1,0,0,0', '2026-03-29 03:00,2,0,0,0']);
  assert.equal(spring.expected, 1);
  assert.equal(spring.quarters.length, 1);
  const localTimes = ['01:45', '02:00', '02:15', '02:30', '02:45', '02:00', '02:15', '02:30', '02:45', '03:00'];
  const winter = parse(localTimes.map((time, i) => '2026-10-25 ' + time + ',' + i + ',0,0,0'));
  assert.equal(winter.expected, 9);
  assert.equal(winter.quarters.length, 9);
  assert.equal(winter.quarters[5].time - winter.quarters[1].time, 3_600_000);
  const partial = parse(['2026-10-25 01:45,1,0,0,0', '2026-10-25 02:00,2,0,0,0',
    '2026-10-25 03:00,3,0,0,0', '2026-10-25 03:15,4,0,0,0']);
  assert.equal(partial.ambiguous, 1);
  assert.equal(partial.quarters.length, 1);
});

test('HomeWizard ondersteunt komma als decimaal bij puntkomma en slaat dagexports af', () => {
  const meter = parseHomeWizardCsv('\uFEFF' + header.replaceAll(',', ';')
    + '\r\n"2026-02-01 10:00";"1,5";0;0;0\r\n"2026-02-01 10:15";"2,0";0;0;0');
  assert.equal(meter.quarters[0].gridIn, .5);
  assert.throws(() => parse(['2026-02-01,1,0,0,0', '2026-02-02,2,0,0,0']), /15 minuten/);
});

test('vaste en dynamische aanbiedingen rekenen over dezelfde bekende kwartieren', () => {
  const meter = parse([
    '2026-10-25 10:00,10,10,0,0',
    '2026-10-25 10:15,11,12,1,0',
    '2026-10-25 10:30,13,12,1,0',
    '2026-10-25 10:45,20,12,3,0',
  ]);
  const start = meter.quarters[0].time / 1000;
  const prices = { unix_seconds: [start, start + 900, start + 1800, start + 2700], price: [-20, 100, null, 50] };
  const options = { resolution: 'quarter', tax: 10.65, exportVatFactor: 1.21, fixedRates: { fixed: { dal: 25, normaal: 30 } } };
  const result = calculateQuarterCosts(meter, prices, { ...defaults, upperTaxDiscount: 0 }, options);
  assert.equal(result.matched, 2);
  assert.equal(result.gridIn, 5);
  assert.equal(result.gridOut, 1);
  assert.equal(result.rows[0].purchase, 1.35);
  assert.equal(result.rows[1].exportCredit, -0.0242);
  assert.ok(Math.abs(result.rows[1].purchase - (3 * .0993 + 2 * .2445)) < 1e-10);
  assert.equal(calculateQuarterCosts(meter, prices, { ...defaults, upperTaxDiscount: 0 }, { ...options, resolution: 'hour' }).matched, 0);
  prices.price[2] = 30;
  const hourly = calculateQuarterCosts(meter, prices, { ...defaults, upperTaxDiscount: 0 }, { ...options, resolution: 'hour' });
  assert.equal(hourly.matched, 3);
  assert.equal(hourly.gridIn, 12);
  assert.ok(Math.abs(hourly.rows[1].exportCredit - 3 * .0484) < 1e-10);
});

test('oude day-ahead uurprijzen worden gebruikt voor vier meetkwartieren', () => {
  const meter = parse(['2025-09-10 10:15,1,0,0,0', '2025-09-10 10:30,2,0,0,0']);
  const start = Date.parse('2025-09-10T08:00:00Z') / 1000;
  const prices = { unix_seconds: [start], price: [100] };
  const result = calculateQuarterCosts(meter, prices, { ...defaults, upperTaxDiscount: 0 }, { resolution: 'quarter', tax: 10.65, exportVatFactor: 1 });
  assert.equal(result.matched, 1);
  assert.ok(Math.abs(result.rows[1].purchase - .2445) < 1e-10);
});

test('prijsaanvragen gaan met begrensde UTC-datums naar de Nederlandse prijszone', async () => {
  const now = Date.parse('2026-01-03T11:00:00Z');
  const url = quarterPriceUrl('2026-01-02', '2026-01-03', now);
  assert.equal(url.host, 'api.energy-charts.info');
  assert.equal(url.searchParams.get('bzn'), 'NL');
  assert.equal(url.searchParams.get('start'), '2026-01-02T00:00Z');
  assert.equal(quarterPriceUrl('2024-01-01', '2026-01-03', now), null);
  assert.equal(quarterPriceUrl('2025-02-30', '2025-03-03', now), null);
  const json = { unix_seconds: [1767312000], price: [-10], unit: 'EUR / MWh' };
  const result = await fetchQuarterPrices(url, { fetchImpl: async () => Response.json(json) });
  assert.deepEqual(result, { unix_seconds: json.unix_seconds, price: json.price });
  await assert.rejects(fetchQuarterPrices(url, {
    fetchImpl: async () => Response.json({ ...json, unit: 'ct/kWh' }),
  }), /Onverwacht prijsformaat/);
});

test('een jaarlijkse HomeWizard-export kan beide grensdatums bevatten', () => {
  const meter = parse([
    '2025-01-01T00:00Z,1,0,0,0',
    '2025-01-01T00:15Z,2,0,0,0',
    '2026-01-01T23:45Z,3,0,0,0',
  ]);
  assert.equal(meter.expected, 366 * 96 - 1);
  assert.throws(() => parse([
    '2025-01-01T00:00Z,1,0,0,0',
    '2025-01-01T00:15Z,2,0,0,0',
    '2026-01-02T00:15Z,3,0,0,0',
  ]), /maximaal 365 dagen/);
});

test('dynamisch minimum corrigeert negatieve uren en de Nederlandse kalendermaand vóór verkoopkosten', () => {
  const meter = parse([
    '2026-03-31 23:45,1,1,0,0',
    '2026-04-01 00:00,1,1,1,0',
    '2026-04-01 00:15,1,1,2,0',
  ]);
  const start = meter.quarters[0].time / 1000;
  const prices = { unix_seconds: [start, start + 900], price: [-40, 100] };
  const settings = { ...defaults, vandebronDynamicFee: 1.21, vandebronDynamicExportFee: 2,
    vandebronDynamicMonthly: 7 };
  const result = calculateQuarterCosts(meter, prices, settings, {
    resolution: 'quarter', tax: 10.65, exportVatFactor: 1, applyMinimum: true,
  });
  const row = result.rows.find(row => row.id === 'vandebronDynamic');
  assert.ok(Math.abs(row.periodTopUp - .025) < 1e-10);
  assert.ok(Math.abs(row.monthTopUp - .015) < 1e-10);
  assert.ok(Math.abs(row.exportCredit - .06) < 1e-10);
  assert.ok(Math.abs(row.totalWithoutMinimum - row.total - .04) < 1e-10);
  assert.equal(result.rows.find(row => row.id === 'fixed').minimumTopUp, 0);
});

test('dynamisch minimum mag op een negatief uur negatief blijven bij positieve maandvergoeding', () => {
  const meter = parse([
    '2026-05-01 12:00,0,0,0,0', '2026-05-01 12:15,0,0,1,0', '2026-05-01 12:30,0,0,2,0',
  ]);
  const start = meter.quarters[0].time / 1000;
  const prices = { unix_seconds: [start, start + 900], price: [-40, 100] };
  const row = calculateQuarterCosts(meter, prices, { ...defaults, anwbPurchaseFee: 1.21 },
    { resolution: 'quarter', tax: 10.65, exportVatFactor: 1, applyMinimum: true }).rows.find(row => row.id === 'dynamic');
  assert.ok(Math.abs(row.exportCredit - .085) < 1e-10);
  assert.equal(row.monthTopUp, 0);
});
