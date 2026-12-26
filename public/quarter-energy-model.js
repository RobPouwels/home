import { scenarioContracts } from './energy-scenario-model.js';

export const quarterMs = 15 * 60_000;
const hourMs = 4 * quarterMs;
const yearQuarters = 365 * 96;
const quarterMarketStart = Date.parse('2025-10-01T00:00:00+02:00');
const dutchMonth = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit',
});


const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

function fields(line, separator) {
  const pattern = separator === ';' ? /"(?:[^"]|"")*"|[^;]+|;/g : /"(?:[^"]|"")*"|[^,]+|,/g;
  const values = [''];
  for (const token of line.match(pattern) ?? []) {
    if (token === separator) values.push('');
    else values[values.length - 1] += token.replace(/^"|"$/g, '').replace(/""/g, '"').trim();
  }
  return values;
}

function counter(value = '') {
  return /^\d+(?:[.,]\d+)?$/.test(value) ? Number(value.replace(',', '.')) : NaN;
}

function timeCandidates(input) {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::00(?:\.0+)?)?(Z|[+-]\d{2}:?\d{2})?$/i.exec(input);
  if (!match) return [];
  const [, date, time, offset] = match;
  const iso = date + 'T' + time + ':00';
  const base = Date.parse(iso + (offset ?? 'Z'));
  if (!Number.isFinite(base) || base % quarterMs !== 0) return [];
  if (offset) return [base];
  return [base - 2 * hourMs, base - hourMs].filter(value => clock.format(value) === date + ' ' + time);
}

export function parseHomeWizardCsv(source) {
  const lines = source.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim());
  const separator = lines[0]?.includes(';') ? ';' : ',';
  const headers = fields(lines[0] ?? '', separator).map(value => value.toLowerCase().replace(/\s+/g, ' '));
  const index = ['tijd', 'import t1 kwh', 'import t2 kwh', 'export t1 kwh', 'export t2 kwh']
    .map((key, position) => headers.findIndex(name => name === key || (position === 0 && name === 'time')));
  if (index.includes(-1)) throw new Error('Gebruik de HomeWizard P1-export met Tijd, Import T1/T2 en Export T1/T2 in kWh.');
  if (lines.length < 3) throw new Error('Het bestand bevat te weinig meterstanden.');

  const rows = lines.slice(1).map((line, i) => {
    const values = fields(line, separator);
    const stamp = values[index[0]] ?? '';
    const candidates = timeCandidates(stamp);
    if (!candidates.length) throw new Error('Ongeldig tijdstip op gegevensregel ' + (i + 1) + '. Kies resolutie 15 minuten.');
    return { stamp, candidates, values: index.slice(1).map(i => counter(values[i])) };
  });
  const repeat = new Map();
  for (const row of rows.filter(row => row.candidates.length === 2)) {
    const key = row.candidates[0];
    repeat.set(key, (repeat.get(key) ?? 0) + 1);
  }
  const seen = new Set();
  const quarters = [];
  let previous;
  let first;
  let last;
  let ambiguous = 0;
  let invalid = 0;
  for (const row of rows) {
    const [early, late] = row.candidates;
    if (late && repeat.get(early) !== 2) {
      ambiguous++;
      previous = undefined;
      continue;
    }
    const time = late && seen.has(early) ? late : early;
    if (late) seen.add(early);
    if (last !== undefined && time <= last) throw new Error('De standen staan dubbel of niet op volgorde. Gebruik de oorspronkelijke export.');
    first ??= time;
    last = time;
    if (previous?.time + quarterMs === time) {
      const differences = row.values.map((value, i) => value - previous.values[i]);
      if (differences.every(value => Number.isFinite(value) && value >= 0)) {
        const [inT1, inT2, outT1, outT2] = differences;
        quarters.push({ time: previous.time, inT1, inT2, gridIn: inT1 + inT2, gridOut: outT1 + outT2 });
      } else {
        invalid++;
      }
    }
    previous = { time, values: row.values };
  }
  if (!quarters.length) throw new Error('Geen aaneengesloten geldige kwartieren. Kies de 15-minutenexport van de P1-meter.');
  const expected = (last - first) / quarterMs;
  // HomeWizard includes both selected dates in a 365-day export.
  if (expected > 366 * 96) throw new Error('Kies in HomeWizard een exportbereik van maximaal 365 dagen.');
  return { quarters, start: first, end: last, expected, invalid, ambiguous };
}

