import { mountQuarterEnergy } from './quarter-energy.js';
import { calculateScenarios, defaults, splitError, frankVariants, withFrankRates, marketCases, contractPeriod, profiles, readSharedContractOffers, readSharedMeterProfile, replacementVehicles, fixedOffers } from './energy-scenario-model.js';

const storageKey = 'thuis_energy_scenarios_v1';
const euros = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const kwh = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 0 });
const money = value => euros.format(Math.abs(value) < .5 ? 0 : value);
const amount = value => kwh.format(value) + ' kWh';

const dualFields = id => [
  [id+'NormalRate', 'Normaal incl. btw, excl. belasting', 'ct/kWh', '.0001'],
  [id+'LowRate', 'Dal incl. btw, excl. belasting', 'ct/kWh', '.0001'],
  [id+'PowerTax', 'Energiebelasting incl. btw', 'ct/kWh', '.0001'],
];

const groups = [
  ['Homey-warmtesturing · simulatie', [
    ['homeySun', 'Warmtepomp op extra zonnestroom', 'kWh/jaar'],
    ['homeyCheap', 'Overige warmtepompstroom naar goedkope uren', 'kWh/jaar'],
    ['homeySpread', 'Prijsverschil bij dynamisch', 'ct/kWh', '.01'],
  ], 'Schatting bij gelijk rendement, zonder installatiekosten. Eerder verschoven warm water telt mee in het zonnedoel. Bij dubbeltarief vervangt zon eerst dalstroom en verschuift apart verbruik van normaal naar dal. Bij enkeltarief telt alleen zon. Zet beide volumes op nul om Homey weg te laten.'],
  ['Meetprofiel', [
    ['contractStart', 'Ingangsdatum contract', 'date'],
    ['gridIn', 'Netafname', 'kWh/jaar'],
    ['gridOut', 'Teruglevering', 'kWh/jaar'],
    ['historicalEvKwh', 'Thuisladen in meetprofiel', 'kWh/jaar'],
    ['historicalSolarShare', 'Daarvan direct uit zonnepanelen', '%'],
  ]],
  ['Normaal, dal en slim laden', [
    ['splitNormal', 'Netafname normaal', 'kWh/jaar'],
    ['splitLow', 'Netafname dal', 'kWh/jaar'],
    ['splitEvNormal', 'EV-netstroom nu in normaaluren (optioneel)', '%', '.01'],
    ['splitShift', 'Daarvan verschuifbaar naar dal', '%', '.01'],
  ], 'Vul de afname per telwerk in. Zonder apart EV-percentage gebruiken we de verdeling van je hele woning. Voor andere auto’s blijft die verhouding gelijk. Alleen netstroom telt mee. Een dubbel tarief vervangt het enkele tarief.'],
  ['Vattenfall · 1 jaar vast', [
    ...dualFields('fixed'),
    ['fixedBuy', 'Enkeltarief incl. belasting (zonder dubbel tarief)', 'ct/kWh', '.001'],
    ['fixedCompensation', 'Terugleververgoeding', 'ct/kWh', '.001'],
    ['fixedExportFee', 'Terugleverkosten', 'ct/kWh', '.001'],
    ['fixedMonthly', 'Vaste leveringskosten', '€/maand', '.0001'],
    ['fixedBonus', 'Welkomstkorting', '€/jaar'],
  ]],
  ...fixedOffers.map(({ id, years, provider }) => [provider + ' · ' + years + ' jaar vast', [
    ...dualFields(id),
    [id + 'Buy', 'Enkeltarief incl. belasting (zonder dubbel tarief)', 'ct/kWh', '.0001'],
    [id + 'Compensation', 'Terugleververgoeding', 'ct/kWh', '.001'],
    [id + 'ExportFee', 'Terugleverkosten', 'ct/kWh', '.001'],
    [id + 'Monthly', 'Vaste leveringskosten', '€/maand', '.0001'],
    [id + 'Bonus', 'Eenmalige korting over de hele looptijd', '€'],
  ], id === 'frank' ? 'Het <a href="https://www.frankenergie.nl/nl/modelcontract" target="_blank" rel="noreferrer">vaste modelcontract</a> vanaf juli 2026 is ingevuld als referentie. Controleer je persoonlijke aanbod en de belasting voor 2027.' : 'Vul een enkel of dubbel tarief in, plus de teruglevering en vaste kosten. Vul 0 in als een tarief nul is. De vergelijking verdeelt een eenmalige korting over de looptijd.']),
  ['Vandebron · dynamisch', [
    ['vandebronDynamicFee', 'Inkoopopslag incl. btw', 'ct/kWh', '.01'],
    ['vandebronDynamicExportFee', 'Inhouding op de beursprijs bij teruglevering', 'ct/kWh', '.001', -200],
    ['vandebronDynamicMonthly', 'Vaste leveringskosten', '€/maand', '.0001'],
    ['vandebronDynamicBonus', 'Korting eerste contractjaar', '€'],
  ], 'Vul de drie tarieven uit het aanbod in. Alle dynamische contracten gebruiken hetzelfde marktprijsscenario. Een opslag ten gunste van teruglevering vul je als negatieve inhouding in.'],
  ['Frank Energie · dynamisch en slimme diensten', [
    ['frankSpotBuy', 'Beursprijs afname', 'ct/kWh', '.0001', -200],
    ['frankTax', 'Energiebelasting', 'ct/kWh', '.0001'],
    ['frankSpotSell', 'Beursprijs teruglevering', 'ct/kWh', '.0001', -200],
    ['frankChargeMonthly', 'Slim laden', '€/maand', '.01'],
    ['frankSolarPercent', 'Bonus slim terugleveren', '%', '.01'],
    ['frankHeatMonthly', 'Slim verwarmen', '€/maand', '.01'],
    ['frankQuote', 'Offerte zonder diensten', '€/jaar', '.01'],
    ['frankQuoteExport', 'Bruto beursopbrengst offerte', '€/jaar', '.01'],
    ['frankDynamicFee', 'Inkoopopslag incl. btw', 'ct/kWh', '.0001'],
    ['frankDynamicExportFee', 'Inhouding op de beursprijs bij teruglevering', 'ct/kWh', '.0001', -200],
    ['frankDynamicMonthly', 'Vaste leveringskosten', '€/maand', '.0001'],
    ['frankDynamicBonus', 'Korting eerste contractjaar', '€'],
    ['frankSmartShare', 'Slim geladen aandeel van EV-netafname', '%'],
    ['frankSmartSaving', 'Laadvoordeel zonder maandbedrag', 'ct/kWh', '.01'],
  ], 'Eigen beursprijzen en belasting vervangen de marktprijzen voor Frank. Bij EV-netafname vervangt het maandbedrag het laadvoordeel per kWh. Laat het maandbedrag leeg voor de kWh-methode. De geschatte bonus geldt over de positieve bruto beursopbrengst. De kwartiertabel gebruikt gemeten afname zonder slimme diensten.'],
  ['ANWB Energie · dynamisch', [
    ['dynamicBuy', 'Gemiddelde afname incl. btw en belasting', 'ct/kWh', '.001'],
    ['dynamicSell', 'Gemiddelde netto teruglevering', 'ct/kWh', '.001', -200],
    ['dynamicMonthly', 'Vaste leveringskosten', '€/maand', '.0001'],
    ['dynamicBonus', 'Welkomstkorting', '€/jaar'],
    ['anwbPurchaseFee', 'Inkoopopslag in de ANWB-afnameprijs', 'ct/kWh', '.01'],
  ]],
  ['Auto en thuisladen', [
    ['switchDate', 'Geplande autowissel', 'date'],
    ['jeepKwh', 'Thuisladen Jeep Avenger op jaarbasis', 'kWh/jaar'],
    ['futureKm', 'Rijkilometers op thuis geladen stroom', 'km/jaar'],
    ['futureSolarShare', 'Gepland direct uit zonnepanelen, beide auto’s', '%'],
    ...replacementVehicles.map(({ id, name }) => [id + 'Consumption', name + ' · gemeten aan de laadpaal', 'kWh/100 km', '.1', 1]),
    ['jeepRebate', 'Ecotap-vergoeding Jeep', 'ct/kWh', '.01'],
    ['jeepRebateShare', 'Thuisladen Jeep met vergoeding', '%'],
    ['futureRebate', 'Ecotap-vergoeding volgende auto', 'ct/kWh', '.01'],
    ['futureRebateShare', 'Thuisladen volgende auto met vergoeding', '%'],
  ]],
  ['Warmtepomp, zonnestroom en batterij', [
    ['hotWaterShift', 'Warm water verschuiven naar zonnestroom', 'kWh/jaar'],
    ['otherShift', 'Overig verbruik verschuiven naar zonnestroom', 'kWh/jaar'],
    ['batteryOutput', 'Netafname vervangen door opgeslagen zonnestroom', 'kWh/jaar'],
    ['batteryEfficiency', 'Rendement laden en ontladen samen', '%', '1', 1],
    ['batteryAnnualCost', 'Batterij, afschrijving en overige kosten', '€/jaar'],
  ]],
  ['Netbeheer en energiebelasting', [
    ['gridFee', 'Netbeheerkosten', '€/jaar', '.01'],
    ['taxCredit', 'Vermindering energiebelasting', '€/jaar', '.01'],
    ['upperTaxDiscount', 'Lager belastingtarief boven 10.000 kWh, verschil', 'ct/kWh', '.0001'],
  ]],
  ['Autokosten buiten thuisladen', [
    ['jeepRunning', 'Jeep, lease en overige kosten samen', '€/jaar'],
    ...replacementVehicles.flatMap(({ id, name }) => [
      [id + 'Purchase', name + ' · aankoopprijs', '€'],
      [id + 'Residual', name + ' · verwachte restwaarde', '€'],
      [id + 'Running', name + ' · verzekering, MRB, onderhoud en overige kosten', '€/jaar'],
    ]),
    ['ownershipYears', 'Afschrijven over', 'jaar', '.1', 1],
  ]],
];

