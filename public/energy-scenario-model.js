export const profiles = {
  homewizard: { gridIn: 5000, gridOut: 4000 },
  vandebron: { gridIn: 8500, gridOut: 7000 },
};

export const marketCases = {
  favorable: { buy: 25, sell: 6 },
  middle: { buy: 30, sell: 4 },
  adverse: { buy: 35, sell: 2 },
};

export const vandebronFixedTerms = [
  { id: 'vandebron', years: 1 },
  { id: 'vandebronTwo', years: 2 },
  { id: 'vandebronThree', years: 3 },
];
export const fixedOffers = [...vandebronFixedTerms.map(term => ({ ...term, provider: 'Vandebron' })),
  { id: 'frank', years: 1, provider: 'Frank Energie' }];
const blankFixedTerms = Object.fromEntries(fixedOffers.flatMap(({ id }) =>
  ['Buy', 'Compensation', 'ExportFee', 'Monthly', 'Bonus'].map(field => [id + field, field === 'Bonus' ? 0 : '']),
));

export const fixedIds = ['fixed', ...fixedOffers.map(o => o.id)];
export const defaults = {
  homeySun: 600, homeyCheap: 600, homeySpread: 7,
  splitNormal: '', splitLow: '', splitShift: 100, splitEvNormal: '',
  ...Object.fromEntries(fixedIds.flatMap(id => [[id+'NormalRate',''], [id+'LowRate',''], [id+'PowerTax',10.65]])),
  profile: 'homewizard',
  gridIn: profiles.homewizard.gridIn,
  gridOut: profiles.homewizard.gridOut,
  fixedBuy: 30.12, fixedCompensation: 8.05, fixedExportFee: 4.11, fixedMonthly: 10.99, fixedBonus: 0,
  ...blankFixedTerms,
  vandebronDynamicFee: '', vandebronDynamicExportFee: '', vandebronDynamicMonthly: '', vandebronDynamicBonus: 0,
  frankDynamicFee: '', frankDynamicExportFee: '', frankDynamicMonthly: '', frankDynamicBonus: 0,
  frankSpotBuy: '', frankSpotSell: '', frankTax: '', frankChargeMonthly: '',
  frankSolarPercent: 0, frankHeatMonthly: 0, frankQuote: '', frankQuoteExport: '',
  frankSmartSaving: 0, frankSmartShare: 100,
  anwbPurchaseFee: 1.7,
  dynamicBuy: 30, dynamicSell: 4, dynamicMonthly: 8.50, dynamicBonus: 0,
  gridFee: 582.45, taxCredit: 628.69, upperTaxDiscount: 2.4442,
  contractStart: '2027-02-02', switchDate: '2027-07-01',
  historicalEvKwh: 1500, historicalSolarShare: 30, jeepKwh: 1500, futureSolarShare: 30,
  futureKm: 12000, ioniqConsumption: 17, ex30Consumption: 19, konaConsumption: 17, compactConsumption: 15,
  jeepRebate: 0, jeepRebateShare: 100, futureRebate: 0, futureRebateShare: 0,
  jeepRunning: 0,
  ioniqPurchase: 0, ioniqResidual: 0, ioniqRunning: 0,
  ex30Purchase: 0, ex30Residual: 0, ex30Running: 0,
  konaPurchase: 0, konaResidual: 0, konaRunning: 0,
  compactPurchase: 0, compactResidual: 0, compactRunning: 0, ownershipYears: 5,
  hotWaterShift: 0, otherShift: 0, batteryOutput: 0, batteryEfficiency: 90, batteryAnnualCost: 0,
};

// Published reference prices, separate from the empty manual offer form.
export const frankRates = {
  frankBuy: 32.8971, frankCompensation: 10.256, frankExportFee: 9.756, frankMonthly: 30,
  frankDynamicFee: 1.82, frankDynamicExportFee: -1.82, frankDynamicMonthly: 7.25,
  frankSmartSaving: 2.74,
};

export function withFrankRates(values = {}) {
  const result = { ...values };
  const emptyDynamic = !['Fee', 'ExportFee', 'Monthly'].some(key => Number.isFinite(result['frankDynamic' + key]));
  for (const [key, rate] of Object.entries(frankRates)) {
    if (!Number.isFinite(result[key]) || (key === 'frankSmartSaving' && emptyDynamic && result[key] === 0)) {
      result[key] = rate;
    }
  }
  return result;
}

export function contractPeriod(start = defaults.contractStart) {
  const end = new Date(start + 'T00:00:00Z');
  end.setUTCFullYear(end.getUTCFullYear() + 1);
  return { start, end: end.toISOString().slice(0, 10) };
}

