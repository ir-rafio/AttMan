let editedStudent = null;
let studentDetails = null;

function studentRow(student) {
  const row = make('tr');
  const edit = make('td');
  const button = iconButton('mini', 'edit', 'Edit', () => openStudent(student));
  button.setAttribute('aria-label', `Edit ${student.name}`);
  edit.append(button);
  row.append(
    make('td', '', student.id),
    make('td', '', student.name),
    make('td', '', String(student.courses)),
    edit,
  );
  return row;
}

function showStudents() {
  const everyone = home.students;
  const query = byId('student-search').value.trim().toLowerCase();
  const found = everyone.filter((student) =>
    student.id.toLowerCase().includes(query) || student.name.toLowerCase().includes(query));
  byId('student-list').replaceChildren(...found.map(studentRow));
  byId('students-title').textContent = everyone.length > 0 ? `Students (${everyone.length})` : 'Students';
  byId('student-search').hidden = everyone.length === 0;
  byId('roster').hidden = found.length === 0;
  byId('no-students').hidden = found.length > 0;
  byId('no-students').className = everyone.length > 0 ? 'warn' : 'card';
  byId('no-students').textContent = everyone.length > 0
    ? 'No matching student found' : 'There are no students yet.';
}

async function loadDetails() {
  const student = editedStudent;
  studentDetails = null;
  byId('student-remove').disabled = true;
  byId('student-details').className = 'muted';
  byId('student-details').replaceChildren(ghost('80%'));
  try {
    const details = await callAdmin('getStudent', { studentId: student.id }, () => {});
    if (student !== editedStudent) return;
    studentDetails = details;
    byId('student-details').textContent = details.courses.length > 0
      ? `Enrolled in ${details.courses.join(', ')}` : 'Not enrolled in any course';
    byId('student-remove').disabled = byId('student-box').hasAttribute('data-busy');
  } catch (error) {
    if (student !== editedStudent) return;
    byId('student-details').className = 'warn';
    byId('student-details').textContent = explain(error)[1];
  }
}

function openStudent(student) {
  editedStudent = student;
  byId('student-id').textContent = student.id;
  byId('student-name').value = student.name;
  byId('student-status').textContent = '';
  byId('student-box').showModal();
  byId('student-name').focus();
  loadDetails();
}

async function saveStudent(event) {
  event.preventDefault();
  const current = visit;
  const student = editedStudent;
  const name = byId('student-name').value.trim();
  if (!name) return;
  const box = byId('student-box');
  if (name === student.name) {
    box.close();
    return;
  }
  setBusy(box, true);
  try {
    await withLoading('Saving…', (onRetry) =>
      callAdmin('renameStudent', { studentId: student.id, was: student.name, name }, onRetry));
    if (current === visit) {
      student.name = name;
      showStudents();
      box.close();
      toast('Name saved');
    }
  } catch (error) {
    byId('student-status').textContent = explain(error)[1];
  }
  setBusy(box, false);
  byId('student-remove').disabled = !studentDetails;
}

function askToRemove() {
  const { courses, records } = studentDetails;
  const losses = [
    records > 0 && `deletes their ${count(records, 'attendance record')}`,
    courses.length > 0 && `removes them from ${count(courses.length, 'course')}`,
  ].filter(Boolean);
  byId('remove-box-title').textContent = `Remove ${editedStudent.name}?`;
  byId('remove-text').textContent = losses.length > 0
    ? `This also ${losses.join(' and ')}. It cannot be undone.` : 'This cannot be undone.';
  byId('remove-status').textContent = '';
  byId('remove-box').showModal();
}

async function removeStudent() {
  const current = visit;
  const box = byId('remove-box');
  setBusy(box, true);
  try {
    await withLoading('Removing…', (onRetry) =>
      callAdmin('removeStudent', { studentId: editedStudent.id, records: studentDetails.records }, onRetry));
    if (current === visit) {
      box.close();
      byId('student-box').close();
      toast('Student removed');
      open();
    }
  } catch (error) {
    if (error.code === 'CONFLICT') {
      box.close();
      byId('student-status').textContent = 'Their attendance just changed, so they were not removed. Try again.';
      loadDetails();
    } else {
      byId('remove-status').textContent = explain(error)[1];
    }
  }
  setBusy(box, false);
}

byId('student-search').addEventListener('input', showStudents);
byId('student-form').addEventListener('submit', saveStudent);
byId('student-remove').addEventListener('click', askToRemove);
byId('remove-confirm').addEventListener('click', removeStudent);
