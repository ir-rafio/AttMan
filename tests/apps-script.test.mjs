import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setup, tok } from './fake-sheet.mjs';

test('a token can be claimed once, by an id starting with 0', () => {
  const t = setup();
  t.add('CSE101-02', 'OK', [tok(1)]);
  const before = t.data(t.call('getToken', { token: tok(1) }));
  assert.equal(before.state, 'claimable');
  assert.deepEqual(before.students.map((s) => s.id), ['001234001', '001234002', '001234003']);
  t.data(t.call('claim', { token: tok(1), studentId: '001234001' }));
  assert.deepEqual(t.sheets.attendance[1].slice(4), ['001234001', '2026-12-22 10:00:00']);
  t.fails(t.call('claim', { token: tok(1), studentId: '001234002' }), 'ALREADY_CLAIMED');
  const after = t.data(t.call('getToken', { token: tok(1) }));
  assert.equal(after.state, 'claimed');
  assert.equal(after.students, undefined);
  assert.equal(t.sheets.attendance[1][4], '001234001');
});

test('invalid tokens are rejected', () => {
  const t = setup();
  t.add('CSE101-02', 'OK', [tok(1)]);
  for (const token of [tok(2), '', undefined, 5, 'token', tok(1).toUpperCase()]) {
    t.fails(t.call('getToken', { token }), 'INVALID_TOKEN');
    t.fails(t.call('claim', { token, studentId: '001234001' }), 'INVALID_TOKEN');
    t.fails(t.call('getRecord', { token }), 'INVALID_TOKEN');
  }
});

test('expired tokens cannot be claimed and do not reveal students', () => {
  const t = setup();
  t.add('CSE101-02', 'OK', [tok(1)]);
  t.clock.now = '2026-12-24T23:59:58Z';
  assert.equal(t.data(t.call('getToken', { token: tok(1) })).state, 'claimable');
  t.clock.now = '2026-12-24T23:59:59Z';
  const info = t.data(t.call('getToken', { token: tok(1) }));
  assert.equal(info.state, 'expired');
  assert.equal(info.students, undefined);
  t.fails(t.call('claim', { token: tok(1), studentId: '001234001' }), 'EXPIRED');
});

test('a student can only claim one token per class', () => {
  const t = setup();
  t.add('CSE101-02', 'LATE', [tok(1)]);
  t.add('CSE101-02', 'OK', [tok(2)]);
  t.data(t.call('claim', { token: tok(1), studentId: '001234001' }));
  t.fails(t.call('claim', { token: tok(2), studentId: '001234001' }), 'STUDENT_HAS_CLAIM');
  t.data(t.call('claim', { token: tok(2), studentId: '001234002' }));
});

test('only enrolled students can claim', () => {
  const t = setup();
  t.add('CSE101-02', 'OK', [tok(1)]);
  for (const studentId of ['210045004', '1234001', '', undefined, 1234001]) {
    t.fails(t.call('claim', { token: tok(1), studentId }), 'NOT_ENROLLED');
  }
});

test('nothing is written when the lock is not available', () => {
  const t = setup();
  t.add('CSE101-02', 'OK', [tok(1)]);
  t.lock.free = false;
  t.fails(t.call('claim', { token: tok(1), studentId: '001234001' }), 'BUSY');
  assert.equal(t.sheets.attendance[1][4], '');
});

test('records use the attendance rules, and show only the token holder', () => {
  const t = setup({ now: '2026-12-20T10:00:00Z' });
  t.add('CSE101-01', 'LATE', [tok(1)]);
  t.fails(t.call('getRecord', { token: tok(1) }), 'NOT_CLAIMED');
  t.data(t.call('claim', { token: tok(1), studentId: '001234001' }));
  t.clock.now = '2026-12-27T10:00:00Z';
  const own = t.data(t.call('getRecord', { token: tok(1) }));
  assert.deepEqual(own.student.statuses, ['late', 'absent', 'pending', 'upcoming']);
  assert.deepEqual(own.student.counts, { ok: 0, late: 1, excused: 0, absent: 1 });
  assert.ok(!JSON.stringify(own).includes('001234002'));
  const all = t.data(t.admin('getCourseRecord', { courseId: 'CSE101' }));
  assert.deepEqual(all.students[0], own.student);
  assert.deepEqual(all.students[1].statuses, ['absent', 'absent', 'pending', 'upcoming']);
});