function fieldMarkup([name, label, unit, step = '1', min = 0]) {
  const attrs = unit === 'date'
    ? `type="date" min="2027-01-01" max="${name === 'contractStart' ? '2027-12-31' : '2028-12-31'}"`
    : `type="number" step="${step}" min="${min}" max="${unit === '%' ? 100 : 1000000}"`;
  return `<label class="scenario-field"><span>${label}</span>
    <span class="scenario-input"><input name="${name}" ${attrs} ${(/^(vandebron|frank(?!Smart))/.test(name) || /^(splitNormal|splitLow|splitEvNormal)$|NormalRate$|LowRate$/.test(name)) && !name.endsWith('Bonus') ? '' : 'required'}>
    ${unit === 'date' ? '' : `<span>${unit}</span>`}</span></label>`;
}

function card(result, best) {
  const winner = best ? '<span class="scenario-best">Goedkoper voor deze auto</span>' : '';
  const row = (label, value) => `<div><dt>${label}</dt><dd>${money(value)}</dd></div>`;
  return `<article class="scenario-card${best ? ' scenario-card-best' : ''}">
    <div class="scenario-card-head"><h4>${result.label}</h4>${winner}</div>
    ${result.id === 'frankAll' ? '<p class="scenario-utility">Buiten ranglijst · ATAG-ondersteuning door Frank niet bevestigd</p>' : ''}
    ${result.homey ? '<p class="scenario-utility">Homey · ' + money(result.homey.saving) + ' voordeel per jaar ten opzichte van dezelfde keuze zonder Homey</p>' : ''}
    <div class="scenario-cost"><strong>${money(result.energyTotal)}</strong><span>energie per contractjaar</span></div>
    ${result.savings && !result.dual ? '<p class="scenario-utility">Slimme diensten (schatting) · ' + money(result.savings) + ' per jaar</p>' : ''}
    ${result.dual ? '<p class="scenario-utility">' + amount(result.normalKwh) + ' normaal · ' + amount(result.gridIn - result.normalKwh) + ' dal</p>' : ''}
    ${result.shifted !== undefined ? '<p class="scenario-utility">' + amount(result.shifted) + ' naar dal · ' + money(result.dalSaving) + ' voordeel per jaar</p>' : ''}
    <p class="scenario-utility">Stroomrekening ${money(result.utility)} · gemiddeld ${money(result.utility / 12)}/mnd</p>
    ${result.ownership ? `<p class="scenario-utility"><strong>${money(result.total)}</strong> inclusief ingevulde autokosten</p>` : ''}
    <details>
      <summary>Kostenopbouw</summary>
      <dl class="scenario-breakdown">
        ${result.homey ? `<div><dt>Extra eigen zon</dt><dd>${amount(result.homey.sun)}</dd></div>
        <div><dt>Warmte naar goedkope uren</dt><dd>${amount(result.homey.cheap)}</dd></div>
        <div><dt>Netafname na sturing</dt><dd>${amount(result.homey.gridIn)}</dd></div>
        <div><dt>Teruglevering na sturing</dt><dd>${amount(result.homey.gridOut)}</dd></div>` : ''}
        ${result.dual ? row('Normaal', result.normalKwh * result.dual.normal / 100)
          + row('Dal', (result.gridIn - result.normalKwh) * result.dual.low / 100)
          + row('Energiebelasting', result.gridIn * result.dual.tax / 100 - result.taxDiscount)
          : row('Afname van het net', result.purchase)}
        ${result.smartSaving ? row('Slim laden', -result.smartSaving) : ''}
        ${result.solar ? row('Slim terugleveren', -result.solar) : ''}
        ${result.heat ? row('Slim verwarmen', -result.heat) : ''}
        ${row('Netto teruglevering', -result.exportCredit)}
        ${row('Vaste leveringskosten', result.subscription)}
        ${row('Netbeheerkosten', result.gridFee)}
        ${row('Vermindering energiebelasting', -result.taxCredit)}
        ${row(result.years > 1 ? 'Korting omgerekend per jaar' : 'Welkomstkorting', -result.bonus)}
        ${row('Ecotap-vergoeding', -result.chargingRebate)}
        ${row('Batterijkosten', result.batteryAnnualCost)}
        ${row('Autokosten buiten thuisladen', result.ownership)}
        ${row('Totaal met ingevulde autokosten', result.total)}
      </dl>
    </details>
  </article>`;
}