export const replacementVehicles = [
  { id: 'ioniq', name: 'IONIQ 6 RWD 77,4 kWh' },
  { id: 'ex30', name: 'Volvo EX30 Single Motor Extended Range' },
  { id: 'kona', name: 'Hyundai KONA Electric 65,4 kWh' },
  { id: 'compact', name: 'Compacte EV naar keuze' },
];

const vehicles = [
  { id: 'jeep', label: 'Jeep Avenger als referentie' },
  ...replacementVehicles.map(({ id, name }) => ({ id, label: name })),
];

function daysFraction(switchDate, period) {
  const start = Date.parse(period.start);
  const end = Date.parse(period.end);
  const change = Date.parse(switchDate);
  return Math.min(1, Math.max(0, (change - start) / (end - start)));
}

function usage(s, upcomingKwh, jeepFraction) {
  const gridShare = 1 - s.historicalSolarShare / 100;
  const historicalGrid = s.historicalEvKwh * gridShare;
  if (historicalGrid > s.gridIn) return null;

  const jeepKwh = s.jeepKwh * jeepFraction;
  const newKwh = upcomingKwh * (1 - jeepFraction);
  const directSolar = (jeepKwh + newKwh) * s.futureSolarShare / 100;
  const availableSolar = s.gridOut + s.historicalEvKwh * (1 - gridShare);
  if (directSolar > availableSolar) return null;

  const netBeforeShift = s.gridIn - historicalGrid + jeepKwh + newKwh - directSolar;
  const exportBeforeShift = availableSolar - directSolar;
  const shift = Math.min(s.hotWaterShift + s.otherShift, netBeforeShift, exportBeforeShift);
  const hotWaterShift = Math.min(s.hotWaterShift, shift);
  const efficiency = s.batteryEfficiency / 100;
  const batteryOutput = Math.min(s.batteryOutput, netBeforeShift - shift, (exportBeforeShift - shift) * efficiency);
  return {
    gridIn: netBeforeShift - shift - batteryOutput,
    gridOut: exportBeforeShift - shift - batteryOutput / efficiency,
    jeepKwh, newKwh, directSolar, hotWaterShift, otherShift: shift - hotWaterShift, batteryOutput,
  };
}

export function readSharedMeterProfile(hash) {
  const match = /^#meetprofiel=(\d{1,7}),(\d{1,7})$/.exec(hash);
  if (!match) return null;
  const [gridIn, gridOut] = match.slice(1).map(Number);
  return gridIn <= 1000000 && gridOut <= 1000000 ? { profile: 'custom', gridIn, gridOut } : null;
}

export function readSharedContractOffers(hash) {
  if (!hash.startsWith('#aanbod?')) return null;
  const query = new URLSearchParams(hash.slice(8));
  const offerFields = Object.keys(defaults).filter(key => /^(vandebron|frank|split|fixed)/.test(key));
  const fields = [...offerFields, 'gridFee', 'taxCredit', 'dynamicBuy', 'dynamicSell', 'gridIn', 'gridOut'];
  const values = {};
  for (const field of fields) {
    const value = query.get(field);
    if (value !== null && /^-?\d{1,7}(?:\.\d{1,4})?$/.test(value)) values[field] = Number(value);
  }
  if (query.get('frankChargeMonthly') === '') values.frankChargeMonthly = '';
  const start = query.get('contractStart');
  if (start && /^2027-\d{2}-\d{2}$/.test(start) && Number.isFinite(Date.parse(start))
    && new Date(start).toISOString().slice(0, 10) === start) values.contractStart = start;
  if (Number.isFinite(values.gridIn) && Number.isFinite(values.gridOut)) values.profile = 'custom';
  return Object.keys(values).length ? values : null;
}

export function splitError(s) {
  const active = fixedIds.filter(id => Number.isFinite(s[id+'NormalRate']) || Number.isFinite(s[id+'LowRate']));
  if (active.some(id => !['NormalRate','LowRate','PowerTax'].every(k => Number.isFinite(s[id+k]))))
    return 'Vul per dubbel contract normaal, dal en energiebelasting in.';
  if ((active.length || Number.isFinite(s.splitNormal) || Number.isFinite(s.splitLow)) &&
      (![s.splitNormal, s.splitLow].every(Number.isFinite) || s.splitNormal + s.splitLow !== s.gridIn))
    return 'Normaal en dal moeten samen gelijk zijn aan de netafname. Controleer het meetprofiel.';
  return '';
}