const NO_EDITS = {
  studentIds: [], removedStudentIds: [], addedClasses: [], changedClasses: [], removedClasses: [], marks: [],
};
const saveCourse = (t, edits) =>
  t.admin('saveCourse', { courseId: 'CSE101', ...NO_EDITS, ...edits });
const mark = (studentId, classId, was, type, n) =>
  ({ studentId, classId, was, type, token: tok(n) });

test('saveCourse saves every kind of edit, and a repeated request changes nothing', () => {
  const t = setup();
  t.data(t.admin('addStudent', { id: '000000009', name: 'New' }));
  t.add('CSE101-01', 'OK', [tok(1), tok(2)], '2026-12-30');
  t.add('CSE101-02', 'OK', [tok(3), tok(4), tok(5)]);
  t.data(t.call('claim', { token: tok(2), studentId: '001234001' }));
  t.data(t.call('claim', { token: tok(3), studentId: '001234001' }));
  t.data(t.call('claim', { token: tok(4), studentId: '001234002' }));
  const edits = {
    studentIds: ['210045004', '000000009'],
    addedClasses: [{ id: 'new1', name: 'Extra', date: '2026-12-21' }],
    changedClasses: [{
      id: 'CSE101-04', name: 'Recursion', date: '2027-01-04', was: { name: 'Functions', date: '2027-01-03' },
    }],
    removedClasses: [{ id: 'CSE101-01', claims: 1 }],
    marks: [
      mark('001234001', 'CSE101-02', 'OK', ''),
      mark('001234002', 'CSE101-02', 'OK', 'LATE'),
      mark('001234003', 'CSE101-02', '', 'EXCUSED', 11),
      mark('000000009', 'new1', '', 'OK', 12),
    ],
  };
  const record = t.data(saveCourse(t, edits));
  assert.deepEqual(record.classes.map((c) => [c.id, c.name, c.date]), [
    ['new1', 'Extra', '2026-12-21'],
    ['CSE101-02', 'Conditions', '2026-12-22'],
    ['CSE101-03', 'Loops', '2026-12-27'],
    ['CSE101-04', 'Recursion', '2027-01-04'],
  ]);
  assert.deepEqual(record.students.map((s) => [s.id, ...s.statuses.slice(0, 2)]), [
    ['000000009', 'ok', 'pending'],
    ['001234001', 'absent', 'pending'],
    ['001234002', 'absent', 'late'],
    ['001234003', 'absent', 'excused'],
    ['210045004', 'absent', 'pending'],
  ]);
  assert.deepEqual(t.sheets.attendance.slice(1).map((row) => row[0]), [tok(4), tok(5), tok(11), tok(12)]);
  assert.equal(t.sheets.student.filter((row) => row[0] === '210045004').length, 1);
  assert.ok(t.sheets.class.some((row) => row[0] === 'MAT110-01'));
  const saved = JSON.stringify(t.sheets);
  assert.deepEqual(t.data(saveCourse(t, edits)), record);
  assert.equal(JSON.stringify(t.sheets), saved);
});

test('unenrolling keeps the attendance, which returns when the student is enrolled again', () => {
  const t = setup();
  t.add('CSE101-02', 'LATE', [tok(1)]);
  t.data(t.call('claim', { token: tok(1), studentId: '001234001' }));
  const attendance = structuredClone(t.sheets.attendance);
  for (let i = 0; i < 2; i += 1) {
    const record = t.data(saveCourse(t, { removedStudentIds: ['001234001'] }));
    assert.deepEqual(record.students.map((s) => s.id), ['001234002', '001234003']);
  }
  assert.ok(t.sheets.enrollment.some((row) => row.join() === '001234001,MAT110'));
  assert.deepEqual(t.sheets.attendance, attendance);
  t.fails(saveCourse(t, {
    removedStudentIds: ['001234002'], marks: [mark('001234002', 'CSE101-02', '', 'OK', 2)],
  }), 'CONFLICT');
  const again = t.data(saveCourse(t, { studentIds: ['001234001'] }));
  assert.equal(again.students[0].statuses[1], 'late');
});

