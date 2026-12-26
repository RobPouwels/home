import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateScenarios, withFrankRates, defaults as scenarioDefaults, profiles as scenarioProfiles, readSharedMeterProfile, readSharedContractOffers, contractPeriod } from '../public/energy-scenario-model.js';

test('energiescenario’s vergelijken beide contracten en behouden de gemeten Jeep-referentie', () => {
  for (const profile of Object.values(scenarioProfiles)) {
    const [reference, ...newVehicles] = calculateScenarios({ ...scenarioDefaults, ...profile });
    assert.equal(reference.energy.gridIn, profile.gridIn);
    assert.equal(reference.energy.gridOut, profile.gridOut);
    assert.equal(reference.results.length, 2);
    assert.equal(newVehicles.flatMap(row => row.results).length, 8);
    assert.equal(reference.energy.jeepKwh, 1500);
    assert.equal(reference.energy.newKwh, 0);
    assert.ok(newVehicles[0].energy.newKwh > newVehicles.at(-1).energy.newKwh);
  }
  const [reference] = calculateScenarios(scenarioDefaults);
  assert.ok(Math.abs(reference.results[0].utility - 1434.04) < .001);
  assert.ok(Math.abs(reference.results[1].utility - 1395.76) < .001);
});

test('energiescenario’s rekenen autowissel, afschrijving en Ecotap per gebruiksperiode', () => {
  const values = {
    ...scenarioDefaults, switchDate: '2027-02-02', futureKm: 10000, ioniqConsumption: 17,
    futureRebate: 25, futureRebateShare: 80, ioniqPurchase: 30000, ioniqResidual: 15000,
    ioniqRunning: 2000, ownershipYears: 5, jeepRebate: 10, jeepRunning: 1200,
  };
  const [jeep, ioniq] = calculateScenarios(values);
  assert.equal(ioniq.energy.jeepKwh, 0);
  assert.equal(ioniq.energy.newKwh, 1700);
  assert.equal(ioniq.results[0].chargingRebate, 340);
  assert.equal(ioniq.results[0].ownership, 5000);
  assert.equal(jeep.results[0].ownership, 1200);
  assert.equal(jeep.results[0].chargingRebate, 150);
});

test('energiescenario’s tellen zonnestroom en batterijverlies één keer en begrenzen verschuiving', () => {
  const [jeep] = calculateScenarios({
    ...scenarioDefaults, gridIn: 1100, gridOut: 500, historicalEvKwh: 0, jeepKwh: 0,
    hotWaterShift: 100, otherShift: 50, batteryOutput: 500, batteryEfficiency: 80,
  });
  assert.equal(jeep.energy.hotWaterShift, 100);
  assert.equal(jeep.energy.otherShift, 50);
  assert.equal(jeep.energy.batteryOutput, 280);
  assert.equal(jeep.energy.gridIn, 670);
  assert.equal(jeep.energy.gridOut, 0);
});

test('energiescenario’s verwerken een negatieve terugleverprijs en weigeren onmogelijke EV-volumes', () => {
  const [jeep] = calculateScenarios({ ...scenarioDefaults, dynamicSell: -4 });
  assert.equal(jeep.results[1].exportCredit, -160);
  const [invalid] = calculateScenarios({ ...scenarioDefaults, gridIn: 1 });
  assert.equal(invalid.energy, null);
});

test('Volvo EX30 en KONA hebben een eigen verbruik en prijs voor elk contract', () => {
  const values = {
    ...scenarioDefaults, switchDate: '2027-02-02', futureKm: 10000,
    ex30Purchase: 30000, ex30Residual: 15000, ex30Running: 2500,
    konaPurchase: 25000, konaResidual: 15000, konaRunning: 2000,
  };
  const vehicles = calculateScenarios(values);
  const ex30 = vehicles.find(vehicle => vehicle.id === 'ex30');
  const kona = vehicles.find(vehicle => vehicle.id === 'kona');
  assert.equal(vehicles.length, 5);
  assert.equal(ex30.energy.newKwh, 1900);
  assert.equal(kona.energy.newKwh, 1700);
  assert.deepEqual(ex30.results.map(result => result.ownership), [5500, 5500]);
  assert.deepEqual(kona.results.map(result => result.ownership), [4000, 4000]);
});