function vehicleRow(s, item) {
  const { energy } = item;
  if (!energy) return `<section class="panel scenario-vehicle">
    <h3>${item.label}</h3><p>De ingevulde EV-afname of zonnestroom past niet binnen het gekozen meetprofiel. Controleer het thuisladen en het aandeel zonnestroom.</p></section>`;
  const results = [...item.results].sort((a,b) => Number(a.id === 'frankAll') - Number(b.id === 'frankAll') || a.energyTotal - b.energyTotal);
  const costs = results.map(result => result.id === 'frankAll' ? Infinity : Math.round(result.energyTotal));
  const order = [...costs].sort((a, b) => a - b);
  const winner = costs.indexOf(order[0]);
  const difference = order[0] === order[1] ? 'Gedeelde laagste kosten'
    : results[winner].label + ' scheelt ' + money(order[1] - order[0]) + ' per jaar';
  const stats = [
    ['Netafname', amount(energy.gridIn)],
    ['Teruglevering', amount(energy.gridOut)],
    ['Thuisladen', amount(energy.jeepKwh + energy.newKwh)],
    ['Directe zonnestroom naar EV', amount(energy.directSolar)],
  ];
  if (s.hotWaterShift || s.otherShift) stats.push(['Verschoven naar zon', amount(energy.hotWaterShift + energy.otherShift)]);
  if (s.batteryOutput) stats.push(['Uit batterij gebruikt', amount(energy.batteryOutput)]);
  const ownershipKnown = item.id === 'jeep' ? s.jeepRunning > 0 : s[item.id + 'Purchase'] > 0;
  return `<section class="panel scenario-vehicle">
    <div class="scenario-vehicle-head"><h3>${item.label}</h3><span>${difference}</span></div>
    <p class="muted small">Basisprofiel vóór Homey-sturing · bedragen op volgorde van jaarkosten. Homey is een simulatie.</p>
    <dl class="scenario-stats">${stats.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
    <div class="scenario-card-grid">${results.map((result, index) => card(
      { ...result, gridIn: result.homey?.gridIn ?? energy.gridIn, taxDiscount: Math.max(0, (result.homey?.gridIn ?? energy.gridIn) - 10000) * s.upperTaxDiscount / 100, gridFee: s.gridFee, taxCredit: s.taxCredit, batteryAnnualCost: s.batteryAnnualCost },
      costs[index] === order[0] && order[0] !== order[1],
    )).join('')}</div>
    ${ownershipKnown ? '' : '<p class="muted small scenario-owner-note">Vul autokosten in voor een vergelijking inclusief bezit.</p>'}
  </section>`;
}