function dualRates(s, id) {
  const normal = s[id+'NormalRate'], low = s[id+'LowRate'], tax = s[id+'PowerTax'];
  if (![normal, low, tax, s.splitNormal, s.splitLow].every(Number.isFinite) || s.splitNormal + s.splitLow !== s.gridIn) return null;
  const share = s.gridIn ? s.splitNormal / s.gridIn : 0;
  return { normal, low, tax, share, buy: share * normal + (1 - share) * low + tax };
}

function fixedVariants(s, energy, c) {
  if (!c.dual) return [c];
  const { normal, low, share } = c.dual;
  const ev = Math.min(energy.gridIn, Math.max(0, energy.jeepKwh + energy.newKwh - energy.directSolar));
  const normalKwh = energy.gridIn * share;
  const evShare = Number.isFinite(s.splitEvNormal) ? s.splitEvNormal / 100 : share;
  const shifted = Math.min(normalKwh, ev * evShare) * s.splitShift / 100;
  const dalSaving = shifted * (normal - low) / 100;
  return [{ ...c, normalKwh }, { ...c, id: c.id+'OffPeak', label: c.label+' + laden in daluren',
    normalKwh: normalKwh - shifted, shifted, dalSaving, savings: dalSaving }];
}

export function scenarioContracts(s) {
  const contracts = [
    { id: 'fixed', label: 'Vattenfall · 1 jaar vast', buy: s.fixedBuy,
      sell: s.fixedCompensation - s.fixedExportFee, monthly: s.fixedMonthly, bonus: s.fixedBonus },
    { id: 'dynamic', label: 'ANWB Energie · dynamisch', buy: s.dynamicBuy,
      sell: s.dynamicSell, monthly: s.dynamicMonthly, bonus: s.dynamicBonus },
  ];
  for (const { id, years, provider } of fixedOffers) {
    const [buy, compensation, fee, monthly] = ['Buy', 'Compensation', 'ExportFee', 'Monthly'].map(key => s[id + key]);
    if ([dualRates(s, id)?.buy ?? buy, compensation, fee, monthly].every(Number.isFinite)) {
      contracts.push({ id, label: provider + ' · ' + years + ' jaar vast', buy, sell: compensation - fee,
        monthly, years, bonus: s[id + 'Bonus'] / years });
    }
  }
  for (const [id, provider] of [['vandebronDynamic', 'Vandebron'], ['frankDynamic', 'Frank Energie']]) {
    const [buyFee, sellFee, monthly] = ['Fee', 'ExportFee', 'Monthly'].map(key => s[id + key]);
    if (![buyFee, sellFee, monthly].every(Number.isFinite)) continue;
    contracts.push({ id, label: provider + ' · dynamisch', buyFee, sellFee,
      buy: s.dynamicBuy - s.anwbPurchaseFee + buyFee, sell: s.dynamicSell - sellFee,
      monthly, bonus: s[id + 'Bonus'] });
  }

  return contracts.map(c => {
    if (!fixedIds.includes(c.id)) return c;
    const dual = dualRates(s, c.id);
    return dual ? { ...c, dual, buy: dual.buy } : c;
  });
}

export function frankVariants(s, charge, grossExport) {
  const solar = Math.max(0, grossExport) * s.frankSolarPercent / 100;
  const heat = 12 * s.frankHeatMonthly;
  return [
    ['frankDynamic', 'Dynamisch', 0, 0, 0],
    ['frankSmart', 'Dynamisch + slim laden', charge, 0, 0],
    ['frankSolar', 'Dynamisch + slim laden en slim terugleveren', charge, solar, 0],
    ['frankAll', 'Dynamisch + slim laden, terugleveren en verwarmen', charge, solar, heat],
  ].map(([id, title, smartSaving, solar, heat]) =>
    ({ id, title, smartSaving, solar, heat, savings: smartSaving + solar + heat }));
}

