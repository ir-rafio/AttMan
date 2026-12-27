const GHOST_WIDTHS = ['70%', '55%', '85%', '60%', '75%'];
const MAX_GHOST_ROWS = 30;
const MAX_GHOST_COLUMNS = 9;

const ghostWidth = (index) => GHOST_WIDTHS[index % GHOST_WIDTHS.length];

function ghostList(length, build) {
  return Array.from({ length }, (_, index) => build(index));
}

function showHomeSkeleton() {
  const courseCount = Math.max(1, home?.courses.length ?? 3);
  const studentCount = Math.min(MAX_GHOST_ROWS, Math.max(1, home?.students.length ?? MAX_GHOST_ROWS));
  byId('course-list').replaceChildren(...ghostList(courseCount, (index) => {
    const course = filled('div', 'course',
      filled('b', '', ghost(ghostWidth(index))),
      filled('span', 'count', ghost('5rem')),
      filled('span', 'muted', ghost('4.5rem')),
      filled('span', 'count muted', ghost('9rem')),
      icon('go'));
    return filled('li', '', course);
  }));
  byId('student-list').replaceChildren(...ghostList(studentCount, (index) => filled('tr', '',
    filled('td', '', ghost('5rem')),
    filled('td', '', ghost(index % 2 ? '7rem' : '8.5rem')),
    filled('td', '', ghost('0.6rem')),
    filled('td', '', ghost('var(--tool-width)', 'var(--tool-height)')))));
  byId('courses-title').textContent = 'Courses';
  byId('students-title').textContent = 'Students';
  for (const id of ['course-list', 'roster', 'student-search']) byId(id).hidden = false;
  for (const id of ['no-courses', 'no-students']) byId(id).hidden = true;
  show('home');
  setLoading('home', true);
}

function ghostIcons(length) {
  return filled('div', 'icons', ...ghostList(length, () => ghost('var(--tool-width)', 'var(--tool-height)')));
}

function showRecordSkeleton(courseId) {
  const course = home?.courses.find((entry) => entry.id === courseId);
  const columnCount = Math.min(MAX_GHOST_COLUMNS, Math.max(1, course?.classes ?? MAX_GHOST_COLUMNS));
  const rowCount = Math.min(MAX_GHOST_ROWS, Math.max(1, course?.students ?? MAX_GHOST_ROWS));
  byId('title').replaceChildren(course?.name ?? ghost('16rem'));
  const corner = filled('th', '', filled('b', '', ghost('5.5rem')), filled('small', '', ghost('4rem')));
  byId('head').replaceChildren(filled('tr', '', corner, ...ghostList(columnCount, () => filled('th', '',
    filled('div', 'field', ghost('100%', 'var(--tool-height)')),
    filled('div', 'field', ghost('100%', 'var(--tool-height)')),
    ghostIcons(2)))));
  byId('body').replaceChildren(...ghostList(rowCount, (row) => {
    const name = filled('div', '',
      filled('b', '', ghost(ghostWidth(row))), filled('small', '', ghost('4.5rem')));
    return filled('tr', '',
      filled('th', '', filled('div', 'who', name, ghostIcons(3))),
      ...ghostList(columnCount, (column) => filled('td', '', filled('div', 'ghost-cell',
        make('i', 'box ghost'), ghost((row + column) % 4 ? '1.6rem' : '3.2rem')))));
  }));
  byId('sheet').hidden = false;
  byId('sheet').inert = true;
  byId('sheet').scrollTo(0, 0);
  byId('empty').hidden = true;
  byId('selection').hidden = true;
  byId('save').classList.remove('dirty');
  byId('save-status').textContent = '';
  for (const id of ['submit', 'reset-all']) byId(id).disabled = true;
  show('record');
  setLoading('record', true);
}
