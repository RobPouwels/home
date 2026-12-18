const storageKey = 'thuis_auto_shortlist_v1';
const example = {
  id: 'van-mossel-149538310',
  name: 'Hyundai KONA Electric Premium Sky 65,4 kWh',
  price: '29900',
  mileage: '51499',
  registration: '2023-09',
  plate: 'T-439-VX',
  battery: '65.4',
  range: '454',
  consumption: '16.6',
  dealer: 'Van Mossel Volkswagen Waalwijk',
  address: 'Van Andelstraat 1, 5141 PB Waalwijk',
  phone: '0416 671 111',
  url: 'https://www.vanmossel.nl/exclusieve-occasions/voorraad/149538310-1-hyundai-kona-electric-premium-sky-654-kwh',
  notes: [
    'Advertentie bekeken op 19 december 2026. De dealer vermeldt een proefritoptie. Bel vooraf om te vragen of de auto er nog staat.',
    'Demo, 160 kW (218 pk), adaptieve cruisecontrol met stop/go, 19 inch lichtmetalen velgen, klimaatregeling en Apple CarPlay / Android Auto.',
    'Hyundai-modelgegevens: circa 11 kW AC (3 fasen) en circa 41 minuten snelladen van 10% naar 80% bij een 100 kW-lader, onder geschikte omstandigheden.',
    'Volgens de advertentie zijn een geldige APK, tenaamstelling en 12 maanden BOVAG-garantie inbegrepen. Het optionele servicepakket van € 995 bevat een accurapport.',
    'Vraag naar de gemeten accugezondheid, onderhoudshistorie, resterende fabrieksgarantie op de hoogvoltaccu en de staat van de banden. Test tijdens de proefrit ook het comfort en de laadruimte.',
  ].join('\n\n'),
};
const fields = [
  ['name', 'Merk, model en uitvoering', 'text', { required: true, maxlength: 140 }],
  ['price', 'Vraagprijs (€)', 'number', { min: 0, max: 10000000 }],
  ['mileage', 'Kilometerstand (km)', 'number', { min: 0, max: 2000000 }],
  ['registration', 'Eerste registratie', 'month'],
  ['plate', 'Kenteken', 'text', { maxlength: 20 }],
  ['battery', 'Accu (kWh)', 'number', { min: 0, max: 300, step: 0.1 }],
  ['range', 'Actieradius WLTP (km)', 'number', { min: 0, max: 2000 }],
  ['consumption', 'Verbruik WLTP (kWh/100 km)', 'number', { min: 0, max: 100, step: 0.1 }],
  ['dealer', 'Dealer of aanbieder', 'text', { maxlength: 150 }],
  ['address', 'Adres voor bezichtiging', 'text', { maxlength: 200 }],
  ['phone', 'Telefoon', 'tel', { maxlength: 40 }],
  ['url', 'Link naar advertentie of proefrit', 'url', { maxlength: 2000 }],
  ['notes', 'Uitrusting, garantie en aandachtspunten', 'textarea', { maxlength: 4000, rows: 5 }],
];
const euro = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const number = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 1 });
const month = new Intl.DateTimeFormat('nl-NL', { year: 'numeric', month: 'long', timeZone: 'UTC' });