test('saveCourse saves nothing if anything changed meanwhile or is wrong', () => {
  const t = setup();
  t.add('CSE101-02', 'LATE', [tok(1)]);
  t.data(t.call('claim', { token: tok(1), studentId: '001234001' }));
  const good = [mark('001234002', 'CSE101-02', '', 'OK', 2)];
  const before = JSON.stringify(t.sheets);
  const was = { name: 'Old name', date: '2026-12-27' };
  for (const [edits, code] of [
    [{ marks: [...good, mark('001234001', 'CSE101-02', '', 'OK', 3)] }, 'CONFLICT'],
    [{ marks: [...good, mark('001234001', 'CSE101-02', 'OK', '')] }, 'CONFLICT'],
    [{ marks: good, removedClasses: [{ id: 'CSE101-02', claims: 0 }] }, 'CONFLICT'],
    [{ marks: good, changedClasses: [{ id: 'CSE101-03', name: 'X', date: '2026-12-28', was }] }, 'CONFLICT'],
    [{ marks: [...good, mark('001234001', 'MAT110-01', '', 'OK', 3)] }, 'CONFLICT'],
    [{ marks: [...good, mark('210045004', 'CSE101-02', '', 'OK', 3)] }, 'CONFLICT'],
    [{ marks: [...good, ...good] }, 'BAD_REQUEST'],
    [{ marks: [...good, mark('001234003', 'CSE101-02', '', 'OK', 2)] }, 'BAD_REQUEST'],
    [{ marks: [...good, mark('001234003', 'CSE101-02', '', 'ABSENT', 3)] }, 'BAD_REQUEST'],
    [{ marks: good, addedClasses: [{ id: 'k', name: 'K', date: '2026-02-30' }] }, 'BAD_REQUEST'],
    [{ marks: good, addedClasses: [{ id: 'MAT110-01', name: 'K', date: '2026-12-30' }] }, 'DUPLICATE'],
    [{ marks: good, studentIds: ['5'] }, 'NOT_FOUND'],
    [{ marks: null }, 'BAD_REQUEST'],
  ]) {
    t.fails(saveCourse(t, edits), code);
    assert.equal(JSON.stringify(t.sheets), before);
  }
  t.data(saveCourse(t, { marks: good }));
});

test('slips can be printed again until one is claimed, ignoring hand-marked attendance', () => {
  const t = setup();
  const slips = [{ token: tok(1), type: 'OK' }, { token: tok(2), type: 'LATE' }];
  const first = t.data(t.admin('addSlips', { classId: 'CSE101-02', slips }));
  assert.deepEqual(t.data(t.admin('addSlips', { classId: 'CSE101-02', slips })), first);
  assert.equal(t.sheets.attendance.length, 3);
  const get = () => t.data(t.admin('getSlips', { classId: 'CSE101-02' }));
  t.data(saveCourse(t, { marks: [mark('001234001', 'CSE101-02', '', 'OK', 9)] }));
  assert.deepEqual(get(), { claimed: false, slips });
  t.data(t.call('claim', { token: tok(2), studentId: '001234002' }));
  assert.deepEqual(get(), { claimed: true, slips: [] });
});

test('listCourses counts students and classes and finds the next class', () => {
  const t = setup();
  t.sheets.enrollment.push(['001234001', 'CSE101'], ['999999999', 'CSE101']);
  t.sheets.course.push(['NEW', 'Empty course', '']);
  const list = t.data(t.admin('listCourses'));
  assert.equal(list.today, '2026-12-22');
  assert.deepEqual(list.courses.map((c) => [c.id, c.students, c.classes, c.nextDate]), [
    ['CSE101', 3, 4, '2026-12-22'],
    ['MAT110', 2, 1, ''],
    ['NEW', 0, 0, ''],
  ]);
  assert.deepEqual(list.students.map((s) => [s.id, s.name, s.courses]), [
    ['001234001', 'Example', 2],
    ['001234002', 'Sample', 1],
    ['001234003', 'Placeholder', 1],
    ['210045004', 'Testcase', 1],
  ]);
});