test('Vandebron verschijnt pas met complete tarieven, waarbij nultarief geldig is', () => {
  const values = {
    ...scenarioDefaults, vandebronBuy: 29, vandebronCompensation: 8,
    vandebronExportFee: 4, vandebronMonthly: 0, vandebronBonus: 100,
  };
  const [reference] = calculateScenarios(values);
  const offer = reference.results.find(result => result.id === 'vandebron');
  assert.equal(offer.purchase, 1450);
  assert.equal(offer.exportCredit, 160);
  assert.equal(offer.utility.toFixed(2), '1143.76');
  assert.equal(calculateScenarios({ ...values, vandebronMonthly: '' })[0].results.length, 2);
});

test('een meetprofiellink leest alleen geldige verbruikswaarden', () => {
  assert.deepEqual(readSharedMeterProfile('#meetprofiel=1234,5678'), {
    profile: 'custom', gridIn: 1234, gridOut: 5678,
  });
  assert.equal(readSharedMeterProfile('#meetprofiel=1234,NaN'), null);
  assert.equal(readSharedMeterProfile('#meetprofiel=1234,9999999'), null);
});

test('ieder Vandebron-aanbod doet afzonderlijk mee met gedeelde marktprijs en jaarlijkse korting', () => {
  const values = {
    ...scenarioDefaults,
    vandebronTwoBuy: 29, vandebronTwoCompensation: 8, vandebronTwoExportFee: 4, vandebronTwoMonthly: 10, vandebronTwoBonus: 240,
    vandebronThreeBuy: 28, vandebronThreeCompensation: 7, vandebronThreeExportFee: 5, vandebronThreeMonthly: 9, vandebronThreeBonus: 300,
    vandebronDynamicFee: 1.5, vandebronDynamicExportFee: 2, vandebronDynamicMonthly: 7,
  };
  const [reference] = calculateScenarios(values);
  const byId = Object.fromEntries(reference.results.map(result => [result.id, result]));
  assert.equal(reference.results.length, 8);
  assert.equal(byId.vandebronTwo.bonus, 120);
  assert.equal(byId.vandebronThree.bonus, 100);
  assert.equal(byId.vandebronDynamic.buy.toFixed(2), '29.80');
  assert.equal(byId.vandebronDynamic.sell, 2);
  assert.equal(byId.vandebron, undefined);
});

test('privé-aanbodlink herkent alleen rekenvelden en een geldige contractdatum', () => {
  const values = readSharedContractOffers('#aanbod?contractStart=2027-03-03&vandebronBuy=27.123&gridIn=1234&gridOut=5678&jeepKwh=999');
  assert.deepEqual(values, { vandebronBuy: 27.123, gridIn: 1234, gridOut: 5678, contractStart: '2027-03-03', profile: 'custom' });
  assert.deepEqual(contractPeriod(values.contractStart), { start: '2027-03-03', end: '2028-03-03' });
  assert.equal(readSharedContractOffers('#aanbod?contractStart=2027-02-31&vandebronBuy=geen'), null);
});

test('Frank vergelijkt vast en dynamisch en beloont alleen slim geladen netstroom', () => {
  const settings = { ...scenarioDefaults, frankBuy: 25, frankCompensation: 7, frankExportFee: 3,
    frankMonthly: 8, frankDynamicFee: 2, frankDynamicExportFee: 1, frankDynamicMonthly: 6,
    frankSmartShare: 50, frankSmartSaving: 4 };
  const rows = s => Object.fromEntries(calculateScenarios(s)[0].results.map(r => [r.id, r]));
  const { frank, frankDynamic, frankSmart } = rows(settings);
  assert.equal(frank.sell, 4);
  assert.equal(frankDynamic.buy, 30.3);
  assert.equal(frankDynamic.sell, 3);
  assert.equal(frankSmart.smartKwh, 525);
  assert.equal((frankDynamic.energyTotal - frankSmart.energyTotal).toFixed(2), '21.00');
  assert.equal(rows({ ...settings, futureSolarShare: 100 }).frankSmart.smartSaving, 0);
  assert.equal(rows({ ...settings, frankDynamicMonthly: '' }).frankSmart, undefined);
});