export function mountEnergyScenarios(page, meterProfile) {
  const form = page.querySelector('.scenario-form');
  const results = page.querySelector('#scenarioResults');
  const status = page.querySelector('#scenarioStatus');
  const market = page.querySelector('#scenarioMarket');
  const inputs = page.querySelector('#scenarioInputs');
  const updateQuarterSettings = mountQuarterEnergy(page.querySelector('#quarterEnergy'));
  inputs.innerHTML = groups.map(([title, fields, hint]) => `<details class="scenario-group">
    <summary>${title}</summary>${hint ? `<p class="muted small">${hint}</p>` : ''}<div class="scenario-fields">${fields.map(fieldMarkup).join('')}</div>
    </details>`).join('');

  function restore(values = {}) {
    if (!values.frankRatesLoaded) values = withFrankRates(values);
    for (const [name, fallback] of Object.entries(defaults)) {
      const field = form.elements.namedItem(name);
      field.value = values?.[name] ?? fallback;
      if (!field.value || !field.validity.valid) field.value = fallback;
    }
  }

  function render() {
    if (!form.checkValidity()) {
      status.textContent = 'Controleer de invoer. De bedragen hieronder horen nog bij de vorige geldige invoer.';
      return;
    }
    const s = Object.fromEntries([...new FormData(form)].map(([name, value]) =>
      [name, name === 'profile' || name.endsWith('Date') || name === 'contractStart' || value === '' ? value : Number(value)]));
    const issue = splitError(s);
    if (issue) {
      status.textContent = issue;
      results.replaceChildren();
      return;
    }
    updateQuarterSettings(s);
    const invalidVehicle = replacementVehicles.find(({ id }) => s[id + 'Residual'] > s[id + 'Purchase']);
    if (invalidVehicle) {
      status.textContent = invalidVehicle.name + ' · De restwaarde mag hoogstens gelijk zijn aan de aankoopprijs. De bedragen hieronder horen bij de vorige geldige invoer.';
      return;
    }
    const period = contractPeriod(s.contractStart);
    const dateFormat = new Intl.DateTimeFormat('nl-NL', { dateStyle: 'long', timeZone: 'UTC' });
    page.querySelector('#scenarioPeriod').textContent = 'Vergelijk vast en dynamisch vanaf '
      + dateFormat.format(new Date(period.start)) + ' voor twaalf maanden.';
    const preset = Object.entries(marketCases).find(([, values]) =>
      values.buy === s.dynamicBuy && values.sell === s.dynamicSell);
    market.value = preset?.[0] ?? 'custom';
    const quote = page.querySelector('#frankQuoteSummary');
    const chargeEstimate = Number.isFinite(s.frankChargeMonthly) ? 12 * s.frankChargeMonthly :
      s.jeepKwh * (1 - s.futureSolarShare / 100) * s.frankSmartShare / 100 * s.frankSmartSaving / 100;
    quote.hidden = ![s.frankQuote, s.frankQuoteExport].every(Number.isFinite);
    if (!quote.hidden) {
      const price = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' });
      const variants = frankVariants(s, chargeEstimate, s.frankQuoteExport);
      quote.innerHTML = '<h3>Frank Energie · persoonlijk rekenvoorbeeld</h3>' +
        variants.map(v => {
          const total = s.frankQuote - v.savings;
          return '<p>' + v.title + '<br><strong>' + price.format(total / 12) + ' per maand</strong> · ' + price.format(total) + ' per jaar</p>';
        }).join('') + '<p class="muted">Dit offertevoorbeeld bevat geen Homey-sturing. Slim Verwarmen via Frank is niet bevestigd voor ATAG. Het laadvoordeel volgt je instellingen voor de Jeep. De terugleverbonus is een schatting. Zonder deze bonus betaal je met slim laden en verwarmen ' +
        price.format((s.frankQuote - chargeEstimate - 12 * s.frankHeatMonthly) / 12) +
        ' per maand. Hieronder rekenen we met je eigen meetprofiel en auto.</p>';
    }
    results.innerHTML = calculateScenarios(s).map(item => vehicleRow(s, item)).join('');
    try {
      localStorage.setItem(storageKey, JSON.stringify({ ...s, frankRatesLoaded: true }));
      status.textContent = '';
    } catch {
      status.textContent = 'Je kunt doorrekenen. Deze browser kan je invoer momenteel niet bewaren.';
    }
  }

  let stored;
  try { stored = JSON.parse(localStorage.getItem(storageKey)); } catch {}
  restore({ ...stored, ...meterProfile });
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', event => {
    const { name, value } = event.target;
    if (name === 'profile' && profiles[value]) {
      form.elements.gridIn.value = profiles[value].gridIn;
      form.elements.gridOut.value = profiles[value].gridOut;
    }
    if (name === 'gridIn' || name === 'gridOut') form.elements.profile.value = 'custom';
    if (event.target === market && marketCases[value]) {
      form.elements.dynamicBuy.value = marketCases[value].buy;
      form.elements.dynamicSell.value = marketCases[value].sell;
    }
    render();
  });
  page.querySelector('#scenarioReset').addEventListener('click', () => {
    restore();
    render();
  });
  render();
}

