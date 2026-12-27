let classViews = [];
let rowViews = [];
let editsBeforeReset = null;

function showRecord(record) {
  startFrom(readRecord(record));
  byId('title').textContent = saved.course.name;
  document.title = saved.course.name;
  show('record');
  buildSheet();
  byId('sheet').scrollTo(byId('sheet').scrollWidth, 0);
}

function closeSheet() {
  saved = null;
  classes = [];
  students = [];
  cells = new Map();
  selected.clear();
  unsaved = 0;
  saving = false;
  classViews = [];
  rowViews = [];
  forgetReset();
  setSelecting(false);
  byId('head').replaceChildren();
  byId('body').replaceChildren();
}

function fieldView(cls, type, label) {
  const input = make('input');
  input.type = type;
  input.setAttribute('aria-label', `Class ${label}`);
  const undo = iconButton('undo', 'reset', `Undo ${label} change`, () => undoField(cls, label));
  const box = make('div', 'field');
  box.append(input, undo);
  input.addEventListener('change', () => changeField(cls, label, input.value));
  input.addEventListener('blur', () => { input.value = cls[label]; });
  return { box, input, undo };
}

function classView(cls) {
  const cell = make('th');
  cell.scope = 'col';
  const name = fieldView(cls, 'text', 'name');
  const date = fieldView(cls, 'date', 'date');
  const remove = iconButton('mini remove', 'cross', 'Remove', () => removeClass(cls));
  const allOk = iconButton('mini', 'all', 'All OK', () => {
    for (const student of openStudents()) markOk(cellKey(student.id, cls.id));
    paint();
  });
  const reset = iconButton('mini', 'reset', 'Reset', () => {
    delete cls.gone;
    Object.assign(cls, savedClass(cls.id));
    for (const student of students) resetCell(cellKey(student.id, cls.id));
    paint();
  });
  const print = iconButton('mini', 'print', 'Print slips', () => openSlips(cls.id));
  delete print.dataset.tip;
  const slot = make('span', 'print-slot');
  slot.append(print);
  const icons = make('div', 'icons');
  icons.append(allOk, reset, slot);
  cell.append(name.box, date.box, remove, icons);
  return { cell, name, date, remove, allOk, reset, print, slot };
}

function cellView(student, cls) {
  const cell = make('td');
  const select = make('select');
  select.tabIndex = -1;
  select.setAttribute('aria-label', `${student.name}, ${cls.name}`);
  for (const type of [...TYPES, '']) {
    const option = make('option', '', type && capitalise(type));
    option.value = type;
    select.append(option);
  }
  const key = cellKey(student.id, cls.id);
  const box = make('i', 'box');
  const menu = iconButton('open', 'menu', 'Open menu', () => openMenuAt(cell));
  delete menu.dataset.tip;
  menu.hidden = !('showPicker' in HTMLSelectElement.prototype);
  const undo = iconButton('undo', 'reset', 'Undo this change', () => {
    resetCell(key);
    paint();
  });
  menu.tabIndex = -1;
  undo.tabIndex = -1;
  select.addEventListener('change', () => {
    if (selected.has(key)) {
      setSelected(select.value);
    } else {
      cells.set(key, select.value);
      paint();
    }
  });
  cell.append(box, select, menu, undo);
  return { cell, select, box, undo };
}

function rowView(student) {
  const row = make('tr', isEnrolled(student.id) ? '' : 'new');
  const heading = make('th');
  heading.scope = 'row';
  const text = make('div');
  const name = make('b', '', student.name);
  name.title = student.name;
  text.append(name, make('small', '', student.id));
  const allOk = iconButton('mini', 'all', 'All OK', () => {
    for (const cls of openClasses()) {
      if (emptyStatus(cls) !== 'upcoming') markOk(cellKey(student.id, cls.id));
    }
    paint();
  });
  const reset = iconButton('mini', 'reset', 'Reset', () => {
    delete student.gone;
    for (const cls of openClasses()) resetCell(cellKey(student.id, cls.id));
    paint();
  });
  const unenroll = iconButton('mini', 'cross', 'Unenroll', () => {
    if (isEnrolled(student.id)) {
      student.gone = true;
      selected.clear();
      paint();
    } else {
      students = students.filter((entry) => entry !== student);
      for (const cls of classes) cells.delete(cellKey(student.id, cls.id));
      buildSheet();
    }
  });
  const icons = make('div', 'icons');
  icons.append(allOk, reset, unenroll);
  const who = make('div', 'who');
  who.append(text, icons);
  heading.append(who);
  const views = classes.map((cls) => cellView(student, cls));
  row.append(heading, ...views.map((view) => view.cell));
  return { row, heading, allOk, reset, unenroll, cells: views };
}

function resetAll() {
  const before = { classes, students, cells };
  startFrom(saved);
  buildSheet();
  editsBeforeReset = before;
  byId('toast').hidden = true;
  byId('reset-toast').hidden = false;
  byId('undo-reset').focus({ preventScroll: true });
}

function undoReset() {
  ({ classes, students, cells } = editsBeforeReset);
  buildSheet();
  byId('submit').focus({ preventScroll: true });
}

function forgetReset() {
  editsBeforeReset = null;
  byId('reset-toast').hidden = true;
}