test('admin actions need the admin key', () => {
  for (const [action, params] of [
    ['getClass', { classId: 'CSE101-02' }],
    ['addTokens', { classId: 'CSE101-02', type: 'OK', tokens: [tok(1)] }],
    ['getCourseRecord', { courseId: 'CSE101' }],
    ['listCourses', {}],
    ['listStudents', {}],
    ['getStudent', { studentId: '001234001' }],
    ['renameStudent', { studentId: '001234001', was: 'Example', name: 'New' }],
    ['removeStudent', { studentId: '001234001', records: 0 }],
    ['addStudents', { students: [{ id: '000000005', name: 'New' }] }],
    ['getSlips', { classId: 'CSE101-02' }],
    ['addSlips', { classId: 'CSE101-02', slips: [{ token: tok(1), type: 'OK' }] }],
    ['saveCourse', { courseId: 'CSE101', ...NO_EDITS }],
  ]) {
    const t = setup();
    t.fails(t.call(action, params), 'UNAUTHORIZED');
    t.fails(t.call(action, { ...params, adminKey: 'wrong' }), 'UNAUTHORIZED');
    assert.equal(t.sheets.attendance.length, 1);
    t.data(t.admin(action, params));
    t.fails(setup({ key: null }).call(action, params), 'CONFIG_ERROR');
  }
});

test('addTokens checks its input and rejects existing tokens', () => {
  const t = setup();
  const add = (params) =>
    t.admin('addTokens', { classId: 'CSE101-02', type: 'OK', tokens: [tok(1)], ...params });
  t.fails(add({ type: 'ABSENT' }), 'BAD_REQUEST');
  t.fails(add({ tokens: [] }), 'BAD_REQUEST');
  t.fails(add({ tokens: ['short'] }), 'BAD_REQUEST');
  t.fails(add({ tokens: [tok(1), tok(1)] }), 'BAD_REQUEST');
  t.fails(add({ expiresAt: '2026-02-30' }), 'BAD_REQUEST');
  t.fails(add({ expiresAt: '2026-12-22 09:00' }), 'BAD_REQUEST');
  t.fails(add({ classId: 'NOPE' }), 'NOT_FOUND');
  assert.equal(t.sheets.attendance.length, 1);
  assert.equal(t.add('CSE101-02', 'OK', [tok(1), tok(2)]).expiresAt, '2026-12-24 23:59:59');
  const more = t.add('CSE101-02', 'EXCUSED', [tok(3)], '2026-12-30 9:05');
  assert.equal(more.expiresAt, '2026-12-30 09:05:00');
  t.fails(add({ tokens: [tok(4), tok(1)] }), 'BAD_REQUEST');
  assert.equal(t.sheets.attendance.length, 4);
});

test('bad requests and Sheet mistakes give safe errors', () => {
  const t = setup();
  t.fails(t.post('not json'), 'BAD_REQUEST');
  t.fails(t.post('null'), 'BAD_REQUEST');
  t.fails(t.call('constructor'), 'BAD_REQUEST');
  t.sheets.class[1][3] = '20/12/2026';
  t.fails(t.admin('getCourseRecord', { courseId: 'CSE101' }), 'SHEET_ERROR');
  delete t.sheets.attendance;
  t.fails(t.call('getToken', { token: tok(1) }), 'SHEET_ERROR');
});

test('cells that Sheets converted to dates are still understood', () => {
  const t = setup();
  t.sheets.class[2][3] = new Date('2026-12-22T00:00:00Z');
  assert.equal(t.data(t.admin('getClass', { classId: 'CSE101-02' })).class.date, '2026-12-22');
});

test('courses, students, enrollments and classes can be added', () => {
  const t = setup();
  t.data(t.admin('addCourse', { id: 'c1', name: ' Physics ' }));
  assert.deepEqual(t.sheets.course.at(-1), ['c1', 'Physics', '']);
  t.data(t.admin('addStudent', { id: '000000005', name: 'New' }));
  assert.deepEqual(
    t.data(t.admin('addEnrollment', { courseId: 'c1', studentIds: ['000000005', '000000005'] })),
    { added: ['000000005'], alreadyEnrolled: [] });
  assert.deepEqual(
    t.data(t.admin('addEnrollment', { courseId: 'c1', studentIds: ['000000005', '001234001'] })),
    { added: ['001234001'], alreadyEnrolled: ['000000005'] });
  t.data(t.admin('addClass', { id: 'k1', name: 'Motion', courseId: 'c1', date: '2026-12-21' }));
  const record = t.data(t.admin('getCourseRecord', { courseId: 'c1' }));
  assert.deepEqual(record.students.map((s) => [s.id, s.statuses]),
    [['000000005', ['absent']], ['001234001', ['absent']]]);
});