export function addEnergyScenarioPage() {
  const page = document.createElement('section');
  page.className = 'page';
  page.id = 'page-scenario';
  page.setAttribute('aria-labelledby', 'scenarioTitle');
  page.innerHTML = `<div class="page-intro scenario-intro">
    <h1 id="scenarioTitle">Energiescenario’s</h1>
    <section class="panel" id="frankQuoteSummary" hidden></section>
    <p class="muted"><span id="scenarioPeriod"></span> Bereken het effect van zonnepanelen, een warmtepomp en thuisladen.</p>
  </div>
  <form class="panel scenario-form">
    <div class="scenario-form-head">
      <label class="scenario-field">Meetprofiel<select name="profile" id="scenarioProfile">
        <option value="homewizard">Voorbeeld · 5.000 / 4.000 kWh</option>
        <option value="vandebron">Voorbeeld · 8.500 / 7.000 kWh</option>
        <option value="custom">Zelf ingevuld meetprofiel</option>
      </select></label>
      <label class="scenario-field">Dynamische prijzen<select id="scenarioMarket">
        <option value="favorable">Gunstig · 25 ct afname / 6 ct terug</option>
        <option value="middle">Midden · 30 ct afname / 4 ct terug</option>
        <option value="adverse">Ongunstig · 35 ct afname / 2 ct terug</option>
        <option value="custom" disabled>Zelf ingevulde tarieven</option>
      </select></label>
      <button class="secondary" type="button" id="scenarioReset">Herstel standaardwaarden</button>
    </div>
    <p class="muted small">Open een onderdeel om waarden aan te passen. Je invoer wordt in deze browser bewaard.</p>
    <div class="scenario-groups" id="scenarioInputs"></div>
    <p class="small" id="scenarioStatus" role="status"></p>
  </form>
  <details class="panel scenario-method">
    <summary>Autogegevens controleren</summary>
    <ul>
      <li><strong>Jeep Avenger Electric 54 kWh</strong> · 15,5–16,0 kWh/100 km volgens <a href="https://www.jeep.nl/nieuwe-jeep-avenger/elektrisch/engine-modal" target="_blank" rel="noreferrer">Jeep (WLTP)</a>. Het veld voor de Jeep vraagt om thuis geladen kWh op jaarbasis. Gebruik je Ecotap-totaal over twaalf maanden, of reken je geregistreerde periode om naar één jaar. De wisseldatum bepaalt welk deel wordt meegerekend.</li>
      <li><strong>IONIQ 6 RWD 77,4 kWh</strong> · 14,3 (18 inch) of 16,0 (20 inch) volgens <a href="https://dmassets.hyundai.com/is/content/hyundaiautoever/hyundai-ioniq-6-my23-preislistepdf#page=12" target="_blank" rel="noreferrer">Hyundai (WLTP)</a>. Rekenwaarde 17 kWh/100 km.</li>
      <li><strong>Volvo EX30 Single Motor Extended Range 69 kWh</strong> · 17,0–17,2 kWh/100 km volgens de <a href="https://a.storyblok.com/f/325761/x/6973cb02cb/van-mossel-volvo-ex30-1-januari-2026.pdf#page=3" target="_blank" rel="noreferrer">Volvo-prijslijst (WLTP)</a>. Rekenwaarde 19 kWh/100 km.</li>
      <li><strong>Hyundai KONA Electric 65,4 kWh</strong> · 14,7–16,6 kWh/100 km volgens <a href="https://www.hyundai.news/newsroom/dam/eu/models/20230907_kona_electric_driving_experience/hyundai-kona-electric-technical-data-0923.pdf" target="_blank" rel="noreferrer">Hyundai (WLTP)</a>. Rekenwaarde 17 kWh/100 km.</li>
      <li>De rekenwaarden zijn aanpasbare schattingen voor het verbruik aan de laadpaal. Vul alleen de kilometers in die je op thuis geladen stroom rijdt. Neem publiek laden en snelladen eventueel op bij de overige jaarlijkse autokosten.</li>
    </ul>
  </details>
  <section class="panel scenario-method quarter-panel" id="quarterEnergy" aria-labelledby="quarterTitle">
    <h2 id="quarterTitle">HomeWizard-kwartierberekening</h2>
    <p class="muted">Vergelijk dezelfde gemeten afname en teruglevering met je ingevulde contracten. Je CSV blijft in deze browser.</p>
    <label class="scenario-field quarter-file">HomeWizard P1-export · 15 minuten
      <input type="file" accept=".csv,text/csv">
    </label>
    <form class="quarter-options">
      <label class="scenario-field">Dynamische afrekening
        <select name="quarterResolution"><option value="hour">Uurtarief</option><option value="quarter">Kwartiertarief zodra beschikbaar</option></select>
      </label>
      <label class="scenario-field">Energiebelasting dynamisch · ct/kWh
        <input name="quarterTax" type="number" step=".001" min="0" max="200" value="10.65" required>
      </label>
      <label class="scenario-field">Btw op teruggeleverde beursprijs
        <select name="quarterVatFactor"><option value="1">0% · particulier of KOR</option><option value="1.21">21%</option></select>
      </label>
      <label class="quarter-dual"><input type="checkbox" name="quarterMinimum" checked> Wettelijke minimumvergoeding bij dynamisch meenemen</label>
      <details class="quarter-dual">
        <summary>Dal- en normaaltarief per vast contract</summary>
        <p class="small muted">Vul beide tarieven inclusief btw en energiebelasting in als T1 in je export dal en T2 normaal is. Lege velden gebruiken automatisch de contracttarieven met T1 als dal en T2 als normaal. De kwartiertabel verschuift geen gemeten laadmomenten.</p>
        <div id="quarterFixedRates"></div>
      </details>
    </form>
    <button class="secondary" id="quarterRetry" type="button" hidden>Beursprijzen opnieuw ophalen</button>
    <p id="quarterStatus" class="small" role="status"></p>
    <div id="quarterResults"></div>
    <details>
      <summary>Hoe is dit berekend?</summary>
      <ul class="muted small">
        <li>Het dashboard trekt opeenvolgende meterstanden van elkaar af. Afname en teruglevering blijven afzonderlijk. Gaten, dalende telwerken en onduidelijke dubbele tijdstippen blijven buiten de som. In de vergelijking tellen alleen kwartieren met geldige meterstanden én een prijs mee.</li>
        <li>De buitenliggende datums worden gebruikt om Nederlandse day-aheadprijzen op te halen. Bij een uurtarief na september 2025 gebruikt de berekening het gemiddelde van de vier beurskwartieren. Voor oktober 2025 was alleen de uurprijs beschikbaar. Negatieve beursprijzen tellen mee.</li>
        <li>De tabel past je huidige contractaannames toe op historische meterstanden. De vaste kosten, energiekorting, belastinggrens en contractkorting worden naar rato berekend. Bij dynamisch kan de berekening per tariefperiode aanvullen tot 50% van beursprijs plus inkoopvergoeding, exclusief btw en energiebelasting. Daarna wordt de bruto terugleververgoeding per Nederlandse kalendermaand zo nodig aangevuld tot nul. Terugleverkosten staan hier los van. De aanvulling volgt de gepubliceerde VvDE-rekenmethode. De precieze afrekening hangt af van je contract. Auto-, batterij- en andere simulaties staan in de jaarscenario’s hieronder.</li>
      </ul>
      <p class="small">Bronnen: <a href="https://helpdesk.homewizard.com/nl/articles/6664029-hoe-exporteer-en-gebruik-ik-csv-data" target="_blank" rel="noreferrer">HomeWizard CSV-export</a> · <a href="https://api.energy-charts.info/" target="_blank" rel="noreferrer">Energy-Charts.info</a> · Nederlandse beursdata door <a href="https://www.smard.de/" target="_blank" rel="noreferrer">Bundesnetzagentur | SMARD.de</a> onder <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Prijzen omgerekend naar ct/kWh. <a href="https://vvde.nl/dossiers/tarieven-vaste-kosten-en-heffingen/terugleververgoeding-vanaf-2027-toepassing-op-dynamische-contracten/" target="_blank" rel="noreferrer">VvDE-rekenmethode voor terugleverminimum</a>.</p>
    </details>
  </section>
  <div id="scenarioResults" class="scenario-results" aria-label="Vergelijking energiescenario’s"></div>
  <details class="panel scenario-method">
    <summary>Uitgangspunten en bronnen</summary>
    <ul>
      <li>De Jeep loopt in de berekening tot 1 juli 2027. De Jeep-referentie trekt het huidige laadgedrag door over twaalf maanden, zodat je het effect van de autowissel ziet.</li>
      <li>De gemeten netafname en teruglevering bevatten het oude laadgedrag al. De berekening vervangt dat aandeel. Zonnestroom voor de auto kan de teruglevering verlagen. Warm water, overig verbruik en batterij gebruiken alleen het resterende jaaroverschot en vervangen maximaal de resterende netafname. Er is geen simulatie per kwartier.</li>
      <li>Netafname, teruglevering, thuisladen en het aandeel eigen zonnestroom zijn aanpasbare voorbeelden. Vul voor een eigen vergelijking je gemeten jaarcijfers en thuislaadgedrag in. Ecotap-vergoedingen, autokosten en extra maatregelen beginnen op € 0 of 0 kWh. Aankoop en restwaarde worden over de gekozen bezitstermijn verdeeld. Jaarlijkse autokosten worden naar gebruiksdagen toegerekend. Neem publiek laden desgewenst op bij overige autokosten.</li>
      <li>Vattenfall gebruikt de tarieven uit de decembervergelijking. ANWB gebruikt invoerscenario’s voor gewogen gemiddelde prijzen, inclusief belastingen en opslagen bij afname. Netto teruglevering mag ook negatief zijn. De drie vaste Vandebron-aanbiedingen en het dynamische aanbod starten leeg. Meerjarige bedragen zijn een vergelijking op jaarbasis met dezelfde verbruiks- en belastingaannames. De berekening verdeelt een eenmalige korting over de aangeboden looptijd. Voor het dynamische aanbod wordt de ANWB-inkoopopslag vervangen door die van Vandebron. Netto teruglevering bij ANWB dient als beursprijs in hetzelfde scenario, waarop de Vandebron-inhouding wordt toegepast. Bij dubbele tarieven telt de berekening de energiebelasting één keer op bij normaal en dal. Gebruik de oude salderings- en staffeltarieven alleen om de jaarafrekening te lezen. Welkomstkortingen staan op € 0 totdat je je persoonlijke aanbod invult.</li>
      <li>Netbeheer gebruikt het Liander-tarief voor een gebruikelijke bemeten aansluiting t/m 3 × 25 A als startwaarde. Belastingen en netbeheer volgen voor het hele contractjaar de 2027-waarden. De laatste maand valt in 2028. De berekening gebruikt dezelfde grens van 10.000 kWh voor de belastingschijf over twaalf maanden.</li>
    </ul>
    <p class="small">Bronnen voor startwaarden, december 2026</p>
    <ul class="scenario-sources">
      <li><a href="https://zonnetarieven.nl/vergelijkingen/essent-of-vattenfall/" target="_blank" rel="noreferrer">Vattenfall-tarievenvergelijking</a></li>
      <li><a href="https://www.anwb.nl/energie/hoe-werkt-anwb-energie" target="_blank" rel="noreferrer">Prijsopbouw ANWB Energie</a></li>
      <li><a href="https://www.liander.nl/-/media/files/tarieven/consument/2027/jaarlijkse-netbeheerderskosten-stroom-2027.pdf" target="_blank" rel="noreferrer">Netwerkkosten Liander</a></li>
      <li><a href="https://www.engie.nl/zakelijk/klantenservice/energiebelasting/tarieven" target="_blank" rel="noreferrer">Belastingschijven 2027</a></li>
      <li><a href="https://www.essent.nl/kennisbank/stroom-en-gas/energierekening/wijzigingen-energierekening" target="_blank" rel="noreferrer">Vermindering energiebelasting</a></li>
    </ul>
  </details>`;
  document.querySelector('#page-energie').after(page);

  for (const [selector, mobile] of [['#sideNav', false], ['#mobileNav', true]]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.page = 'scenario';
    button.setAttribute('aria-label', 'Energiescenario’s');
    if (!mobile) button.className = 'nav-item';
    button.innerHTML = '<i aria-hidden="true">≋</i>' + (mobile ? '<small>Scenario’s</small>' : 'Energiescenario’s');
    document.querySelector(selector + ' [data-page="energie"]').after(button);
  }
  const meterProfile = readSharedContractOffers(location.hash) ?? readSharedMeterProfile(location.hash);
  if (meterProfile) {
    history.replaceState(history.state, '', location.pathname + location.search + '#energiescenarios');
  }
  mountEnergyScenarios(page, meterProfile);
}