function buildSheet() {
  const sheet = byId('sheet');
  const { scrollLeft, scrollTop } = sheet;
  const isEmpty = students.length === 0 && classes.length === 0;
  byId('empty').hidden = !isEmpty;
  sheet.hidden = isEmpty;
  classViews = classes.map(classView);
  rowViews = students.map(rowView);
  const corner = make('th');
  corner.append(make('b'), make('small'), selectButton());
  const heading = make('tr');
  heading.append(corner, ...classViews.map((view) => view.cell));
  byId('head').replaceChildren(heading);
  byId('body').replaceChildren(...rowViews.map((view) => view.row));
  setSelecting(false);
  selected.clear();
  cursor = { row: 0, column: 0 };
  anchor = cursor;
  paint();
  sheet.scrollTo(scrollLeft, scrollTop);
}

function paintField(view, cls, was, label) {
  const isEdited = !was || cls[label] !== was[label];
  if (view.input.value !== cls[label]) view.input.value = cls[label];
  view.box.classList.toggle('edited', isEdited);
  view.undo.hidden = !was || !isEdited || Boolean(cls.gone);
  if (was) view.undo.dataset.tip = `Was ${label === 'date' ? formatShortDate(was.date) : was.name}`;
}

function paintCell({ cell, select, box, undo }, student, cls) {
  const key = cellKey(student.id, cls.id);
  const type = typeIn(cells, key);
  const status = emptyStatus(cls);
  const look = (type || status).toLowerCase();
  const isEdited = isCellEdited(key);
  const isGone = Boolean(cls.gone || student.gone);
  select.options[TYPES.length].textContent = capitalise(status);
  select.value = type;
  select.className = look;
  box.className = `box ${look}`;
  cell.classList.toggle('edited', isEdited);
  cell.classList.toggle('gone', isGone);
  undo.hidden = !isEdited || isGone;
  if (isEdited) undo.dataset.tip = `Was ${describeType(typeIn(saved.cells, key), cls)}`;
}

function paintClass(cls, column) {
  const view = classViews[column];
  const was = savedClass(cls.id);
  const status = emptyStatus(cls);
  const openKeys = openStudents().map((student) => cellKey(student.id, cls.id));
  paintField(view.name, cls, was, 'name');
  paintField(view.date, cls, was, 'date');
  const isChanged = was && (was.name !== cls.name || was.date !== cls.date);
  view.cell.classList.toggle('gone', Boolean(cls.gone));
  view.name.input.disabled = Boolean(cls.gone);
  view.date.input.disabled = Boolean(cls.gone);
  view.remove.hidden = Boolean(cls.gone);
  view.allOk.disabled = cls.gone || status === 'upcoming' || openKeys.every((key) => typeIn(cells, key));
  view.reset.disabled = !(cls.gone || isChanged || openKeys.some(isCellEdited));
  view.print.disabled = !was || Boolean(cls.gone);
  view.slot.dataset.tip = was ? 'Print slips' : 'Submit first';
  students.forEach((student, row) => paintCell(rowViews[row].cells[column], student, cls));
}

function paintRow(student, row) {
  const { heading, unenroll, allOk, reset } = rowViews[row];
  const isGone = Boolean(student.gone);
  const keyOf = (cls) => cellKey(student.id, cls.id);
  const canMark = (cls) => emptyStatus(cls) !== 'upcoming' && !typeIn(cells, keyOf(cls));
  heading.classList.toggle('gone', isGone);
  unenroll.hidden = isGone;
  allOk.disabled = isGone || !openClasses().some(canMark);
  reset.disabled = !isGone && !openClasses().some((cls) => isCellEdited(keyOf(cls)));
}

function paint() {
  forgetReset();
  classes.forEach(paintClass);
  students.forEach(paintRow);
  const corner = byId('head').rows[0].cells[0];
  corner.querySelector('b').textContent = count(openStudents().length, 'student');
  corner.querySelector('small').textContent = count(openClasses().length, 'class', 'classes');
  unsaved = countEdits(getEdits());
  paintSaveBar(unsaved ? count(unsaved, 'unsaved change') : 'No unsaved changes');
  paintSelection();
}

function paintSaveBar(text, isWarning = false) {
  byId('save-status').textContent = text;
  byId('save-status').classList.toggle('warn', isWarning);
  byId('save').classList.toggle('dirty', unsaved > 0);
  for (const id of ['submit', 'reset-all']) byId(id).disabled = unsaved === 0 || saving;
  for (const id of ['record-tools', 'sheet', 'selection']) byId(id).inert = saving;
}

function changeField(cls, label, value) {
  const text = value.trim();
  if (label === 'date' && text < '2000') return;
  if (text) {
    if (label === 'date' && cls.name === dayName(cls.date)) cls.name = dayName(text);
    cls[label] = text;
  }
  paint();
}

function undoField(cls, label) {
  const was = savedClass(cls.id);
  if (label === 'date' && was.name === dayName(was.date) && cls.name === dayName(cls.date)) cls.name = was.name;
  cls[label] = was[label];
  paint();
}

function removeClass(cls) {
  if (savedClass(cls.id)) {
    cls.gone = true;
    selected.clear();
    paint();
  } else {
    classes = classes.filter((entry) => entry !== cls);
    for (const student of students) cells.delete(cellKey(student.id, cls.id));
    buildSheet();
  }
}

byId('reset-all').addEventListener('click', resetAll);
byId('undo-reset').addEventListener('click', undoReset);