test('addStudents adds everyone or nobody, and a repeated request changes nothing', () => {
  const t = setup();
  const add = (...rows) => t.admin('addStudents', { students: rows.map(([id, name]) => ({ id, name })) });
  const before = t.sheets.student.length;
  t.data(add(['000000005', 'New'], ['000000006', ' Newer '], ['001234001', 'Example']));
  t.data(add(['000000005', 'New'], ['000000006', 'Newer']));
  assert.deepEqual(t.sheets.student.slice(before), [['000000005', 'New'], ['000000006', 'Newer']]);
  t.fails(add(['000000007', 'Fine'], ['001234001', 'Someone else']), 'DUPLICATE');
  t.fails(add(['000000007', 'Fine'], ['000000008', '']), 'BAD_REQUEST');
  t.fails(add(), 'BAD_REQUEST');
  assert.equal(t.sheets.student.length, before + 2);
});

test('a student can be renamed, unless someone else renamed them first', () => {
  const t = setup();
  const rename = (was, name) => t.admin('renameStudent', { studentId: '001234001', was, name });
  t.data(rename('Example', ' Better '));
  t.data(rename('Example', 'Better'));
  assert.deepEqual(t.sheets.student[1], ['001234001', 'Better']);
  t.fails(rename('Example', 'Other'), 'CONFLICT');
  t.fails(rename('Better', ' '), 'BAD_REQUEST');
  t.fails(t.admin('renameStudent', { studentId: 'nope', was: '', name: 'X' }), 'NOT_FOUND');
  assert.deepEqual(t.sheets.student[1], ['001234001', 'Better']);
});

test('removing a student deletes only their rows, and only if nothing changed', () => {
  const t = setup();
  t.add('CSE101-02', 'OK', [tok(1), tok(2), tok(3)]);
  t.data(t.call('claim', { token: tok(1), studentId: '001234001' }));
  t.data(t.call('claim', { token: tok(2), studentId: '001234002' }));
  assert.deepEqual(t.data(t.admin('getStudent', { studentId: '001234001' })), {
    id: '001234001', name: 'Example', courses: ['Introduction to Programming', 'Calculus I'], records: 1,
  });
  const before = structuredClone(t.sheets);
  t.fails(t.admin('removeStudent', { studentId: '001234001', records: 0 }), 'CONFLICT');
  assert.deepEqual(t.sheets, before);
  for (let i = 0; i < 2; i += 1) {
    t.data(t.admin('removeStudent', { studentId: '001234001', records: 1 }));
    for (const [table, column] of [['student', 0], ['enrollment', 0], ['attendance', 4]]) {
      assert.deepEqual(t.sheets[table], before[table].filter((row) => row[column] !== '001234001'));
    }
  }
});

test('bad additions are rejected and write nothing', () => {
  const t = setup();
  const before = JSON.stringify(t.sheets);
  t.fails(t.admin('addCourse', { id: 'CSE101', name: 'Again' }), 'DUPLICATE');
  t.fails(t.admin('addCourse', { id: 'c1', name: ' ' }), 'BAD_REQUEST');
  t.fails(t.admin('addStudent', { id: '001234001', name: 'Again' }), 'DUPLICATE');
  t.fails(t.admin('addEnrollment', { courseId: 'CSE101', studentIds: ['210045004', 'x'] }), 'NOT_FOUND');
  t.fails(t.admin('addEnrollment', { courseId: 'x', studentIds: ['210045004'] }), 'NOT_FOUND');
  t.fails(t.admin('addEnrollment', { courseId: 'CSE101', studentIds: [] }), 'BAD_REQUEST');
  const cls = { id: 'k1', name: 'Motion', courseId: 'CSE101', date: '2026-12-21' };
  t.fails(t.admin('addClass', { ...cls, date: '2026-02-30' }), 'BAD_REQUEST');
  t.fails(t.admin('addClass', { ...cls, date: '2026-12-21 10:00' }), 'BAD_REQUEST');
  t.fails(t.admin('addClass', { ...cls, courseId: 'x' }), 'NOT_FOUND');
  t.fails(t.admin('addClass', { ...cls, id: 'CSE101-01' }), 'DUPLICATE');
  for (const action of ['addCourse', 'addStudent', 'addEnrollment', 'addClass', 'addAttendance']) {
    t.fails(t.call(action, cls), 'UNAUTHORIZED');
  }
  assert.equal(JSON.stringify(t.sheets), before);
});