// Keep EV load and already shifted hot water out of the heat budget.
function homeyVariant(s, e, base) {
  if (!/^(vandebron|frank)/.test(base.id) || base.id === 'frankAll') return [];
  const ev = Math.min(e.gridIn, Math.max(0, e.jeepKwh + e.newKwh - e.directSolar));
  const available = e.gridIn - ev;
  const sun = Math.min(available, e.gridOut, Math.max(0, s.homeySun - e.hotWaterShift));
  let cheap = Math.min(s.homeyCheap, available - sun);
  let spread = s.homeySpread;
  let solarPrice = base.buy;
  let normalKwh = base.normalKwh;
  if (base.dual) {
    const { normal, low, tax, share } = base.dual;
    const evNormal = Math.min(e.gridIn * share, ev * (Number.isFinite(s.splitEvNormal) ? s.splitEvNormal / 100 : share));
    const normalAvailable = Math.min(available, Math.max(0, e.gridIn * share - evNormal));
    // Conservatively displace off-peak heat first, then move separate peak load.
    const fromNormal = Math.max(0, sun - (available - normalAvailable));
    spread = Math.max(0, normal - low);
    cheap = spread ? Math.min(cheap, normalAvailable - fromNormal) : 0;
    normalKwh -= fromNormal + cheap;
    solarPrice = low + tax + (sun ? fromNormal / sun * (normal - low) : 0);
  } else if (base.buyFee === undefined) cheap = 0;
  if (!sun && !cheap) return [];
  const gridIn = e.gridIn - sun, gridOut = e.gridOut - sun;
  const taxLoss = (Math.max(0, e.gridIn - 10000) - Math.max(0, gridIn - 10000)) * s.upperTaxDiscount / 100;
  const timing = cheap * spread / 100;
  const solar = e.gridOut ? (base.solar || 0) * gridOut / e.gridOut : 0;
  const purchase = base.purchase - sun * solarPrice / 100 - timing + taxLoss;
  const exportCredit = gridOut * base.sell / 100;
  const saving = base.purchase - purchase - (base.exportCredit - exportCredit) - ((base.solar || 0) - solar);
  return [{ ...base, id: base.id + 'Homey', label: base.label + ' + Homey-warmtesturing',
    homey: { sun, cheap, timing, saving, gridIn, gridOut }, solar, normalKwh, purchase, exportCredit,
    savings: (base.savings || 0) - (base.solar || 0) + solar,
    utility: base.utility - saving, energyTotal: base.energyTotal - saving, total: base.total - saving }];
}

export function calculateScenarios(s) {
  const fraction = daysFraction(s.switchDate, contractPeriod(s.contractStart));
  const contracts = scenarioContracts(s);
  const frank = contracts.find(c => c.id === 'frankDynamic');
  if (frank) {
    if (Number.isFinite(s.frankSpotBuy) && Number.isFinite(s.frankTax)) frank.buy = s.frankSpotBuy + s.frankTax + frank.buyFee;
    if (Number.isFinite(s.frankSpotSell)) frank.sell = s.frankSpotSell - frank.sellFee;
  }
  return vehicles.map(vehicle => {
    const reference = vehicle.id === 'jeep';
    const jeepFraction = reference ? 1 : fraction;
    const upcomingKwh = reference ? 0 : s.futureKm * s[vehicle.id + 'Consumption'] / 100;
    const energy = usage(s, upcomingKwh, jeepFraction);
    if (!energy) return { ...vehicle, energy };

    const chargingRebate = (energy.jeepKwh * s.jeepRebate * s.jeepRebateShare
      + energy.newKwh * s.futureRebate * s.futureRebateShare) / 10000;
    const ownership = s.jeepRunning * jeepFraction + (reference ? 0 :
      ((s[vehicle.id + 'Purchase'] - s[vehicle.id + 'Residual']) / s.ownershipYears
        + s[vehicle.id + 'Running']) * (1 - jeepFraction));

    const smartKwh = Math.min(energy.gridIn, energy.jeepKwh + energy.newKwh - energy.directSolar) * s.frankSmartShare / 100;
    const charge = Number.isFinite(s.frankChargeMonthly)
      ? (smartKwh > 0 ? 12 * s.frankChargeMonthly : 0) : smartKwh * s.frankSmartSaving / 100;
    const plans = contracts.flatMap(c => c !== frank ? fixedVariants(s, energy, c) :
      frankVariants(s, charge, energy.gridOut * (c.sell + c.sellFee) / 100)
        .map(v => ({ ...c, ...v, label: 'Frank Energie · ' + v.title })));
    const results = plans.map(contract => {
      const purchase = (energy.gridIn * contract.buy - Math.max(0, energy.gridIn - 10000) * s.upperTaxDiscount) / 100;
      const exportCredit = energy.gridOut * contract.sell / 100;
      const subscription = 12 * contract.monthly;
      const utility = purchase - (contract.savings ?? 0) - exportCredit + subscription + s.gridFee - s.taxCredit - contract.bonus;
      const energyTotal = utility + s.batteryAnnualCost - chargingRebate;
      return { ...contract, smartKwh, purchase, exportCredit, subscription, utility, chargingRebate,
        ownership, energyTotal, total: energyTotal + ownership };
    });
    const homey = results.flatMap(base => homeyVariant(s, energy, base));
    return { ...vehicle, energy, results: results.concat(homey) };
  });
}