function spotLookup(data, resolution) {
  const points = new Map(data.unix_seconds.map((time, i) => [time * 1000, data.price[i]]));
  const hours = new Map();
  return time => {
    const hour = Math.floor(time / hourMs) * hourMs;
    if (time < quarterMarketStart) return points.get(hour);
    if (resolution === 'quarter') return points.get(time);
    if (!hours.has(hour)) {
      const values = [0, 1, 2, 3].map(offset => points.get(hour + offset * quarterMs));
      hours.set(hour, values.every(Number.isFinite) ? values.reduce((sum, value) => sum + value, 0) / 4 : null);
    }
    return hours.get(hour);
  };
}

export function calculateQuarterCosts(meter, priceData, settings, options) {
  const contracts = scenarioContracts(settings);
  const spot = spotLookup(priceData, options.resolution);
  const rows = contracts.map(contract => ({ ...contract, purchase: 0, exportCredit: 0,
    periodTopUp: 0, monthTopUp: 0 }));
  const grossByContractAndMonth = new Map();
  let matched = 0;
  let gridIn = 0;
  let gridOut = 0;
  for (const quarter of meter.quarters) {
    const price = spot(quarter.time);
    if (!Number.isFinite(price)) continue;
    matched++;
    gridIn += quarter.gridIn;
    gridOut += quarter.gridOut;
    const month = options.applyMinimum && quarter.gridOut ? dutchMonth.format(quarter.time) : null;
    for (const row of rows) {
      if (row.id === 'dynamic' || row.buyFee !== undefined) {
        const buyFee = row.id === 'dynamic' ? settings.anwbPurchaseFee : row.buyFee;
        const sellFee = row.id === 'dynamic' ? 0 : row.sellFee;
        const market = price / 10;
        row.purchase += quarter.gridIn * (market * 1.21 + buyFee + options.tax) / 100;
        const grossExport = quarter.gridOut * market * options.exportVatFactor / 100;
        row.exportCredit += grossExport - quarter.gridOut * sellFee / 100;
        if (month) {
          const minimum = (market + buyFee / 1.21) / 2;
          const adjustment = quarter.gridOut * Math.max(0, minimum - market) * options.exportVatFactor / 100;
          row.periodTopUp += adjustment;
          const key = row.id + ':' + month;
          const bucket = grossByContractAndMonth.get(key) ?? { row, value: 0 };
          bucket.value += grossExport + adjustment;
          grossByContractAndMonth.set(key, bucket);
        }
      } else {
        const prices = options.fixedRates?.[row.id] ?? (row.dual && {
          dal: row.dual.low + row.dual.tax, normaal: row.dual.normal + row.dual.tax,
        });
        row.purchase += (prices ? quarter.inT1 * prices.dal + quarter.inT2 * prices.normaal : quarter.gridIn * row.buy) / 100;
        row.exportCredit += quarter.gridOut * row.sell / 100;
      }
    }
  }
  for (const { row, value } of grossByContractAndMonth.values()) {
    row.monthTopUp += Math.max(0, -value);
  }
  const share = matched / yearQuarters;
  const taxAdjustment = Math.max(0, gridIn - 10000 * share) * settings.upperTaxDiscount / 100;
  for (const row of rows) {
    row.minimumTopUp = row.periodTopUp + row.monthTopUp;
    row.exportCredit += row.minimumTopUp;
    row.purchase -= taxAdjustment;
    row.subscription = 12 * row.monthly * share;
    row.netAndTaxCredit = (settings.gridFee - settings.taxCredit) * share;
    row.discount = row.bonus * share;
    row.total = row.purchase - row.exportCredit + row.subscription + row.netAndTaxCredit - row.discount;
    row.totalWithoutMinimum = row.total + row.minimumTopUp;
  }
  return { rows, matched, gridIn, gridOut };
}
