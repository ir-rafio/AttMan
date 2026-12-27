const TYPE_KEYS = { o: 'OK', l: 'LATE', e: 'EXCUSED', a: '' };
const ARROWS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
const SCROLL_EDGE = 24;
const SCROLL_STEP = { across: 24, down: 20 };
const SCROLL_INTERVAL_MS = 40;

let selected = new Set();
let cursor = { row: 0, column: 0 };
let anchor = cursor;
let drag = null;
let isSelecting = false;

function keyAt(row, column) {
  return students[row] && classes[column] ? cellKey(students[row].id, classes[column].id) : null;
}

function paintSelection() {
  const has = (row, column) => selected.has(keyAt(row, column));
  rowViews.forEach((view, row) => view.cells.forEach(({ cell }, column) => {
    const isOn = has(row, column);
    const edges = !isOn ? [] : [
      !has(row - 1, column) && 'inset 0 2px 0 var(--ink)',
      !has(row + 1, column) && 'inset 0 -2px 0 var(--ink)',
      !has(row, column - 1) && 'inset 2px 0 0 var(--ink)',
      !has(row, column + 1) && 'inset -2px 0 0 var(--ink)',
    ].filter(Boolean);
    if (edges.length > 0) cell.style.setProperty('--edges', edges.join());
    else cell.style.removeProperty('--edges');
    cell.setAttribute('aria-selected', String(isOn));
    cell.tabIndex = row === cursor.row && column === cursor.column ? 0 : -1;
  }));
  byId('selection').hidden = selected.size === 0;
  byId('picked').textContent = `${count(selected.size, 'cell')} selected`;
  byId('selection').querySelector('[data-set=reset]').disabled = ![...selected].some(isCellEdited);
}

function selectBlock(from, to, start = [], isAdding = true) {
  selected = new Set(start);
  for (let row = Math.min(from.row, to.row); row <= Math.max(from.row, to.row); row += 1) {
    for (let column = Math.min(from.column, to.column); column <= Math.max(from.column, to.column); column += 1) {
      if (classes[column].gone || students[row].gone) continue;
      if (isAdding) selected.add(keyAt(row, column));
      else selected.delete(keyAt(row, column));
    }
  }
}

function selectButton() {
  const button = make('button', 'btn', 'Select');
  button.id = 'select-cells';
  button.type = 'button';
  button.setAttribute('aria-pressed', 'false');
  button.addEventListener('click', () => {
    setSelecting(!isSelecting);
    deselect();
  });
  return button;
}

function setSelecting(isOn) {
  isSelecting = isOn;
  byId('sheet').classList.toggle('selecting', isOn);
  byId('select-cells')?.setAttribute('aria-pressed', String(isOn));
}

function deselect() {
  selected.clear();
  anchor = cursor;
  paintSelection();
}

function cellAt({ row, column }) {
  return rowViews[row]?.cells[column];
}

