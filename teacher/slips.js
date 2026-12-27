const SLIPS_PER_PAGE = 20;
const MAX_SLIPS = 500;
const DEFAULT_LATE_SLIPS = 5;
let slipClass = null;
let pendingSlips = null;

function slipCounts() {
  return TYPES.map((type) => [type, byId(`slips-${type.toLowerCase()}`).valueAsNumber || 0]);
}

function summariseSlips() {
  const counts = slipCounts();
  const total = counts.reduce((sum, [, number]) => sum + number, 0);
  const pages = counts.reduce((sum, [, number]) => sum + Math.ceil(number / SLIPS_PER_PAGE), 0);
  const expiry = byId('slips-expiry').value;
  let problem = '';
  if (total < 1) problem = 'Choose at least one slip.';
  else if (total > MAX_SLIPS) problem = `You can create up to ${MAX_SLIPS} slips at a time.`;
  else if (!expiry) problem = 'Choose when the slips expire.';
  else if (expiry.slice(0, 10) < saved.today) problem = 'The expiry time has already passed.';
  byId('slips-summary').textContent = problem ? '' : `${count(total, 'slip')} on ${count(pages, 'A4 page')}`;
  byId('slips-warning').textContent = problem
    || (expiry.slice(0, 10) < slipClass.date ? 'These slips expire before the class day.' : '');
  byId('slips-create').disabled = Boolean(problem);
}

async function openSlips(classId) {
  const current = visit;
  const cls = savedClass(classId);
  const edited = classes.find((entry) => entry.id === classId);
  slipClass = cls;
  pendingSlips = null;
  byId('slips-class').textContent = `${cls.name}, ${formatDate(cls.date)}`;
  byId('slips-ok').value = saved.students.length;
  byId('slips-late').value = DEFAULT_LATE_SLIPS;
  byId('slips-excused').value = 0;
  byId('slips-expiry').value = `${addDays(cls.date < saved.today ? saved.today : cls.date, 2)}T23:59`;
  byId('slips-note').hidden = edited.name === cls.name && edited.date === cls.date;
  byId('again').hidden = true;
  summariseSlips();
  byId('slips-box').showModal();
  try {
    const { slips } = await callAdmin('getSlips', { classId }, () => {});
    if (current !== visit || slipClass !== cls || slips.length === 0) return;
    byId('again-text').textContent = `${count(slips.length, 'slip')} created, none claimed`;
    byId('again').hidden = false;
  } catch {}
}

function qrImage(text) {
  const grid = qrCode(text);
  let path = '';
  grid.forEach((row, y) => row.forEach((dark, x) => { if (dark) path += `M${x} ${y}h1v1h-1z`; }));
  const image = svg('svg', {
    viewBox: `0 0 ${grid.length} ${grid.length}`, 'shape-rendering': 'crispEdges', 'aria-hidden': 'true',
  });
  image.append(svg('path', { d: path }));
  return image;
}

function slipView({ token: slipToken, type }) {
  const prefix = `${SITE_URL}/claim/?t=`;
  const day = make('div', 'slip-day');
  const [, ...date] = formatDate(slipClass.date).split(', ');
  day.append(make('span', '', date.join(', ')), make('i', type === 'OK' ? '' : 'filled', type));
  const text = make('div', 'slip-text');
  text.append(
    make('b', '', saved.course.name),
    make('span', 'class-name', slipClass.name),
    day,
    make('code', '', prefix),
    make('code', '', slipToken),
  );
  const slip = make('div', 'slip');
  slip.append(text, qrImage(prefix + slipToken));
  return slip;
}

async function showSlips(slips, info) {
  const pages = [];
  for (const type of TYPES) {
    const list = slips.filter((slip) => slip.type === type);
    for (let i = 0; i < list.length; i += SLIPS_PER_PAGE) {
      const page = make('div', 'page');
      page.append(...list.slice(i, i + SLIPS_PER_PAGE).map(slipView));
      pages.push(page);
    }
  }
  byId('pages').replaceChildren(...pages);
  byId('slips-title').textContent = `Slips for ${slipClass.name}`;
  byId('slips-info').textContent = `${info} Print at 100% scale.`;
  byId('slips-box').close();
  show('slips');
  byId('pages').scrollTop = 0;
  byId('print').disabled = true;
  await Promise.allSettled(['8px Slip', '700 8px Slip', '8px SlipMono'].map((font) => document.fonts.load(font)));
  byId('print').disabled = false;
}

async function createSlips(event) {
  event.preventDefault();
  const current = visit;
  const counts = slipCounts();
  const expiresAt = byId('slips-expiry').value;
  const request = JSON.stringify([counts, expiresAt]);
  if (pendingSlips?.request !== request) {
    pendingSlips = {
      request,
      slips: counts.flatMap(([type, number]) =>
        Array.from({ length: number }, () => ({ token: randomString(TOKEN_LENGTH), type }))),
    };
  }
  const { slips } = pendingSlips;
  const box = byId('slips-box');
  setBusy(box, true);
  try {
    const reply = await withLoading('Creating…', (onRetry) =>
      callAdmin('addSlips', { classId: slipClass.id, expiresAt, slips }, onRetry));
    setBusy(box, false);
    if (current !== visit) return;
    pendingSlips = null;
    const [date, time] = reply.expiresAt.split(' ');
    const made = counts.filter(([, number]) => number > 0).map(([type, number]) => `${number} ${capitalise(type)}`);
    showSlips(slips, `${made.join(', ')}. They expire on ${formatDate(date)} at ${time.slice(0, 5)}.`);
    toast(`${count(slips.length, 'slip')} created. They can be claimed now.`);
  } catch (error) {
    setBusy(box, false);
    byId('slips-warning').textContent = explain(error)[1];
  }
}

async function printAgain() {
  const current = visit;
  const box = byId('slips-box');
  setBusy(box, true);
  try {
    const { claimed, slips } = await withLoading('Checking…', (onRetry) =>
      callAdmin('getSlips', { classId: slipClass.id }, onRetry));
    setBusy(box, false);
    if (current !== visit) return;
    if (slips.length === 0) {
      byId('again').hidden = true;
      summariseSlips();
      byId('slips-warning').textContent = claimed
        ? 'A slip was just claimed, so they cannot be printed again.' : 'Those slips have expired.';
    } else {
      showSlips(slips, `${count(slips.length, 'unclaimed slip')}.`);
    }
  } catch (error) {
    setBusy(box, false);
    byId('slips-warning').textContent = explain(error)[1];
  }
}

byId('slips-form').addEventListener('input', summariseSlips);
byId('slips-form').addEventListener('submit', createSlips);
byId('again-print').addEventListener('click', printAgain);
byId('print').addEventListener('click', () => window.print());
byId('slips-back').addEventListener('click', () => {
  byId('pages').replaceChildren();
  show('record');
});
