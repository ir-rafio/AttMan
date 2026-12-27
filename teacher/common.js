const TOKEN_LENGTH = 16;
const ID_LENGTH = 8;
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const VIEWS = ['login', 'failed', 'home', 'record', 'slips'];
let toastTimer = 0;

function show(view) {
  for (const id of VIEWS) byId(id).hidden = id !== view;
  setLoading(view, false);
}

function setLoading(view, isLoading) {
  byId(view).setAttribute('aria-busy', String(isLoading));
  byId('loading-note').textContent = isLoading ? 'Loading…' : '';
  showLoading('');
  for (const element of byId(view).querySelectorAll('.tools button:not(#log-out, #print), #student-search')) {
    element.disabled = isLoading;
  }
}

function ghost(width, height = '') {
  const bar = make('i', height ? 'ghost block' : 'ghost');
  bar.style.setProperty('--w', width);
  if (height) bar.style.setProperty('--h', height);
  return bar;
}

function filled(tag, className, ...children) {
  const element = make(tag, className);
  element.append(...children);
  return element;
}

function make(tag, className = '', text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function svg(tag, attributes) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

function icon(name) {
  const element = svg('svg', { 'aria-hidden': 'true' });
  element.append(svg('use', { href: `#icon-${name}` }));
  return element;
}

function iconButton(className, name, label, onClick) {
  const button = make('button', className);
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.dataset.tip = label;
  button.append(icon(name));
  button.addEventListener('click', onClick);
  return button;
}

function count(number, one, many = `${one}s`) {
  return `${number} ${number === 1 ? one : many}`;
}

function randomString(length) {
  let text = '';
  while (text.length < length) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    if (byte < 256 - (256 % ALPHABET.length)) text += ALPHABET[byte % ALPHABET.length];
  }
  return text;
}

function addDays(date, days) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

function fillTable(table, rows) {
  table.replaceChildren(...rows.map((cells) => {
    const row = make('tr');
    row.append(...cells.map((content) => filled('td', '', content)));
    return row;
  }));
}

function toast(text) {
  byId('toast').textContent = text;
  byId('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { byId('toast').hidden = true; }, 4500);
}

function showLoading(text) {
  const box = byId('loading-toast');
  const parent = (text && [...document.querySelectorAll('dialog[open]')].at(-1)) || document.body;
  if (box.parentNode !== parent) parent.append(box);
  box.textContent = text;
  if (text) byId('toast').hidden = true;
}

async function withLoading(text, call) {
  const current = visit;
  showLoading(text);
  try {
    return await call(() => { if (current === visit) showLoading('Still trying…'); });
  } finally {
    if (current === visit) showLoading('');
  }
}

function hideTip() {
  byId('tip').hidden = true;
}

function showTip(event) {
  const target = event.target.closest?.('[data-tip]');
  const tip = byId('tip');
  if (!target) {
    hideTip();
    return;
  }
  const parent = target.closest('dialog') ?? document.body;
  if (tip.parentNode !== parent) parent.append(tip);
  tip.textContent = target.dataset.tip;
  tip.hidden = false;
  const box = target.getBoundingClientRect();
  const left = box.left + box.width / 2 - tip.offsetWidth / 2;
  const fitsBelow = box.bottom + tip.offsetHeight + 8 < innerHeight;
  tip.style.left = `${Math.max(8, Math.min(left, innerWidth - tip.offsetWidth - 8))}px`;
  tip.style.top = `${fitsBelow ? box.bottom + 8 : box.top - tip.offsetHeight - 8}px`;
}

function explain(error) {
  if (error.code === 'NETWORK_ERROR' || error.code === 'BUSY') return ['No reply', 'The server could not be reached.'];
  if (error.message === 'Unknown action.') return ['Outdated', 'Deploy the latest Code.gs, then try again.'];
  if (error.code === 'NOT_FOUND') return ['Not found', error.message];
  return ['Error', error.message];
}

function callAdmin(action, params, onRetry) {
  return callApi(action, { ...params, adminKey: sessionStorage.getItem(KEY_NAME) }, onRetry);
}

function setBusy(box, busy) {
  for (const element of box.querySelectorAll('button, input, textarea')) element.disabled = busy;
  box.toggleAttribute('data-busy', busy);
  if (busy) for (const warning of box.querySelectorAll('p.warn[role=status]')) warning.textContent = '';
}

document.addEventListener('mouseover', showTip);
document.addEventListener('focusin', (event) => {
  if (event.target.matches(':focus-visible')) showTip(event);
});
for (const type of ['focusout', 'scroll', 'click']) document.addEventListener(type, hideTip, true);
for (const box of document.querySelectorAll('dialog')) {
  box.addEventListener('cancel', (event) => {
    if (box.hasAttribute('data-busy')) event.preventDefault();
  });
  for (const button of box.querySelectorAll('[data-close]')) {
    button.addEventListener('click', () => box.close());
  }
}
