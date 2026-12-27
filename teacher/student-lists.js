let allStudents = null;

function readLines(id, separator) {
  const lines = byId(id).value.split(separator).map((line) => line.trim()).filter(Boolean);
  while (lines.length > 0 && /^(student|id)\b/i.test(lines[0]) && !/\d/.test(lines[0])) lines.shift();
  return lines;
}

function checkStudent(line, id, name, seen, problems) {
  let note = 'Check the ID';
  if (/\d/.test(id)) note = seen.has(id) ? 'Repeated' : problems.find(([applies]) => applies)?.[1] ?? '';
  seen.add(id);
  return { line, id, name, note };
}

function readStudents() {
  const seen = new Set();
  return readLines('students-text', '\n').map((line) => {
    const [, id, typedName] = /^([^\s,]*)[\s,]*(.*)$/.exec(line);
    const name = typedName.trim();
    const knownName = allStudents?.get(id);
    return checkStudent(line, id, name || (knownName ?? ''), seen, [
      [knownName !== undefined, knownName === name || !name ? 'ID already exists' : `ID already exists (${knownName})`],
      [!name, 'Name missing'],
    ]);
  });
}

function readEnrollments() {
  const seen = new Set();
  return readLines('enroll-text', /[\s,;]+/).map((id) => checkStudent(id, id, allStudents?.get(id) ?? '', seen, [
    [openStudents().some((student) => student.id === id), 'Already enrolled'],
    [!allStudents?.has(id), 'Not found. Add them on the home page'],
  ]));
}

function summariseList(box, list, verb) {
  const good = list.filter((entry) => !entry.note);
  const failed = list.length - good.length;
  fillTable(byId(`${box}-table`), [
    ['ID', 'Name', 'Status'],
    ...list.map((entry) => (allStudents
      ? [entry.id, entry.name, entry.note ? make('span', 'warn', entry.note) : make('span', 'muted', 'Ready')]
      : [entry.id, entry.name || ghost('7rem'), ghost('6rem')])),
  ]);
  list.forEach((entry, i) => {
    byId(`${box}-table`).rows[i + 1].classList.toggle('bad', Boolean(allStudents && entry.note));
  });
  byId(`${box}-view`).hidden = list.length === 0;
  byId(`${box}-add`).disabled = !allStudents || list.length === 0;
  byId(`${box}-add`).textContent = good.length > 0 ? `${verb} ${count(good.length, 'student')}` : verb;
  if (allStudents) {
    byId(`${box}-status`).textContent = failed > 0
      ? `${count(failed, 'line has a problem', 'lines have a problem')}.` : '';
  }
}

function summariseStudents() {
  summariseList('students', readStudents(), 'Add');
}

function summariseEnrollments() {
  summariseList('enroll', readEnrollments(), 'Enroll');
}

function reportFailures(box, failed, done, summarise) {
  byId(`${box}-text`).value = failed.map((entry) => entry.line).join('\n');
  summarise();
  byId(`${box}-status`).textContent =
    `${done} ${count(failed.length, 'line')} failed. Fix or delete what is left in the box.`;
}

async function openStudentList(box, summarise) {
  const current = visit;
  byId(`${box}-form`).reset();
  byId(`${box}-status`).textContent = '';
  allStudents = null;
  summarise();
  byId(`${box}-box`).showModal();
  try {
    await loadStudentList();
    if (current === visit) summarise();
  } catch (error) {
    byId(`${box}-status`).textContent = explain(error)[1];
  }
}

async function loadStudentList() {
  const reply = await callAdmin('listStudents', {}, () => {});
  allStudents = new Map(reply.students.map((student) => [student.id, student.name]));
}

async function addStudents(event) {
  event.preventDefault();
  if (byId('students-add').disabled) return;
  const current = visit;
  const list = readStudents();
  const failed = list.filter((entry) => entry.note);
  const added = list.filter((entry) => !entry.note).map(({ id, name }) => ({ id, name }));
  if (added.length === 0) {
    reportFailures('students', failed, 'Nobody was added.', summariseStudents);
    return;
  }
  const box = byId('students-box');
  setBusy(box, true);
  let problem = '';
  try {
    await withLoading('Adding…', (onRetry) => callAdmin('addStudents', { students: added }, onRetry));
  } catch (error) {
    problem = `Nobody was added. ${explain(error)[1]}`;
    if (error.code === 'DUPLICATE') await loadStudentList().catch(() => {});
  }
  setBusy(box, false);
  if (current !== visit) return;
  if (problem) {
    summariseStudents();
    byId('students-status').textContent = problem;
    return;
  }
  for (const student of added) {
    allStudents.set(student.id, student.name);
    home.students.push({ ...student, courses: 0 });
  }
  home.students.sort(byStudentId);
  showHome(home);
  if (failed.length > 0) {
    reportFailures('students', failed, `${count(added.length, 'student')} added.`, summariseStudents);
  } else {
    box.close();
    toast(`${count(added.length, 'student')} added`);
  }
}

function enrollStudents(event) {
  event.preventDefault();
  if (byId('enroll-add').disabled) return;
  const list = readEnrollments();
  const failed = list.filter((entry) => entry.note);
  const added = list.filter((entry) => !entry.note).map(({ id, name }) => ({ id, name }));
  for (const student of added) {
    const removed = students.find((entry) => entry.id === student.id);
    if (removed) delete removed.gone;
    else students.push(student);
  }
  if (added.length > 0) {
    students.sort(byStudentId);
    buildSheet();
    const first = students.findIndex((student) => student.id === added[0].id);
    rowViews[first].row.scrollIntoView({ block: 'center', inline: 'nearest' });
  }
  if (failed.length > 0) {
    const done = added.length > 0 ? `${count(added.length, 'student')} enrolled.` : 'Nobody was enrolled.';
    reportFailures('enroll', failed, done, summariseEnrollments);
  } else {
    byId('enroll-box').close();
  }
}

byId('add-students').addEventListener('click', () => openStudentList('students', summariseStudents));
byId('students-text').addEventListener('input', summariseStudents);
byId('students-form').addEventListener('submit', addStudents);
byId('enroll').addEventListener('click', () => openStudentList('enroll', summariseEnrollments));
byId('enroll-text').addEventListener('input', summariseEnrollments);
byId('enroll-form').addEventListener('submit', enrollStudents);
