// Railbook front end. Plain DOM: every value from the API is written with textContent, never as HTML.

const MAX_PASSENGERS = 6;
const IST = 'Asia/Kolkata';
const CLASS_NAMES = { SL: 'Sleeper', '3A': 'AC 3 tier', '2A': 'AC 2 tier', '1A': 'AC first class' };

const state = {
  stations: [],
  trips: [],
  trip: null,
  totalSeats: 0,
  taken: new Set(),
  chosen: [],
  passengers: 1,
  lastBooking: null,
};

const $ = (id) => document.getElementById(id);

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k in node && typeof v !== 'string') node[k] = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined) node.append(c);
  return node;
}

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const time = new Intl.DateTimeFormat('en-IN', { timeZone: IST, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const day = new Intl.DateTimeFormat('en-IN', { timeZone: IST, weekday: 'short', day: 'numeric', month: 'short' });
const fmtMoney = (cents) => money.format(cents / 100);
const fmtTime = (iso) => time.format(new Date(iso));
const fmtDay = (iso) => day.format(new Date(iso));

function duration(a, b) {
  const mins = Math.round((new Date(b) - new Date(a)) / 60000);
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;
}

function todayIst() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(new Date());
}

async function api(path, options = {}) {
  const init = { ...options, headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) } };
  let res;
  try {
    res = await fetch(path, init);
  } catch {
    throw new Error('We could not reach the server. Check your connection and try again.');
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function notify(message, kind = 'info') {
  const n = $('notice');
  if (!message) { n.hidden = true; return; }
  n.textContent = message;
  n.dataset.kind = kind;
  n.hidden = false;
}

// ---------- Views ----------

function show(view) {
  for (const v of ['search', 'book', 'done', 'manage']) $(`view-${v}`).hidden = v !== view;
  $('search-stage').hidden = view !== 'search';
  for (const a of document.querySelectorAll('[data-nav]')) {
    if ((a.dataset.nav === 'search' && view !== 'manage') || a.dataset.nav === view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

async function route() {
  notify('');
  const hash = location.hash || '#search';
  const bookMatch = hash.match(/^#book\/(\d{1,10})$/);
  if (bookMatch) {
    show('book');
    await openTrip(Number(bookMatch[1]));
  } else if (hash === '#done' && state.lastBooking) {
    show('done');
  } else if (hash === '#manage') {
    show('manage');
    $('m-pnr').focus();
  } else {
    show('search');
  }
  window.scrollTo({ top: 0 });
}

// ---------- Search ----------

async function loadStations() {
  const { stations } = await api('/api/stations');
  state.stations = stations;
  for (const id of ['from', 'to']) {
    const select = $(id);
    select.replaceChildren(...stations.map((s) => el('option', { value: s.code, text: `${s.name} (${s.code})` })));
  }
  const saved = JSON.parse(sessionStorage.getItem('railbook.search') || 'null');
  $('from').value = saved?.from || 'NDLS';
  $('to').value = saved?.to || 'BCT';
  if ($('from').value === $('to').value && stations[1]) $('to').value = stations.find((s) => s.code !== $('from').value).code;
}

async function search(event) {
  event?.preventDefault();
  const from = $('from').value;
  const to = $('to').value;
  const date = $('date').value;
  if (from === to) return notify('Pick two different stations.', 'error');
  if (!date) return notify('Pick a travel date.', 'error');
  sessionStorage.setItem('railbook.search', JSON.stringify({ from, to, date }));
  notify('');
  $('results-summary').textContent = 'Looking for trains…';
  $('results').replaceChildren();
  try {
    const { trips } = await api(`/api/trips?${new URLSearchParams({ from, to, date })}`);
    state.trips = trips;
    renderResults(trips, from, to, date);
  } catch (err) {
    $('results-summary').textContent = '';
    notify(err.message, 'error');
  }
}

function renderResults(trips, from, to, date) {
  const name = (code) => state.stations.find((s) => s.code === code)?.name || code;
  const when = fmtDay(`${date}T12:00:00+05:30`);
  if (trips.length === 0) {
    $('results-summary').textContent = `No trains from ${name(from)} to ${name(to)} on ${when}. Try another date.`;
    return;
  }
  const groups = new Map();
  for (const t of trips) {
    const key = `${t.trainNumber}|${t.departsAt}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  $('results-summary').textContent = `${groups.size} ${groups.size === 1 ? 'train' : 'trains'} from ${name(from)} to ${name(to)} on ${when}`;
  $('results').replaceChildren(...[...groups.values()].map(renderTrain));
}

function renderTrain(classes) {
  const t = classes[0];
  const group = `class-${t.trainNumber}-${t.departsAt}`;
  const firstOpen = classes.find((c) => c.seatsLeft > 0);
  const button = el('button', { type: 'button', class: 'btn-primary', disabled: !firstOpen, text: firstOpen ? 'Choose seats' : 'Sold out' });
  const options = classes.map((c) => el('label', { class: `class-option${c.seatsLeft === 0 ? ' is-full' : ''}` },
    el('input', { type: 'radio', name: group, value: String(c.id), checked: c === firstOpen, disabled: c.seatsLeft === 0 }),
    el('span', { class: 'class-code', text: c.class }),
    el('span', { class: 'class-fare', text: fmtMoney(c.fareCents) }),
    el('span', { class: 'class-left', text: c.seatsLeft === 0 ? 'Full' : `${c.seatsLeft} left` })));
  const fieldset = el('fieldset', { class: 'class-picker' }, el('legend', { class: 'sr-only', text: `Class for train ${t.trainNumber}` }), options);
  button.addEventListener('click', () => {
    const picked = fieldset.querySelector('input:checked');
    if (picked) location.hash = `#book/${picked.value}`;
  });
  return el('li', { class: 'train-row' },
    el('div', { class: 'train-times' },
      el('div', {}, el('strong', { class: 'clock', text: fmtTime(t.departsAt) }), el('span', { class: 'muted', text: t.from.code })),
      el('div', { class: 'run' }, el('span', { class: 'run-line', 'aria-hidden': 'true' }), el('span', { class: 'muted', text: duration(t.departsAt, t.arrivesAt) })),
      el('div', {}, el('strong', { class: 'clock', text: fmtTime(t.arrivesAt) }), el('span', { class: 'muted', text: t.to.code }))),
    el('div', { class: 'train-name' }, el('strong', { text: t.trainName }), el('span', { class: 'muted', text: `Train ${t.trainNumber}` })),
    fieldset,
    button);
}

// ---------- Booking ----------

async function openTrip(id) {
  $('trip-card').replaceChildren(el('p', { class: 'muted', text: 'Loading seats…' }));
  $('seat-map').replaceChildren();
  try {
    const data = await api(`/api/trips/${id}/seats`);
    const sameTrip = state.trip?.id === id;
    state.trip = data.trip;
    state.totalSeats = data.totalSeats;
    state.taken = new Set(data.taken);
    state.chosen = sameTrip ? state.chosen.filter((s) => !state.taken.has(s) && s <= data.totalSeats) : [];
    renderTripCard();
    renderSeats();
    renderPassengers();
    $('confirm').disabled = !data.trip.bookable;
    if (!data.trip.bookable) notify('This train has already departed. Pick another one.', 'error');
  } catch (err) {
    $('trip-card').replaceChildren();
    notify(err.message, 'error');
  }
}

function renderTripCard() {
  const t = state.trip;
  $('trip-card').replaceChildren(
    el('div', {}, el('strong', { text: `${t.trainName} (${t.trainNumber})` }), el('span', { class: 'muted', text: `${CLASS_NAMES[t.class] || t.class}, ${fmtMoney(t.fareCents)} per seat` })),
    el('div', {}, el('strong', { class: 'clock', text: `${fmtTime(t.departsAt)} ${t.from.code}` }), el('span', { class: 'muted', text: `${fmtDay(t.departsAt)}, ${t.from.name}` })),
    el('div', {}, el('strong', { class: 'clock', text: `${fmtTime(t.arrivesAt)} ${t.to.code}` }), el('span', { class: 'muted', text: `${fmtDay(t.arrivesAt)}, ${t.to.name}` })));
}

function renderSeats() {
  const rows = [];
  for (let start = 1; start <= state.totalSeats; start += 8) {
    const seats = [];
    for (let n = start; n < start + 8 && n <= state.totalSeats; n += 1) {
      const taken = state.taken.has(n);
      const mine = state.chosen.includes(n);
      seats.push(el('button', {
        type: 'button',
        class: `seat${taken ? ' is-taken' : ''}${mine ? ' is-mine' : ''}`,
        disabled: taken,
        'aria-pressed': mine ? 'true' : 'false',
        'aria-label': `Seat ${n}${taken ? ', taken' : ''}`,
        'data-seat': String(n),
        text: String(n),
      }));
    }
    rows.push(el('div', { class: 'seat-row' }, seats));
  }
  $('seat-map').replaceChildren(...rows);
  updateSeatHelp();
}

function toggleSeat(n) {
  if (state.taken.has(n)) return;
  if (state.chosen.includes(n)) state.chosen = state.chosen.filter((s) => s !== n);
  else if (state.chosen.length < state.passengers) state.chosen = [...state.chosen, n];
  else if (state.passengers === 1) state.chosen = [n];
  else return notify(`You have ${state.passengers} passengers. Clear a seat before picking another, or add a passenger.`, 'info');
  notify('');
  for (const b of $('seat-map').querySelectorAll('.seat')) {
    const mine = state.chosen.includes(Number(b.dataset.seat));
    b.classList.toggle('is-mine', mine);
    b.setAttribute('aria-pressed', mine ? 'true' : 'false');
  }
  updateSeatHelp();
}

function updateSeatHelp() {
  const free = state.totalSeats - state.taken.size;
  const picked = state.chosen.length;
  $('seat-help').textContent = picked === 0
    ? `${free} seats free. Tap one seat per passenger, or leave them clear and we will pick the lowest free seats for you.`
    : `Seats ${[...state.chosen].sort((a, b) => a - b).join(', ')} picked for ${state.passengers} ${state.passengers === 1 ? 'passenger' : 'passengers'}.`;
}

function passengerRow(i, values = {}) {
  const row = el('fieldset', { class: 'passenger' },
    el('legend', { text: `Passenger ${i + 1}` }),
    el('label', { class: 'field grow' }, el('span', { text: 'Full name' }),
      el('input', { name: 'fullName', maxlength: '80', autocomplete: i === 0 ? 'name' : 'off', required: true, value: values.fullName || '' })),
    el('label', { class: 'field small' }, el('span', { text: 'Age' }),
      el('input', { name: 'age', type: 'number', min: '0', max: '120', inputmode: 'numeric', required: true, value: values.age ?? '' })),
    el('label', { class: 'field small' }, el('span', { text: 'Gender' }),
      el('select', { name: 'gender' },
        el('option', { value: '', text: 'Prefer not to say' }),
        el('option', { value: 'F', text: 'Female' }),
        el('option', { value: 'M', text: 'Male' }),
        el('option', { value: 'X', text: 'Other' }))));
  row.querySelector('select').value = values.gender || '';
  if (i > 0) {
    row.append(el('button', { type: 'button', class: 'link-action remove', text: 'Remove', onclick: () => removePassenger(i) }));
  }
  return row;
}

function readPassengers() {
  return [...$('passengers').querySelectorAll('.passenger')].map((f) => ({
    fullName: f.querySelector('[name=fullName]').value,
    age: f.querySelector('[name=age]').value,
    gender: f.querySelector('[name=gender]').value,
  }));
}

function renderPassengers(values = readPassengers()) {
  const rows = [];
  for (let i = 0; i < state.passengers; i += 1) rows.push(passengerRow(i, values[i]));
  $('passengers').replaceChildren(...rows);
  $('add-passenger').hidden = state.passengers >= MAX_PASSENGERS;
  if (state.chosen.length > state.passengers) state.chosen = state.chosen.slice(0, state.passengers);
  $('total').textContent = state.trip ? fmtMoney(state.trip.fareCents * state.passengers) : fmtMoney(0);
  for (const b of $('seat-map').querySelectorAll('.seat')) {
    const mine = state.chosen.includes(Number(b.dataset.seat));
    b.classList.toggle('is-mine', mine);
    b.setAttribute('aria-pressed', mine ? 'true' : 'false');
  }
  if (state.totalSeats) updateSeatHelp();
}

function removePassenger(i) {
  const values = readPassengers();
  values.splice(i, 1);
  state.passengers -= 1;
  renderPassengers(values);
}

async function confirmBooking(event) {
  event.preventDefault();
  const passengers = readPassengers().map((p) => ({
    fullName: p.fullName.trim(),
    age: p.age === '' ? NaN : Number(p.age),
    gender: p.gender || undefined,
  }));
  const missing = passengers.findIndex((p) => !p.fullName || !Number.isInteger(p.age) || p.age < 0 || p.age > 120);
  if (missing !== -1) return notify(`Add a name and an age from 0 to 120 for passenger ${missing + 1}.`, 'error');
  const contactEmail = $('contact-email').value.trim();
  if (!$('contact-email').checkValidity() || !contactEmail) return notify('Enter a valid email address.', 'error');
  if (state.chosen.length !== 0 && state.chosen.length !== passengers.length) {
    return notify(`Pick ${passengers.length} seats, one per passenger, or clear your seats to have them picked for you.`, 'error');
  }
  const body = {
    tripId: state.trip.id,
    contactEmail,
    contactPhone: $('contact-phone').value.trim() || undefined,
    passengers,
    seatNumbers: state.chosen.length ? state.chosen : undefined,
  };
  $('confirm').disabled = true;
  $('confirm').textContent = 'Booking…';
  try {
    const result = await api('/api/bookings', { method: 'POST', body: JSON.stringify(body) });
    state.lastBooking = { ...result, trip: state.trip };
    state.chosen = [];
    state.passengers = 1;
    $('book-form').reset();
    renderDone();
    location.hash = '#done';
  } catch (err) {
    notify(err.message, 'error');
    if (err.status === 409) await openTrip(state.trip.id);
  } finally {
    $('confirm').disabled = false;
    $('confirm').textContent = 'Confirm booking';
  }
}

function renderDone() {
  const b = state.lastBooking;
  $('done-pnr').textContent = b.pnr;
  $('done-token').textContent = b.manageToken;
  $('done-trip').textContent = `${b.trip.trainName} (${b.trip.trainNumber}), ${fmtDay(b.trip.departsAt)} ${fmtTime(b.trip.departsAt)}, ${b.trip.from.code} to ${b.trip.to.code}`;
  $('done-seats').textContent = `${CLASS_NAMES[b.trip.class] || b.trip.class}, ${b.seats.length === 1 ? 'seat' : 'seats'} ${b.seats.join(', ')}. Total ${fmtMoney(b.totalCents)}.`;
}

// ---------- Manage ----------

async function lookup(event, action = 'lookup') {
  event?.preventDefault();
  const pnr = $('m-pnr').value.trim().toUpperCase();
  const manageToken = $('m-token').value.trim();
  if (!/^[A-Z0-9]{10}$/.test(pnr)) return notify('A PNR is 10 letters or digits.', 'error');
  if (!/^[A-Za-z0-9_-]{43}$/.test(manageToken)) return notify('The manage code is the 43-character code shown when you booked.', 'error');
  notify('');
  try {
    const { booking } = await api(`/api/bookings/${action}`, { method: 'POST', body: JSON.stringify({ pnr, manageToken }) });
    renderBooking(booking);
    if (action === 'cancel') notify('Your booking is cancelled and the seats are released.', 'success');
  } catch (err) {
    if (err.data?.booking) renderBooking(err.data.booking);
    else $('manage-result').replaceChildren();
    notify(err.message, 'error');
  }
}

function renderBooking(b) {
  const t = b.trip;
  const cancel = b.cancellable
    ? el('button', {
      type: 'button',
      class: 'btn-danger',
      text: 'Cancel this booking',
      onclick: (e) => {
        if (window.confirm('Cancel this booking and release all its seats? This cannot be undone.')) lookup(e, 'cancel');
      },
    })
    : null;
  $('manage-result').replaceChildren(el('article', { class: 'booking' },
    el('header', { class: 'booking-head' },
      el('div', {}, el('span', { class: 'muted', text: 'PNR' }), el('strong', { class: 'pnr', text: b.pnr })),
      el('p', { class: `status status-${b.status}`, text: b.status === 'confirmed' ? 'Confirmed' : 'Cancelled' })),
    el('p', {}, el('strong', { text: `${t.trainName} (${t.trainNumber})` })),
    el('p', { text: `${fmtDay(t.departsAt)}, ${fmtTime(t.departsAt)} ${t.from.name} to ${fmtTime(t.arrivesAt)} ${t.to.name}` }),
    el('p', { class: 'muted', text: `${CLASS_NAMES[t.class] || t.class}. Total ${fmtMoney(b.totalCents)}.` }),
    el('table', { class: 'passenger-table' },
      el('thead', {}, el('tr', {}, el('th', { scope: 'col', text: 'Seat' }), el('th', { scope: 'col', text: 'Passenger' }), el('th', { scope: 'col', text: 'Age' }))),
      el('tbody', {}, b.passengers.map((p) => el('tr', {},
        el('td', { class: 'num', text: String(p.seatNumber) }), el('td', { text: p.fullName }), el('td', { class: 'num', text: String(p.age) }))))),
    el('p', { class: 'muted', text: `Contact: ${b.contactEmail}${b.contactPhone ? `, ${b.contactPhone}` : ''}` }),
    cancel));
}

// ---------- Start ----------

function init() {
  const today = todayIst();
  const saved = JSON.parse(sessionStorage.getItem('railbook.search') || 'null');
  $('date').min = today;
  $('date').value = saved?.date && saved.date >= today ? saved.date : today;
  $('search-form').addEventListener('submit', search);
  $('swap').addEventListener('click', () => {
    const f = $('from').value;
    $('from').value = $('to').value;
    $('to').value = f;
  });
  $('seat-map').addEventListener('click', (e) => {
    const b = e.target.closest('.seat');
    if (b) toggleSeat(Number(b.dataset.seat));
  });
  $('add-passenger').addEventListener('click', () => {
    if (state.passengers >= MAX_PASSENGERS) return;
    const values = readPassengers();
    state.passengers += 1;
    renderPassengers(values);
    $('passengers').lastElementChild.querySelector('input').focus();
  });
  $('book-form').addEventListener('submit', confirmBooking);
  $('manage-form').addEventListener('submit', lookup);
  $('copy-token').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(state.lastBooking.manageToken);
      notify('Manage code copied.', 'success');
    } catch {
      notify('Copy did not work. Select the code and copy it yourself.', 'error');
    }
  });
  $('done-manage').addEventListener('click', () => {
    $('m-pnr').value = state.lastBooking?.pnr || '';
    $('m-token').value = state.lastBooking?.manageToken || '';
  });
  window.addEventListener('hashchange', route);
  renderPassengers([]);
  route();
  loadStations()
    .then(() => { if (!location.hash || location.hash === '#search') search(); })
    .catch((err) => notify(err.message, 'error'));
}

init();
