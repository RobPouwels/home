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

export const defaults = {
  profile: 'homewizard',
  gridIn: profiles.homewizard.gridIn,
  gridOut: profiles.homewizard.gridOut,
  fixedBuy: 30.12, fixedCompensation: 8.05, fixedExportFee: 4.11, fixedMonthly: 10.99, fixedBonus: 0,
  ...blankFixedTerms,
  vandebronDynamicFee: '', vandebronDynamicExportFee: '', vandebronDynamicMonthly: '', vandebronDynamicBonus: 0,
  frankDynamicFee: '', frankDynamicExportFee: '', frankDynamicMonthly: '', frankDynamicBonus: 0,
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
  const offerFields = Object.keys(defaults).filter(key => /^(vandebron|frank)/.test(key));
  const fields = [...offerFields, 'dynamicBuy', 'dynamicSell', 'gridIn', 'gridOut'];
  const values = {};
  for (const field of fields) {
    const value = query.get(field);
    if (value !== null && /^-?\d{1,7}(?:\.\d{1,4})?$/.test(value)) values[field] = Number(value);
  }
  const start = query.get('contractStart');
  if (start && /^2027-\d{2}-\d{2}$/.test(start) && Number.isFinite(Date.parse(start))
    && new Date(start).toISOString().slice(0, 10) === start) values.contractStart = start;
  if (Number.isFinite(values.gridIn) && Number.isFinite(values.gridOut)) values.profile = 'custom';
  return Object.keys(values).length ? values : null;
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
    if ([buy, compensation, fee, monthly].every(Number.isFinite)) {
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

  return contracts;
}

export function calculateScenarios(s) {
  const fraction = daysFraction(s.switchDate, contractPeriod(s.contractStart));
  const contracts = scenarioContracts(s);
  const frank = contracts.find(c => c.id === 'frankDynamic');
  if (frank) contracts.push({ ...frank, id: 'frankSmart', label: frank.label + ' + slim laden' });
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

    const results = contracts.map(contract => {
      const purchase = (energy.gridIn * contract.buy - Math.max(0, energy.gridIn - 10000) * s.upperTaxDiscount) / 100;
      const exportCredit = energy.gridOut * contract.sell / 100;
      const subscription = 12 * contract.monthly;
      const smartKwh = contract.id === 'frankSmart'
        ? Math.min(energy.gridIn, energy.jeepKwh + energy.newKwh - energy.directSolar) * s.frankSmartShare / 100 : 0;
      const smartSaving = smartKwh * s.frankSmartSaving / 100;
      const utility = purchase - smartSaving - exportCredit + subscription + s.gridFee - s.taxCredit - contract.bonus;
      const energyTotal = utility + s.batteryAnnualCost - chargingRebate;
      return { ...contract, smartKwh, smartSaving, purchase, exportCredit, subscription, utility, chargingRebate,
        ownership, energyTotal, total: energyTotal + ownership };
    });
    return { ...vehicle, energy, results };
  });
}
