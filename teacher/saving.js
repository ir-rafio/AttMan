const MAX_CONFLICTS_SHOWN = 8;

function reviewEdits() {
  const edits = getEdits();
  const lost = edits.removedClasses.reduce((sum, cls) => sum + cls.claims, 0);
  const lines = [
    [edits.students, 'student', 'students', 'enrolled'],
    [edits.removedStudents, 'student', 'students', 'unenrolled'],
    [edits.marks, 'attendance change', 'attendance changes', ''],
    [edits.changedClasses, 'class', 'classes', 'renamed or moved'],
    [edits.addedClasses, 'class', 'classes', 'added'],
    [edits.removedClasses, 'class', 'classes', 'removed'],
  ].filter(([list]) => list.length > 0)
    .map(([list, one, many, what]) => make('li', '', `${count(list.length, one, many)} ${what}`));
  byId('review-list').replaceChildren(...lines);
  byId('review-warning').textContent = [
    lost > 0 && `This deletes ${count(lost, 'attendance record')}.`,
    edits.removedClasses.length > 0 && 'Unused slips of removed classes stop working.',
  ].filter(Boolean).join(' ');
  byId('review-note').hidden = edits.removedStudents.length === 0;
  byId('review-box').showModal();
}

function sendEdits(edits) {
  const { students: enrolled, removedStudents, marks, ...classEdits } = edits;
  return withLoading('Saving…', (onRetry) => callAdmin('saveCourse', {
    courseId: saved.course.id,
    ...classEdits,
    studentIds: enrolled.map((student) => student.id),
    removedStudentIds: removedStudents.map((student) => student.id),
    marks: marks.map((mark) => ({ ...mark, token: randomString(TOKEN_LENGTH) })),
  }, onRetry));
}

async function mergeLatest(edits) {
  const current = visit;
  try {
    const record = await withLoading('Checking…', (onRetry) =>
      callAdmin('getCourseRecord', { courseId: saved.course.id }, onRetry));
    if (current === visit) showConflicts(keepEdits(readRecord(record), edits));
    return true;
  } catch {
    return false;
  }
}

async function save() {
  const current = visit;
  const edits = getEdits();
  byId('review-box').close();
  saving = true;
  paintSaveBar(count(unsaved, 'unsaved change'));
  let result = 'Saved';
  let isProblem = false;
  try {
    const record = await sendEdits(edits);
    if (current !== visit) return;
    startFrom(readRecord(record));
    buildSheet();
  } catch (error) {
    if (current !== visit) return;
    const isMerged = error.code === 'CONFLICT' && await mergeLatest(edits);
    if (current !== visit) return;
    result = isMerged ? byId('save-status').textContent : `${explain(error)[1]} Your changes are still here.`;
    isProblem = !isMerged;
  }
  saving = false;
  paintSaveBar(result, isProblem);
}

function keepStudentEdits(edits) {
  for (const student of edits.students) {
    if (!isEnrolled(student.id)) students.push(student);
  }
  for (const { id } of edits.removedStudents) {
    const student = students.find((entry) => entry.id === id);
    if (student) student.gone = true;
  }
}

function keepClassEdits(edits, nameOf) {
  const problems = [];
  const find = (id) => classes.find((cls) => cls.id === id);
  const isSame = (a, b) => a.name === b.name && a.date === b.date;
  for (const cls of edits.addedClasses) {
    if (!find(cls.id)) classes.push(cls);
  }
  for (const edit of edits.changedClasses) {
    const cls = find(edit.id);
    if (!cls) {
      problems.push(`${edit.was.name} was removed.`);
    } else if (isSame(cls, edit.was)) {
      Object.assign(cls, { name: edit.name, date: edit.date });
    } else if (!isSame(cls, edit)) {
      problems.push(`${edit.was.name} is now ${cls.name}, ${formatShortDate(cls.date)}.`);
    }
  }
  for (const edit of edits.removedClasses) {
    const cls = find(edit.id);
    if (!cls) continue;
    if (claimsIn(cls.id) === edit.claims) cls.gone = true;
    else problems.push(`${nameOf(edit.id)} has new attendance, so it was not removed.`);
  }
  return problems;
}

function keepMarks(marks, nameOf) {
  const problems = [];
  for (const mark of marks) {
    const cls = classes.find((entry) => entry.id === mark.classId);
    const student = students.find((entry) => entry.id === mark.studentId);
    const key = cellKey(mark.studentId, mark.classId);
    const now = typeIn(saved.cells, key);
    if (!cls || !student) {
      problems.push(`${student?.name ?? mark.studentId}, ${nameOf(mark.classId)}: no longer in the course.`);
    } else if (now === mark.was) {
      cells.set(key, mark.type);
    } else if (now !== mark.type) {
      problems.push(`${student.name}, ${cls.name}: now ${describeType(now, cls)}.`);
    }
  }
  return problems;
}

function keepEdits(latest, edits) {
  const before = saved;
  const nameOf = (id) => before.classes.find((cls) => cls.id === id)?.name ?? 'A new class';
  startFrom(latest);
  keepStudentEdits(edits);
  const problems = [...keepClassEdits(edits, nameOf), ...keepMarks(edits.marks, nameOf)];
  students.sort(byStudentId);
  classes.sort(byDate);
  buildSheet();
  return problems;
}

function showConflicts(problems) {
  const shown = problems.slice(0, MAX_CONFLICTS_SHOWN).map((text) => make('li', '', text));
  const more = problems.length - shown.length;
  if (more > 0) shown.push(make('li', '', `${more} more`));
  byId('conflict-list').replaceChildren(...shown);
  byId('conflict-text').textContent = problems.length > 0
    ? 'These changed while you were editing, so they now show the latest values. Your other changes are still here.'
    : 'The Sheet changed while you were editing. Your changes are still here.';
  byId('conflict-text').append(' Check them, then submit again.');
  byId('conflict-box').showModal();
}

byId('submit').addEventListener('click', reviewEdits);
byId('review-submit').addEventListener('click', save);
