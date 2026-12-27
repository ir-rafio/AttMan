const KEY_NAME = 'attman-admin-key';
const INPUTS_WITH_DATA = ['student-search', 'student-name'];
const ELEMENTS_WITH_DATA = [
  'student-id', 'student-details', 'remove-box-title', 'course-list', 'student-list', 'pages',
  'students-table', 'enroll-table', 'export-table',
];
let visit = 0;
let shownHash = '';
let leaveTo = '';
let home = null;

function forgetData() {
  closeSheet();
  allStudents = null;
  home = null;
  editedStudent = null;
  studentDetails = null;
  for (const id of INPUTS_WITH_DATA) byId(id).value = '';
  for (const id of ELEMENTS_WITH_DATA) byId(id).replaceChildren();
}

function showLogin(message = '') {
  sessionStorage.removeItem(KEY_NAME);
  forgetData();
  for (const box of document.querySelectorAll('dialog[open]')) box.close();
  byId('key').value = '';
  byId('log-in').disabled = false;
  byId('login-status').textContent = message;
  document.title = 'Teacher';
  show('login');
  byId('key').focus();
}

function logOut() {
  visit += 1;
  history.replaceState(null, '', location.pathname);
  showLogin();
}

function courseItem(course, today) {
  const link = make('a');
  link.href = `#${encodeURIComponent(course.id)}`;
  let next = '';
  if (course.nextDate) next = `, next: ${course.nextDate === today ? 'Today' : formatShortDate(course.nextDate)}`;
  link.append(
    make('b', '', course.name),
    make('span', 'count', count(course.students, 'student')),
    make('span', 'muted', course.description),
    make('span', 'count muted', count(course.classes, 'class', 'classes') + next),
    icon('go'),
  );
  const item = make('li');
  item.append(link);
  return item;
}

function showHome(data) {
  home = data;
  const { today, courses } = home;
  byId('course-list').replaceChildren(...courses.map((course) => courseItem(course, today)));
  byId('course-list').hidden = courses.length === 0;
  byId('no-courses').hidden = courses.length > 0;
  showStudents();
  byId('courses-title').textContent = courses.length > 0 ? `Courses (${courses.length})` : 'Courses';
  document.title = 'AttMan';
  show('home');
}

async function open() {
  visit += 1;
  const current = visit;
  closeSheet();
  shownHash = location.hash;
  if (!sessionStorage.getItem(KEY_NAME)) {
    showLogin();
    return;
  }
  const onRetry = () => { if (current === visit) showLoading('Still loading…'); };
  try {
    const courseId = decodeURIComponent(location.hash.slice(1));
    if (courseId) showRecordSkeleton(courseId);
    else showHomeSkeleton();
    const data = courseId
      ? await callAdmin('getCourseRecord', { courseId }, onRetry)
      : await callAdmin('listCourses', {}, onRetry);
    if (current !== visit) return;
    if (courseId) showRecord(data);
    else showHome(data);
  } catch (error) {
    if (current !== visit) return;
    if (error.code === 'UNAUTHORIZED') {
      showLogin('The admin key has changed. Log in again.');
    } else {
      showNotice(...explain(error));
      show('failed');
    }
  }
}

async function logIn(event) {
  event.preventDefault();
  const adminKey = byId('key').value.trim();
  if (!adminKey) return;
  byId('log-in').disabled = true;
  byId('login-status').textContent = '';
  try {
    const data = await withLoading('Logging in…', (onRetry) => callApi('listCourses', { adminKey }, onRetry));
    sessionStorage.setItem(KEY_NAME, adminKey);
    byId('key').value = '';
    byId('log-in').disabled = false;
    if (location.hash.length > 1) open();
    else showHome(data);
  } catch (error) {
    byId('log-in').disabled = false;
    byId('login-status').textContent = explain(error)[1];
    byId('key').select();
  }
}

function onHashChange() {
  if (unsaved === 0 && !saving) {
    open();
    return;
  }
  if (location.hash === shownHash) return;
  leaveTo = location.hash;
  history.replaceState(null, '', shownHash);
  byId('leave-text').textContent = saving
    ? 'Your changes are still being saved.' : `Your ${count(unsaved, 'unsaved change')} will be lost.`;
  if (!byId('leave-box').open) byId('leave-box').showModal();
}

byId('login-form').addEventListener('submit', logIn);
byId('log-out').addEventListener('click', logOut);
byId('failed-log-out').addEventListener('click', logOut);
byId('retry').addEventListener('click', open);
byId('leave').addEventListener('click', () => {
  byId('leave-box').close();
  closeSheet();
  location.hash = leaveTo;
});
window.addEventListener('hashchange', onHashChange);
window.addEventListener('beforeunload', (event) => {
  if (unsaved > 0 || saving) event.preventDefault();
});
open();