test('addAttendance records a claimed token, even for a past class', () => {
  const t = setup();
  const add = (params) => t.admin('addAttendance',
    { classId: 'CSE101-01', studentId: '001234001', type: 'EXCUSED', token: tok(1), ...params });
  t.fails(add({ studentId: '210045004' }), 'NOT_ENROLLED');
  t.fails(add({ type: 'ABSENT' }), 'BAD_REQUEST');
  t.fails(add({ token: 'short' }), 'BAD_REQUEST');
  t.fails(add({ classId: 'x' }), 'NOT_FOUND');
  assert.equal(t.sheets.attendance.length, 1);
  t.data(add());
  assert.equal(t.data(t.call('getRecord', { token: tok(1) })).student.statuses[0], 'excused');
  t.fails(t.call('claim', { token: tok(1), studentId: '001234002' }), 'ALREADY_CLAIMED');
  t.fails(add({ token: tok(2) }), 'STUDENT_HAS_CLAIM');
  t.fails(add({ studentId: '001234002' }), 'BAD_REQUEST');
  t.sheets.attendance[1][4] = '';
  t.fails(t.call('claim', { token: tok(1), studentId: '001234002' }), 'EXPIRED');
});

test('old headings still work, and setupSheet changes them to Title Case', () => {
  const t = setup();
  const expected = structuredClone(t.sheets);
  t.sheets.course[0] = ['id', 'name', 'description'];
  t.sheets.enrollment[0] = ['studentId', 'courseId'];
  t.sheets.attendance[0] = ['token', 'classId', 'type', 'expiresAt', 'studentId', 'claimedAt'];
  assert.equal(t.data(t.admin('getCourseRecord', { courseId: 'CSE101' })).students.length, 3);
  t.setupSheet();
  assert.equal(JSON.stringify(t.sheets), JSON.stringify(expected));
});

test('setupSheet prepares a blank Sheet, and keeps existing data', () => {
  const t = setup();
  const examples = structuredClone(t.sheets);
  for (const name of Object.keys(t.sheets)) delete t.sheets[name];
  t.sheets.Sheet1 = [];
  t.sheets.Notes = [['mine']];
  t.setupSheet();
  assert.deepEqual(Object.keys(t.sheets), ['Notes', ...Object.keys(examples)]);
  for (const name of Object.keys(examples)) {
    assert.deepEqual(Array.from(t.sheets[name][0]), examples[name][0]);
    assert.equal(t.sheets[name].length, 1);
  }
  t.data(t.admin('addCourse', { id: 'c1', name: 'Physics' }));
  t.sheets.Empty = [];
  const before = JSON.stringify(t.sheets);
  t.setupSheet();
  assert.equal(JSON.stringify(t.sheets), before);
});

test('a claim made while waiting for the lock is noticed', () => {
  for (const [row, code] of [[1, 'ALREADY_CLAIMED'], [2, 'STUDENT_HAS_CLAIM']]) {
    const t = setup();
    t.add('CSE101-02', 'OK', [tok(1), tok(2)]);
    const winner = row === 1 ? '001234002' : '001234001';
    t.lock.beforeLock = () => { t.sheets.attendance[row][4] = winner; };
    t.fails(t.call('claim', { token: tok(1), studentId: '001234001' }), code);
    assert.equal(t.sheets.attendance.filter((r) => r[4] === winner).length, 1);
  }
});

test('repeating a successful claim succeeds without changing it', () => {
  const t = setup();
  t.add('CSE101-02', 'OK', [tok(1)]);
  const first = t.data(t.call('claim', { token: tok(1), studentId: '001234001' }));
  t.clock.now = '2026-12-24T10:00:00Z';
  assert.deepEqual(t.data(t.call('claim', { token: tok(1), studentId: '001234001' })), first);
  assert.equal(t.sheets.attendance[1][5], '2026-12-22 10:00:00');
});
