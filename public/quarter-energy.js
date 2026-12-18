import { calculateQuarterCosts, parseHomeWizardCsv } from './quarter-energy-model.js';
import { scenarioContracts, vandebronFixedTerms } from './energy-scenario-model.js';

const metersMaxBytes = 10 * 1024 * 1024;
const utcDay = ms => new Date(ms).toISOString().slice(0, 10);
const money = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' });
const number = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat('nl-NL', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Amsterdam' });
const fixedPlans = [{ id: 'fixed', label: 'Vattenfall 1 jaar' }, ...vandebronFixedTerms.map(({ id, years }) =>
  ({ id, label: 'Vandebron ' + years + ' jaar' }))];

export function mountQuarterEnergy(panel) {
  const select = panel.querySelector('input[type=file]');
  const fields = panel.querySelector('form');
  const status = panel.querySelector('#quarterStatus');
  const output = panel.querySelector('#quarterResults');
  const retry = panel.querySelector('#quarterRetry');
  let ticket = 0;
  let meter;
  let data;
  let settings;

  panel.querySelector('#quarterFixedRates').innerHTML = fixedPlans.map(({ id, label }) => `<fieldset>
    <legend>${label}</legend>
    <label class="scenario-field">Dal (T1) · ct/kWh<input name="${id}Dal" type="number" step=".001" min="0" max="200"></label>
    <label class="scenario-field">Normaal (T2) · ct/kWh<input name="${id}Normaal" type="number" step=".001" min="0" max="200"></label>
  </fieldset>`).join('');

  function render() {
    if (!meter || !data || !settings) return;
    if (!fields.checkValidity()) {
      status.textContent = 'Controleer de invoer voor de kwartierberekening.';
      output.replaceChildren();
      return;
    }
    const input = new FormData(fields);
    const fixedRates = {};
    for (const { id, label } of fixedPlans.filter(plan => scenarioContracts(settings).some(row => row.id === plan.id))) {
      const dal = input.get(id + 'Dal');
      const normaal = input.get(id + 'Normaal');
      if (Boolean(dal) !== Boolean(normaal)) {
        status.textContent = label + ' · Vul zowel dal als normaal in, of laat beide leeg.';
        output.replaceChildren();
        return;
      }
      if (dal && normaal) fixedRates[id] = { dal: Number(dal), normaal: Number(normaal) };
    }
    const result = calculateQuarterCosts(meter, data, settings, {
      fixedRates, resolution: input.get('quarterResolution'), tax: Number(input.get('quarterTax')),
      exportVatFactor: Number(input.get('quarterVatFactor')), applyMinimum: input.has('quarterMinimum'),
    });
    const missingMeter = meter.expected - meter.quarters.length;
    const missingPrice = meter.quarters.length - result.matched;
    const coverage = number.format(100 * result.matched / meter.expected);
    status.textContent = date.format(meter.start) + ' t/m ' + date.format(meter.end)
      + ' · ' + number.format(result.matched) + ' gekoppelde kwartieren (' + coverage + '%). '
      + (missingMeter ? number.format(missingMeter) + ' kwartieren zonder geldige standen. ' : '')
      + (meter.invalid ? number.format(meter.invalid) + ' met ontbrekende of dalende waarden. ' : '')
      + (meter.ambiguous ? number.format(meter.ambiguous) + ' onduidelijke tijdstippen bij de wintertijd. ' : '')
      + (missingPrice ? number.format(missingPrice) + ' kwartieren zonder bruikbare beursprijs. ' : '')
      + (result.matched ? '' : 'Geen vergelijkbare kwartieren gevonden.');
    if (!result.matched) {
      output.replaceChildren();
      return;
    }
    const rows = [...result.rows].sort((a, b) => a.total - b.total);
    output.innerHTML = `<p><strong>${number.format(result.gridIn)} kWh afname</strong> · <strong>${number.format(result.gridOut)} kWh teruglevering</strong> in de gekoppelde kwartieren.</p>
      <div class="quarter-table-wrap"><table class="quarter-table">
        <caption>Historische vergelijking met ingevulde contracttarieven</caption>
        <thead><tr><th scope="col">Contract</th><th scope="col">Afname</th><th scope="col">Netto teruglevering</th>
        <th scope="col">Aanvulling minimum</th><th scope="col">Vaste posten en korting</th><th scope="col">Kosten over gekoppelde kwartieren</th></tr></thead>
        <tbody>${rows.map(row => `<tr><th scope="row">${row.label}</th><td>${money.format(row.purchase)}</td>
          <td>${money.format(row.exportCredit)}</td><td>${row.id === 'dynamic' || row.id === 'vandebronDynamic' ? money.format(row.minimumTopUp) : '—'}</td><td>${money.format(row.subscription + row.netAndTaxCredit - row.discount)}</td>
          <td><strong>${money.format(row.total)}</strong></td></tr>`).join('')}</tbody>
      </table></div>`;
  }

  async function loadPrices(current) {
    retry.hidden = true;
    const params = new URLSearchParams({ start: utcDay(meter.start), end: utcDay(meter.end + 86_400_000) });
    status.textContent = 'Historische Nederlandse beursprijzen ophalen…';
    try {
      const response = await fetch('/api/quarter-prices?' + params);
      const prices = await response.json();
      if (!response.ok) throw new Error(prices.error || 'Beursprijzen niet beschikbaar.');
      if (current !== ticket) return;
      data = prices;
      render();
    } catch (error) {
      if (current !== ticket) return;
      status.textContent = error.message;
      retry.hidden = false;
    }
  }

  select.addEventListener('change', async () => {
    const current = ++ticket;
    retry.hidden = true;
    meter = data = undefined;
    output.replaceChildren();
    const file = select.files[0];
    if (!file) {
      status.textContent = '';
      return;
    }
    try {
      if (file.size > metersMaxBytes) throw new Error('Kies een CSV van maximaal 10 MB.');
      const parsed = parseHomeWizardCsv(await file.text());
      if (current !== ticket) return;
      meter = parsed;
      await loadPrices(current);
    } catch (error) {
      if (current === ticket) status.textContent = error.message;
    }
  });
  retry.addEventListener('click', () => loadPrices(++ticket));
  fields.addEventListener('submit', event => event.preventDefault());
  fields.addEventListener('input', render);
  return values => {
    settings = values;
    render();
  };
}