test('Frank vult lege tarieven aan en behoudt eigen waarden', () => {
  const settings = withFrankRates(scenarioDefaults);
  const rows = calculateScenarios(settings)[0].results;
  const plan = id => rows.find(r => r.id === id);
  assert.equal(plan('frank').buy, 32.8971);
  assert.equal(plan('frank').sell.toFixed(2), '0.50');
  assert.equal(plan('frankDynamic').sell.toFixed(2), '5.82');
  assert.equal(plan('frankDynamic').subscription, 87);
  assert.equal(plan('frankSmart').smartSaving.toFixed(2), '28.77');
  assert.equal(withFrankRates({ frankDynamicMonthly: 0, frankSmartSaving: 0 }).frankSmartSaving, 0);
});

test('dubbel tarief verschuift alleen EV-netstroom in normaaluren en bewaart de belasting', () => {
  const values = { ...scenarioDefaults, splitNormal: 2000, splitLow: 3000, fixedNormalRate: 20,
    fixedLowRate: 10, fixedPowerTax: 11, splitShift: 100 };
  const rows = s => calculateScenarios(s)[0].results;
  const [base, smart] = rows(values);
  assert.equal(base.buy, 25);
  assert.equal(smart.shifted, 420);
  assert.equal(base.utility - smart.utility, 42);
  assert.equal(rows({ ...values, splitEvNormal: 0 })[1].shifted, 0);
  assert.equal(rows({ ...values, futureSolarShare: 100 })[1].shifted, 0);
  assert.equal(rows({ ...values, splitShift: 50 })[1].shifted, 210);
});

test('Homey verlaagt afname en export, corrigeert bonus en sluit dubbele verwarming uit', () => {
  const s = withFrankRates({...scenarioDefaults, frankSolarPercent: 15, frankHeatMonthly: 23, frankSpotSell: 8});
  const rows = calculateScenarios(s)[0].results;
  const h = rows.find(r => r.id === 'frankSolarHomey');
  assert.equal(h.homey.gridIn, 4400);
  assert.equal(h.homey.gridOut, 3400);
  assert.equal(h.homey.timing, 42);
  assert.equal(h.solar.toFixed(2), '40.80');
  assert.ok(!rows.some(r => r.id === 'frankAllHomey'));
  assert.equal(rows.find(r => r.id === 'frankHomey').homey.cheap, 0);
  const off = calculateScenarios({...s, homeySun: 0, homeyCheap: 0})[0];
  assert.ok(!off.results.some(r => r.homey));
});

test('Homey en dalladen verschuiven verschillende kWh en verrekenen belasting boven 10000', () => {
  const s = {...scenarioDefaults, gridIn: 10300, splitNormal: 5000, splitLow: 5300,
    vandebronNormalRate: 20, vandebronLowRate: 15, vandebronCompensation: 7,
    vandebronExportFee: 6, vandebronMonthly: 10, upperTaxDiscount: 2};
  const rows = calculateScenarios(s)[0].results;
  const h = rows.find(r => r.id === 'vandebronOffPeakHomey');
  assert.equal(h.homey.saving.toFixed(2), '171.90');
  assert.equal(h.normalKwh, rows.find(r => r.id === 'vandebronOffPeak').normalKwh - 600);
  const capped = calculateScenarios({...s, hotWaterShift: 400, homeyCheap: 0})[0];
  assert.equal(capped.results.find(r => r.homey).homey.sun, 200);
});