export function listingUrl(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

function element(tag, value = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = value;
  node.className = className;
  return node;
}

function displayValue(key, value) {
  if (!value) return '';
  if (key === 'price') return euro.format(value);
  if (key === 'registration' && /^\d{4}-\d{2}$/.test(value)) {
    const date = new Date(`${value}-01T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? value : month.format(date);
  }
  if (['mileage', 'battery', 'range', 'consumption'].includes(key)) return number.format(value);
  return value;
}

function carCard(car, edit, remove) {
  const card = element('article', '', 'panel auto-card');
  const title = element('h2', car.name);
  const price = element('strong', displayValue('price', car.price), 'auto-price');
  const specs = element('dl', '', 'scenario-stats auto-specs');
  for (const [key, label] of fields.slice(2, 11)) {
    const value = displayValue(key, car[key]);
    if (!value) continue;
    const stat = element('div');
    stat.append(element('dt', label), element('dd', value));
    specs.append(stat);
  }
  card.append(title, price, specs);
  if (car.notes) card.append(element('p', car.notes, 'auto-notes'));
  const actions = element('div', '', 'auto-actions');
  const url = listingUrl(car.url);
  if (url) {
    const link = element('a', 'Advertentie en proefrit ↗', 'secondary');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    actions.append(link);
  }
  const editButton = element('button', 'Bewerken', 'secondary');
  const removeButton = element('button', 'Verwijderen', 'secondary');
  editButton.addEventListener('click', () => edit(car));
  removeButton.addEventListener('click', () => remove(car));
  actions.append(editButton, removeButton);
  card.append(actions);
  return card;
}

export function addAutoShortlistPage() {
  const anchor = document.querySelector('#page-scenario');
  const page = element('section', '', 'page');
  page.id = 'page-autos';
  page.setAttribute('aria-labelledby', 'autoTitle');
  page.innerHTML = `<div class="page-intro">
    <h1 id="autoTitle">Auto’s</h1>
    <p class="muted">Bewaar occasions om prijs, uitvoering en proefritmogelijkheden te vergelijken. Je shortlist wordt in deze browser opgeslagen.</p>
    <button class="primary" type="button" id="autoAdd">Auto toevoegen</button>
    <p id="autoStatus" class="muted" role="status"></p>
  </div>
  <form class="panel auto-form" hidden>
    <h2 id="autoFormTitle">Auto toevoegen</h2>
    <div class="auto-fields"></div>
    <p id="autoFormError" class="error" role="alert"></p>
    <div class="auto-actions">
      <button class="primary" type="submit">Opslaan</button>
      <button class="secondary" type="button" id="autoCancel">Annuleren</button>
    </div>
  </form>
  <div class="auto-list"></div>`;
  anchor.after(page);

  for (const navId of ['sideNav', 'mobileNav']) {
    const navAnchor = document.querySelector(`#${navId} [data-page="scenario"]`);
    const button = element('button');
    button.type = 'button';
    button.dataset.page = 'autos';
    const mobile = navId === 'mobileNav';
    if (!mobile) button.className = 'nav-item';
    const icon = element('i', '🚘');
    icon.setAttribute('aria-hidden', 'true');
    button.append(icon, mobile ? element('small', 'Auto’s') : 'Auto’s');
    navAnchor.after(button);
  }

  const list = page.querySelector('.auto-list');
  const form = page.querySelector('form');
  const addButton = page.querySelector('#autoAdd');
  const status = page.querySelector('#autoStatus');
  const formError = page.querySelector('#autoFormError');
  let cars = [example];
  let editingId = null;
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(stored)) cars = stored.filter(car => typeof car?.id === 'string' && typeof car.name === 'string');
  } catch {
    status.textContent = 'De opgeslagen shortlist kon niet worden geladen.';
  }

  for (const [key, labelText, type, attributes] of fields) {
    const label = element('label', labelText, 'scenario-field');
    const input = element(type === 'textarea' ? 'textarea' : 'input');
    if (type !== 'textarea') input.type = type;
    else label.classList.add('auto-field-wide');
    input.name = key;
    for (const [attribute, value] of Object.entries(attributes ?? {})) {
      input.setAttribute(attribute, value);
    }
    label.append(input);
    form.querySelector('.auto-fields').append(label);
  }

  function startEdit(car = {}) {
    editingId = car.id ?? null;
    page.querySelector('#autoFormTitle').textContent = editingId ? 'Auto bewerken' : 'Auto toevoegen';
    for (const [key] of fields) form.elements.namedItem(key).value = car[key] ?? '';
    formError.textContent = '';
    form.hidden = false;
    form.elements.namedItem('name').focus();
  }

  function closeForm() {
    form.hidden = true;
    editingId = null;
    addButton.focus();
  }

  function render() {
    list.replaceChildren(...cars.map(car => carCard(car, startEdit, remove)));
    if (!cars.length) list.append(element('p', 'Je shortlist is leeg.', 'muted'));
  }

  function save(nextCars) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextCars));
    } catch {
      return false;
    }
    cars = nextCars;
    status.textContent = '';
    render();
    return true;
  }

  function remove(car) {
    if (!window.confirm(`Wil je ${car.name} verwijderen?`)) return;
    if (!save(cars.filter(item => item.id !== car.id))) {
      status.textContent = 'Verwijderen is mislukt. Browseropslag is niet beschikbaar.';
      return;
    }
    if (editingId === car.id) closeForm();
    else addButton.focus();
    status.textContent = 'Auto verwijderd.';
  }

  addButton.addEventListener('click', () => startEdit());
  page.querySelector('#autoCancel').addEventListener('click', closeForm);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const car = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]));
    if (!car.name || (car.url && !listingUrl(car.url))) {
      formError.textContent = 'Vul de naam van de auto in. Gebruik voor de advertentie een link die begint met https:// of http://.';
      return;
    }
    car.id = editingId ?? crypto.randomUUID();
    const nextCars = editingId ? cars.map(item => item.id === car.id ? car : item) : [...cars, car];
    if (!save(nextCars)) {
      formError.textContent = 'Opslaan is mislukt. Browseropslag is niet beschikbaar.';
      return;
    }
    closeForm();
    status.textContent = 'Auto opgeslagen.';
  });
  render();
}
