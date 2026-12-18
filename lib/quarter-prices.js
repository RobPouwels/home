const dayMs = 86_400_000;

function utcDay(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const time = Date.parse(text + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === text ? time : null;
}

export function quarterPriceUrl(start, end, now = Date.now()) {
  const first = utcDay(start);
  const last = utcDay(end);
  if (first === null || last === null || first >= last || first < Date.UTC(2015, 0, 1)
    || last > now + dayMs || last - first > 367 * dayMs) return null;
  const url = new URL('https://api.energy-charts.info/price');
  url.search = new URLSearchParams({
    bzn: 'NL', start: start + 'T00:00Z', end: end + 'T00:00Z',
  });
  return url;
}

export async function fetchQuarterPrices(url, { fetchImpl = fetch } = {}) {
  const response = await fetchImpl(url, {
    headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error('Beursprijzen tijdelijk niet beschikbaar.');
  const { unix_seconds, price, unit } = await response.json();
  if (!Array.isArray(unix_seconds) || !Array.isArray(price) || unix_seconds.length !== price.length
    || unix_seconds.length === 0 || unix_seconds.length > 367 * 96 + 1
    || !unix_seconds.every((value, i) => Number.isSafeInteger(value) && value % 900 === 0 && (i === 0 || value > unix_seconds[i - 1]))
    || !price.every(value => Number.isFinite(value) || value === null)
    || typeof unit !== 'string' || unit.replace(/\s/g, '').toUpperCase() !== 'EUR/MWH') {
    throw new Error('Onverwacht prijsformaat.');
  }
  return { unix_seconds, price };
}