function focusCell(isScrolling = false) {
  const cell = cellAt(cursor)?.cell;
  cell?.focus({ preventScroll: true });
  if (isScrolling) cell?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function placeOf(cell) {
  return { row: cell.parentNode.sectionRowIndex, column: cell.cellIndex - 1 };
}

function setSelected(type) {
  for (const key of selected) {
    if (type === 'reset') resetCell(key);
    else cells.set(key, type);
  }
  paint();
  focusCell();
}

function openMenu() {
  if (!selected.has(keyAt(cursor.row, cursor.column))) {
    anchor = cursor;
    selectBlock(cursor, cursor);
    paintSelection();
  }
  const { select } = cellAt(cursor);
  try {
    select.showPicker();
  } catch {
    select.focus();
  }
}

function openMenuAt(cell) {
  cursor = placeOf(cell);
  openMenu();
}

function startDrag(event) {
  const cell = event.target.closest('td');
  if (!cell || event.button !== 0 || event.target.closest('button')) return;
  event.preventDefault();
  const place = placeOf(cell);
  const isExtra = event.ctrlKey || event.metaKey || isSelecting;
  const start = isExtra ? new Set(selected) : new Set();
  const isAdding = event.shiftKey || !isExtra || !selected.has(keyAt(place.row, place.column));
  if (!event.shiftKey) anchor = place;
  drag = { start, isAdding, x: event.clientX, y: event.clientY, timer: 0 };
  cursor = place;
  selectBlock(anchor, place, start, isAdding);
  paintSelection();
  focusCell();
}

function dragTo(x, y) {
  const cell = document.elementFromPoint(x, y)?.closest('#body td');
  if (!cell) return;
  const place = placeOf(cell);
  if (place.row === cursor.row && place.column === cursor.column) return;
  cursor = place;
  selectBlock(anchor, place, drag.start, drag.isAdding);
  paintSelection();
}

function scrollWhileDragging() {
  const sheet = byId('sheet').getBoundingClientRect();
  const heading = byId('head').rows[0];
  const left = sheet.left + heading.cells[0].offsetWidth;
  const top = sheet.top + heading.offsetHeight;
  const direction = (at, start, end) => Number(at > end - SCROLL_EDGE) || -Number(at < start);
  const across = SCROLL_STEP.across * direction(drag.x, left, sheet.right);
  const down = SCROLL_STEP.down * direction(drag.y, top, sheet.bottom);
  if (!across && !down) return;
  byId('sheet').scrollBy(across, down);
  dragTo(
    Math.max(left + 8, Math.min(drag.x, sheet.right - 30)),
    Math.max(top + 8, Math.min(drag.y, sheet.bottom - 30)),
  );
}

function stopDrag() {
  if (!drag) return;
  clearInterval(drag.timer);
  drag = null;
  focusCell();
}

function moveCursor([down, across], isExtending) {
  let { row, column } = cursor;
  do {
    row += down;
    column += across;
  } while (classes[column]?.gone || students[row]?.gone);
  if (!students[row] || !classes[column]) return;
  cursor = { row, column };
  if (!isExtending) anchor = cursor;
  selectBlock(anchor, cursor);
  paintSelection();
  focusCell(true);
}

function isKeyForSheet({ key, target }) {
  if (byId('record').hidden || saving || document.querySelector('dialog[open]')) return false;
  if (students.length === 0 || classes.length === 0) return false;
  if (target.matches('#body td')) return true;
  if (selected.size === 0 || target.matches('select')) return false;
  if (target.matches('input') && key !== 'Escape') return false;
  return !(target.matches('button, a') && (key === 'Enter' || key === ' '));
}

function selectAll() {
  selectBlock({ row: 0, column: 0 }, { row: students.length - 1, column: classes.length - 1 });
  paintSelection();
}

function onKey(event) {
  if (!isKeyForSheet(event)) return;
  const { key } = event;
  const isCommand = event.ctrlKey || event.metaKey;
  if (ARROWS[key] && !event.altKey) {
    moveCursor(ARROWS[key], event.shiftKey);
  } else if (isCommand && key.toLowerCase() === 'a') {
    selectAll();
  } else if (isCommand || event.altKey) {
    return;
  } else if (key === 'Escape') {
    setSelecting(false);
    deselect();
  } else if (key === 'Enter' || key === ' ') {
    if (classes[cursor.column].gone || students[cursor.row].gone) return;
    openMenu();
  } else if (selected.size === 0) {
    return;
  } else if (key === 'Delete' || key === 'Backspace') {
    setSelected('reset');
  } else if (key.toLowerCase() in TYPE_KEYS) {
    setSelected(TYPE_KEYS[key.toLowerCase()]);
  } else {
    return;
  }
  event.preventDefault();
}

byId('body').addEventListener('mousedown', startDrag);
byId('body').addEventListener('dblclick', (event) => {
  const cell = event.target.closest('td');
  const isModified = event.ctrlKey || event.metaKey || event.shiftKey || isSelecting;
  if (cell && !event.target.closest('button') && !isModified) openMenuAt(cell);
});
document.addEventListener('mousemove', (event) => {
  if (!drag) return;
  if (event.buttons === 0) {
    stopDrag();
    return;
  }
  drag.x = event.clientX;
  drag.y = event.clientY;
  dragTo(drag.x, drag.y);
  drag.timer ||= setInterval(scrollWhileDragging, SCROLL_INTERVAL_MS);
});
document.addEventListener('mouseup', stopDrag);
document.addEventListener('mousedown', (event) => {
  const isScrollbar = event.target === byId('sheet');
  const isInUse = event.target.closest('#body td, #selection, button, a, input, dialog');
  if (selected.size > 0 && event.button === 0 && !isScrollbar && !isInUse) deselect();
});
document.addEventListener('keydown', onKey);
byId('selection').addEventListener('click', (event) => {
  const type = event.target.closest('[data-set]')?.dataset.set;
  if (type === undefined) return;
  if (type === 'none') {
    setSelecting(false);
    deselect();
    focusCell();
  } else {
    setSelected(type);
  }
});
