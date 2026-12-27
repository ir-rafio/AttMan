// Times are compared as strings, so they must all look like "yyyy-MM-dd HH:mm:ss".

const TABLES = {
  course: ['id', 'name', 'description'],
  student: ['id', 'name'],
  enrollment: ['studentId', 'courseId'],
  class: ['id', 'name', 'courseId', 'date'],
  attendance: ['token', 'classId', 'type', 'expiresAt', 'studentId', 'claimedAt'],
};
const SAVE_LISTS = [
  'studentIds', 'removedStudentIds', 'addedClasses', 'changedClasses', 'removedClasses', 'marks',
];
const TOKEN_TYPES = ['OK', 'LATE', 'EXCUSED'];
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;
const MAX_TOKENS_PER_REQUEST = 500;
const DEFAULT_EXPIRY_DAYS = 2;
const MIN_ADMIN_KEY_LENGTH = 20;
const LOCK_WAIT_MS = 20000;
const CLAIM_LOCK_WAIT_MS = 5000;

const PUBLIC_ACTIONS = {
  getToken: (request) => getToken(request.token),
  claim: (request) => claim(request.token, request.studentId),
  getRecord: (request) => getRecord(request.token),
};
const ADMIN_ACTIONS = {
  addCourse: (request) => addCourse(request.id, request.name, request.description),
  addStudent: (request) => addStudent(request.id, request.name),
  addStudents: (request) => addStudents(request.students),
  addEnrollment: (request) => addEnrollment(request.courseId, request.studentIds),
  addClass: (request) => addClass(request.id, request.name, request.courseId, request.date),
  addAttendance: (request) =>
    addAttendance(request.classId, request.studentId, request.type, request.token),
  getClass: (request) => getClass(request.classId),
  listCourses: () => listCourses(),
  listStudents: () => listStudents(),
  getStudent: (request) => getStudent(request.studentId),
  renameStudent: (request) => renameStudent(request.studentId, request.was, request.name),
  removeStudent: (request) => removeStudent(request.studentId, request.records),
  saveCourse: (request) => saveCourse(request),
  addSlips: (request) => addSlips(request.classId, request.expiresAt, request.slips),
  getSlips: (request) => getSlips(request.classId),
  addTokens: (request) =>
    addTokens(request.classId, request.type, request.expiresAt, request.tokens),
  getCourseRecord: (request) => getCourseRecord(request.courseId),
};

class ApiError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function setupSheet() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  withLock(() => {
    const names = Object.keys(TABLES);
    const isNew = !names.some((name) => spreadsheet.getSheetByName(name));
    const originalSheets = spreadsheet.getSheets();
    names.forEach((name) => {
      const headers = TABLES[name];
      const sheet = spreadsheet.getSheetByName(name)
        || spreadsheet.insertSheet(name, spreadsheet.getSheets().length);
      sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns()).setNumberFormat('@');
      if (sheet.getLastRow() === 0) {
        sheet.getRange(1, 1, 1, headers.length).setValues([headers.map(headingOf)]);
      }
      sheet.setFrozenRows(1);
      readTable(name);
      writeCells(name, 1, Object.fromEntries(headers.map((column) => [column, headingOf(column)])));
    });
    if (isNew) {
      originalSheets
        .filter((sheet) => sheet.getLastRow() === 0)
        .forEach((sheet) => spreadsheet.deleteSheet(sheet));
    }
  });
  console.log(`The Sheet is ready. Time zone: ${spreadsheet.getSpreadsheetTimeZone()}`);
}

function doGet() {
  return jsonResponse({ ok: true, data: 'Attendance web app is running. Use POST.' });
}

function doPost(e) {
  try {
    return jsonResponse({ ok: true, data: handleRequest(parseRequest(e)) });
  } catch (error) {
    if (error instanceof ApiError) {
      return jsonResponse({ ok: false, error: { code: error.code, message: error.message } });
    }
    console.error(error);
    return jsonResponse({
      ok: false,
      error: { code: 'SERVER_ERROR', message: 'Something went wrong. Please try again.' },
    });
  }
}

function parseRequest(e) {
  try {
    const request = JSON.parse(e.postData.contents);
    if (request && typeof request === 'object') return request;
  } catch (error) {
    console.error(error);
  }
  throw new ApiError('BAD_REQUEST', 'The request is not valid.');
}

function handleRequest(request) {
  const action = String(request.action);
  if (Object.prototype.hasOwnProperty.call(PUBLIC_ACTIONS, action)) {
    return PUBLIC_ACTIONS[action](request);
  }
  if (Object.prototype.hasOwnProperty.call(ADMIN_ACTIONS, action)) {
    requireAdmin(request.adminKey);
    return ADMIN_ACTIONS[action](request);
  }
  throw new ApiError('BAD_REQUEST', 'Unknown action.');
}

function requireAdmin(key) {
  const expected = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
  if (!expected || expected.length < MIN_ADMIN_KEY_LENGTH) {
    throw new ApiError('CONFIG_ERROR',
      `Set ADMIN_KEY in Script Properties (at least ${MIN_ADMIN_KEY_LENGTH} characters).`);
  }
  if (key !== expected) throw new ApiError('UNAUTHORIZED', 'The admin key is not correct.');
}

function jsonResponse(body) {
  return ContentService.createTextOutput(JSON.stringify(body))
    .setMimeType(ContentService.MimeType.JSON);
}

function getToken(token) {
  const row = findToken(token);
  const info = describeClass(row.classId);
  const state = tokenState(row);
  const result = { state: state, type: tokenType(row), course: info.course, class: info.class };
  if (state === 'claimable') result.students = enrolledStudents(info.course.id);
  return result;
}

function claim(token, studentId) {
  const classId = findToken(token).classId;
  const id = requireEnrolled(classId, studentId);
  return withLock(() => {
    const rows = readTable('attendance');
    const row = findToken(token, rows);
    if (row.studentId === id) return { studentId: id, claimedAt: row.claimedAt };
    const state = tokenState(row);
    if (state === 'claimed') {
      throw new ApiError('ALREADY_CLAIMED', 'This token has already been claimed.');
    }
    if (state === 'expired') throw new ApiError('EXPIRED', 'This token has expired.');
    tokenType(row);
    requireNoClaim(rows, classId, id);
    const claimedAt = now();
    writeCells('attendance', row._row, { studentId: id, claimedAt: claimedAt });
    return { studentId: id, claimedAt: claimedAt };
  }, CLAIM_LOCK_WAIT_MS);
}

function requireEnrolled(classId, studentId) {
  const id = typeof studentId === 'string' ? studentId.trim() : '';
  const courseId = describeClass(classId).course.id;
  if (!id || !enrolledStudents(courseId).some((student) => student.id === id)) {
    throw new ApiError('NOT_ENROLLED', 'This student is not enrolled in the course.');
  }
  return id;
}

function requireNoClaim(tokenRows, classId, studentId) {
  if (tokenRows.some((row) => row.classId === classId && row.studentId === studentId)) {
    throw new ApiError('STUDENT_HAS_CLAIM',
      'Attendance has already been recorded for this student in this class.');
  }
}

function getRecord(token) {
  const row = findToken(token);
  if (!row.studentId) {
    throw new ApiError('NOT_CLAIMED', 'This token has not been claimed yet.');
  }
  const record = getCourseRecord(describeClass(row.classId).course.id);
  const student = record.students.find((entry) => entry.id === row.studentId);
  if (!student) {
    throw new ApiError('NOT_ENROLLED', 'This student is not enrolled in the course.');
  }
  return { course: record.course, classes: record.classes, student: student };
}

function requireText(value, label) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw new ApiError('BAD_REQUEST', `The ${label} is missing.`);
  return text;
}

function requireType(type) {
  if (TOKEN_TYPES.indexOf(type) === -1) {
    throw new ApiError('BAD_REQUEST', `Type must be one of: ${TOKEN_TYPES.join(', ')}.`);
  }
}

function requireTokenFormat(token) {
  if (typeof token !== 'string' || !TOKEN_PATTERN.test(token)) {
    throw new ApiError('BAD_REQUEST', 'Tokens must be 16 to 64 URL-safe characters.');
  }
}

function addWithId(table, row) {
  return withLock(() => {
    const existing = readTable(table).find((entry) => entry.id === row.id);
    if (!existing) appendRows(table, [row]);
    else if (!sameCells(table, existing, row)) throw duplicateId(table, row.id);
    return row;
  });
}

function sameCells(table, a, b) {
  return TABLES[table].every((column) => a[column] === b[column]);
}

function duplicateId(table, id) {
  return new ApiError('DUPLICATE', `The ${table} ID "${id}" is already in use.`);
}

function requireDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !parseDateTime(date)) {
    throw new ApiError('BAD_REQUEST', 'The date must look like 2026-01-31.');
  }
  return date;
}

function addCourse(id, name, description) {
  return addWithId('course', {
    id: requireText(id, 'course ID'),
    name: requireText(name, 'course name'),
    description: String(description || '').trim(),
  });
}

function addStudent(id, name) {
  return addWithId('student', {
    id: requireText(id, 'student ID'),
    name: requireText(name, 'student name'),
  });
}

function addStudents(list) {
  if (!Array.isArray(list) || list.length === 0) {
    throw new ApiError('BAD_REQUEST', 'The students are missing.');
  }
  const students = list.map((student) => ({
    id: requireText(student.id, 'student ID'),
    name: requireText(student.name, 'student name'),
  }));
  return withLock(() => {
    const known = new Map(readTable('student').map((row) => [row.id, row]));
    const added = [];
    students.forEach((student) => {
      const existing = known.get(student.id);
      if (existing && !sameCells('student', existing, student)) throw duplicateId('student', student.id);
      if (!existing) added.push(student);
      known.set(student.id, student);
    });
    if (added.length > 0) appendRows('student', added);
    return { students: students };
  });
}

function addClass(id, name, courseId, date) {
  requireDate(date);
  return addWithId('class', {
    id: requireText(id, 'class ID'),
    name: requireText(name, 'class name'),
    courseId: findCourse(courseId).id,
    date: date,
  });
}

function addEnrollment(courseId, studentIds) {
  if (!Array.isArray(studentIds) || studentIds.length === 0) {
    throw new ApiError('BAD_REQUEST', 'The student IDs are missing.');
  }
  const ids = Array.from(new Set(studentIds.map((id) => requireText(id, 'student ID'))));
  const course = findCourse(courseId);
  return withLock(() => {
    const known = new Set(readTable('student').map((row) => row.id));
    const unknown = ids.filter((id) => !known.has(id));
    if (unknown.length > 0) {
      throw new ApiError('NOT_FOUND', `No such student: ${unknown.join(', ')}. Nobody was enrolled.`);
    }
    const enrolled = new Set(readTable('enrollment')
      .filter((row) => row.courseId === course.id)
      .map((row) => row.studentId));
    const added = ids.filter((id) => !enrolled.has(id));
    if (added.length > 0) {
      appendRows('enrollment', added.map((id) => ({ studentId: id, courseId: course.id })));
    }
    return { added: added, alreadyEnrolled: ids.filter((id) => enrolled.has(id)) };
  });
}

function addAttendance(classId, studentId, type, token) {
  requireType(type);
  requireTokenFormat(token);
  const id = requireEnrolled(classId, studentId);
  return withLock(() => {
    const rows = readTable('attendance');
    requireNoClaim(rows, classId, id);
    if (rows.some((row) => row.token === token)) {
      throw new ApiError('BAD_REQUEST', 'A token is duplicated.');
    }
    const time = now();
    appendRows('attendance', [{
      token: token, classId: classId, type: type, expiresAt: time, studentId: id, claimedAt: time,
    }]);
    return { studentId: id, claimedAt: time };
  });
}

function getClass(classId) {
  return describeClass(classId);
}

function addTokens(classId, type, expiresAt, tokens) {
  const list = Array.isArray(tokens) ? tokens : [];
  return addSlips(classId, expiresAt, list.map((token) => ({ token: token, type: type })));
}

function readExpiry(expiresAt, classDate) {
  const lastDay = new Date(`${classDate}T00:00:00Z`);
  lastDay.setUTCDate(lastDay.getUTCDate() + DEFAULT_EXPIRY_DAYS);
  const expiry = parseDateTime(expiresAt || lastDay.toISOString().slice(0, 10));
  if (!expiry) {
    throw new ApiError('BAD_REQUEST', 'Expiry must look like 2026-01-31 or 2026-01-31 17:00.');
  }
  if (expiry <= now()) {
    throw new ApiError('BAD_REQUEST', `The expiry time (${expiry}) has already passed.`);
  }
  return expiry;
}

function addSlips(classId, expiresAt, slips) {
  if (!Array.isArray(slips) || slips.length < 1 || slips.length > MAX_TOKENS_PER_REQUEST) {
    throw new ApiError('BAD_REQUEST', `Send 1 to ${MAX_TOKENS_PER_REQUEST} tokens at a time.`);
  }
  slips.forEach((slip) => {
    requireType(slip.type);
    requireTokenFormat(slip.token);
  });
  const info = describeClass(classId);
  const expiry = readExpiry(expiresAt, info.class.date);

  return withLock(() => {
    const existing = new Map(readTable('attendance').map((row) => [row.token, row]));
    const isRepeat = slips.every((slip) => {
      const row = existing.get(slip.token);
      return row && row.classId === info.class.id && row.type === slip.type;
    });
    if (isRepeat) return { expiresAt: existing.get(slips[0].token).expiresAt };
    const used = new Set(existing.keys());
    slips.forEach((slip) => {
      if (used.has(slip.token)) throw new ApiError('BAD_REQUEST', 'A token is duplicated.');
      used.add(slip.token);
    });
    const rows = slips.map((slip) => ({
      token: slip.token,
      classId: info.class.id,
      type: slip.type,
      expiresAt: expiry,
      studentId: '',
      claimedAt: '',
    }));
    appendRows('attendance', rows);
    return { expiresAt: expiry };
  });
}

function getSlips(classId) {
  const id = describeClass(classId).class.id;
  const printed = readTable('attendance').filter((row) =>
    row.classId === id && !(row.studentId && row.expiresAt === row.claimedAt));
  const claimed = printed.some((row) => row.studentId);
  const slips = claimed ? [] : printed
    .filter((row) => tokenState(row) === 'claimable')
    .map((row) => ({ token: row.token, type: tokenType(row) }));
  return { claimed: claimed, slips: slips };
}

function listStudents() {
  return { students: readTable('student').map((row) => ({ id: row.id, name: row.name })) };
}

function rowsOfStudent(table, studentId) {
  return readTable(table).filter((row) => row.studentId === studentId);
}

function getStudent(studentId) {
  const row = readTable('student').find((entry) => entry.id === studentId);
  if (!row) throw new ApiError('NOT_FOUND', 'The student was not found.');
  const courseIds = new Set(rowsOfStudent('enrollment', row.id).map((entry) => entry.courseId));
  return {
    id: row.id,
    name: row.name,
    courses: readTable('course').filter((course) => courseIds.has(course.id))
      .map((course) => course.name),
    records: rowsOfStudent('attendance', row.id).length,
  };
}

function renameStudent(studentId, was, name) {
  const wanted = requireText(name, 'student name');
  return withLock(() => {
    const row = readTable('student').find((entry) => entry.id === studentId);
    if (!row) throw new ApiError('NOT_FOUND', 'The student was not found.');
    if (row.name !== wanted) {
      if (row.name !== was) throw conflict();
      writeCells('student', row._row, { name: wanted });
    }
    return { id: row.id, name: wanted };
  });
}

function removeStudent(studentId, records) {
  const id = requireText(studentId, 'student ID');
  return withLock(() => {
    const students = readTable('student').filter((row) => row.id === id);
    if (students.length > 0) {
      const attendance = rowsOfStudent('attendance', id);
      if (attendance.length !== records) throw conflict();
      deleteRows('attendance', attendance.map((row) => row._row));
      deleteRows('enrollment', rowsOfStudent('enrollment', id).map((row) => row._row));
      deleteRows('student', students.map((row) => row._row));
    }
    return { id: id };
  });
}

function saveCourse(request) {
  const course = findCourse(request.courseId);
  SAVE_LISTS.forEach((name) => {
    if (!Array.isArray(request[name])) {
      throw new ApiError('BAD_REQUEST', `The list "${name}" is missing.`);
    }
  });
  withLock(() => applySave(planSave(course.id, request)));
  return getCourseRecord(course.id);
}

function planSave(courseId, request) {
  const state = readSaveState(courseId);
  planRemovedClasses(state, request.removedClasses);
  planRemovedStudents(state, request.removedStudentIds);
  planEnrolledStudents(state, request.studentIds);
  planChangedClasses(state, request.changedClasses);
  planAddedClasses(state, request.addedClasses);
  planMarks(state, request.marks);
  return state.plan;
}

function readSaveState(courseId) {
  const attendance = readTable('attendance');
  const classRows = readTable('class');
  const courseClasses = classRows.filter((row) => row.courseId === courseId);
  const enrollments = readTable('enrollment').filter((row) => row.courseId === courseId);
  return {
    courseId: courseId,
    attendance: attendance,
    claims: claimsByCell(attendance),
    classRows: classRows,
    courseClasses: courseClasses,
    openClassIds: new Set(courseClasses.map((row) => row.id)),
    enrollments: enrollments,
    enrolledIds: new Set(enrollments.map((row) => row.studentId)),
    knownIds: new Set(readTable('student').map((row) => row.id)),
    plan: {
      updates: [],
      deletes: { class: [], attendance: [], enrollment: [] },
      appends: { enrollment: [], class: [], attendance: [] },
    },
  };
}

function planRemovedClasses(state, removedClasses) {
  removedClasses.forEach((cls) => {
    const row = state.courseClasses.find((entry) => entry.id === cls.id);
    if (!row) return;
    const count = Array.from(state.enrolledIds).filter((studentId) =>
      state.knownIds.has(studentId) && state.claims.has(cellKey(studentId, row.id))).length;
    if (count !== cls.claims) throw conflict();
    state.openClassIds.delete(row.id);
    state.plan.deletes.class.push(row._row);
    state.attendance.filter((entry) => entry.classId === row.id)
      .forEach((entry) => state.plan.deletes.attendance.push(entry._row));
  });
}

function planRemovedStudents(state, removedStudentIds) {
  state.enrollments.filter((row) => removedStudentIds.includes(row.studentId)).forEach((row) => {
    state.plan.deletes.enrollment.push(row._row);
    state.enrolledIds.delete(row.studentId);
  });
}

function planEnrolledStudents(state, studentIds) {
  studentIds.forEach((studentId) => {
    if (!state.knownIds.has(studentId)) throw new ApiError('NOT_FOUND', `No such student: ${studentId}.`);
    if (state.enrolledIds.has(studentId)) return;
    state.plan.appends.enrollment.push({ studentId: studentId, courseId: state.courseId });
    state.enrolledIds.add(studentId);
  });
}

function planChangedClasses(state, changedClasses) {
  changedClasses.forEach((cls) => {
    const row = state.courseClasses.find((entry) => entry.id === cls.id);
    const wanted = { name: requireText(cls.name, 'class name'), date: requireDate(cls.date) };
    if (!row) throw conflict();
    if (row.name === wanted.name && row.date === wanted.date) return;
    if (row.name !== cls.was.name || row.date !== cls.was.date) throw conflict();
    state.plan.updates.push({ table: 'class', row: row._row, cells: wanted });
  });
}

function planAddedClasses(state, addedClasses) {
  const rowsById = new Map(state.classRows.map((row) => [row.id, row]));
  addedClasses.forEach((cls) => {
    const row = {
      id: requireText(cls.id, 'class ID'),
      name: requireText(cls.name, 'class name'),
      courseId: state.courseId,
      date: requireDate(cls.date),
    };
    const existing = rowsById.get(row.id);
    if (existing && !sameCells('class', existing, row)) throw duplicateId('class', row.id);
    if (!existing) state.plan.appends.class.push(row);
    rowsById.set(row.id, row);
    state.openClassIds.add(row.id);
  });
}

function planMarks(state, marks) {
  const time = now();
  const usedTokens = new Set(state.attendance.map((row) => row.token));
  const markedCells = new Set();
  marks.forEach((mark) => {
    if (mark.type !== '') requireType(mark.type);
    const key = cellKey(mark.studentId, mark.classId);
    if (markedCells.has(key)) throw new ApiError('BAD_REQUEST', 'A cell is changed twice.');
    markedCells.add(key);
    if (!state.openClassIds.has(mark.classId) || !state.enrolledIds.has(mark.studentId)) throw conflict();
    const rows = state.claims.get(key) || [];
    const current = rows.length > 0 ? tokenType(rows[0]) : '';
    if (current === mark.type) return;
    if (current !== mark.was) throw conflict();
    if (mark.type === '') {
      rows.forEach((row) => state.plan.deletes.attendance.push(row._row));
    } else if (rows.length > 0) {
      state.plan.updates.push({ table: 'attendance', row: rows[0]._row, cells: { type: mark.type } });
    } else {
      requireTokenFormat(mark.token);
      if (usedTokens.has(mark.token)) throw new ApiError('BAD_REQUEST', 'A token is duplicated.');
      usedTokens.add(mark.token);
      state.plan.appends.attendance.push({
        token: mark.token,
        classId: mark.classId,
        type: mark.type,
        expiresAt: time,
        studentId: mark.studentId,
        claimedAt: time,
      });
    }
  });
}

function applySave(plan) {
  plan.updates.forEach((update) => writeCells(update.table, update.row, update.cells));
  Object.keys(plan.deletes).forEach((name) => deleteRows(name, plan.deletes[name]));
  Object.keys(plan.appends).forEach((name) => {
    if (plan.appends[name].length > 0) appendRows(name, plan.appends[name]);
  });
}

function conflict() {
  return new ApiError('CONFLICT', 'The Sheet changed while you were editing. Nothing was saved.');
}

function cellKey(studentId, classId) {
  return JSON.stringify([studentId, classId]);
}

function claimsByCell(rows) {
  const claims = new Map();
  rows.filter((row) => row.studentId).forEach((row) => {
    const key = cellKey(row.studentId, row.classId);
    claims.set(key, (claims.get(key) || []).concat(row));
  });
  claims.forEach((list) => {
    list.sort((a, b) => compare(a.claimedAt || '9999', b.claimedAt || '9999'));
  });
  return claims;
}

function listCourses() {
  const today = now().slice(0, 10);
  const studentRows = readTable('student');
  const studentIds = new Set(studentRows.map((row) => row.id));
  const enrollments = readTable('enrollment').filter((row) => studentIds.has(row.studentId));
  const classRows = readTable('class');
  const courses = readTable('course').map((course) => {
    const enrolled = enrollments.filter((row) => row.courseId === course.id);
    const dates = classRows.filter((row) => row.courseId === course.id)
      .map((row) => classInfo(row).date);
    return {
      id: course.id,
      name: course.name,
      description: course.description,
      students: new Set(enrolled.map((row) => row.studentId)).size,
      classes: dates.length,
      nextDate: dates.filter((date) => date >= today).sort()[0] || '',
    };
  });
  const courseIds = new Set(courses.map((course) => course.id));
  const joined = new Map(studentRows.map((row) => [row.id, new Set()]));
  enrollments.filter((row) => courseIds.has(row.courseId))
    .forEach((row) => joined.get(row.studentId).add(row.courseId));
  const students = studentRows
    .map((row) => ({ id: row.id, name: row.name, courses: joined.get(row.id).size }))
    .sort((a, b) => compare(a.id, b.id));
  return { today: today, courses: courses, students: students };
}

function getCourseRecord(courseId) {
  const course = findCourse(courseId);
  const today = now().slice(0, 10);
  const classes = readTable('class')
    .filter((row) => row.courseId === course.id)
    .map(classInfo)
    .sort((a, b) => compare(a.date, b.date) || compare(a.id, b.id));

  const claims = claimsByCell(readTable('attendance'));

  const students = enrolledStudents(course.id).map((student) => {
    const counts = { ok: 0, late: 0, excused: 0, absent: 0 };
    const statuses = classes.map((cls) => {
      const found = claims.get(cellKey(student.id, cls.id));
      let status;
      if (found) status = tokenType(found[0]).toLowerCase();
      else if (cls.date < today) status = 'absent';
      else if (cls.date === today) status = 'pending';
      else status = 'upcoming';
      if (status in counts) counts[status] += 1;
      return status;
    });
    return { id: student.id, name: student.name, statuses: statuses, counts: counts };
  });
  return { today: today, course: course, classes: classes, students: students };
}

function findToken(token, rows = readTable('attendance')) {
  const row = typeof token === 'string' && TOKEN_PATTERN.test(token)
    ? rows.find((entry) => entry.token === token)
    : undefined;
  if (!row) throw new ApiError('INVALID_TOKEN', 'This token is not valid.');
  return row;
}

function tokenState(row) {
  if (row.studentId) return 'claimed';
  const expiry = parseDateTime(row.expiresAt);
  if (!expiry) throw sheetError(`attendance row ${row._row} has an invalid expiresAt`);
  return expiry <= now() ? 'expired' : 'claimable';
}

function tokenType(row) {
  const type = row.type.toUpperCase();
  if (TOKEN_TYPES.indexOf(type) === -1) {
    throw sheetError(`attendance row ${row._row} has an invalid type`);
  }
  return type;
}

function findCourse(courseId) {
  const row = readTable('course').find((entry) => entry.id === courseId);
  if (!row) throw new ApiError('NOT_FOUND', 'The course was not found.');
  return { id: row.id, name: row.name, description: row.description };
}

function describeClass(classId) {
  const row = readTable('class').find((entry) => entry.id === classId);
  if (!row) throw new ApiError('NOT_FOUND', 'The class was not found.');
  return { course: findCourse(row.courseId), class: classInfo(row) };
}

function classInfo(row) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date)) {
    throw sheetError(`class row ${row._row} needs a date like 2026-01-31`);
  }
  return { id: row.id, name: row.name, date: row.date };
}

function enrolledStudents(courseId) {
  const ids = new Set(readTable('enrollment')
    .filter((row) => row.courseId === courseId)
    .map((row) => row.studentId));
  return readTable('student')
    .filter((row) => ids.has(row.id))
    .map((row) => ({ id: row.id, name: row.name }))
    .sort((a, b) => compare(a.id, b.id));
}

const layouts = {};

function getSheet(name) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) throw sheetError(`the "${name}" tab is missing`);
  return sheet;
}

function headingOf(column) {
  const words = column.replace(/([A-Z])/g, ' $1');
  return (words[0].toUpperCase() + words.slice(1)).replace(/\bId\b/, 'ID');
}

function columnsOf(name, headers) {
  const found = headers.map((header) => header.replace(/\s/g, '').toLowerCase());
  const columns = {};
  TABLES[name].forEach((column) => {
    const index = found.indexOf(column.toLowerCase());
    if (index === -1) throw sheetError(`the "${name}" tab has no "${headingOf(column)}" column`);
    columns[column] = index;
  });
  return columns;
}

function readTable(name) {
  const range = getSheet(name).getDataRange();
  const values = range.getValues();
  const shown = range.getDisplayValues();
  const columns = columnsOf(name, shown[0].map((header) => header.trim()));
  layouts[name] = { width: shown[0].length, columns: columns };
  const rows = [];
  for (let i = 1; i < shown.length; i += 1) {
    const row = { _row: i + 1 };
    let empty = true;
    TABLES[name].forEach((column) => {
      const value = values[i][columns[column]];
      row[column] = Object.prototype.toString.call(value) === '[object Date]'
        ? formatTime(value, column === 'date' ? 'yyyy-MM-dd' : 'yyyy-MM-dd HH:mm:ss')
        : shown[i][columns[column]].trim();
      if (row[column]) empty = false;
    });
    if (!empty) rows.push(row);
  }
  return rows;
}

function writeCells(name, rowNumber, cells) {
  const sheet = getSheet(name);
  const columns = layouts[name].columns;
  Object.keys(cells).forEach((column) => {
    sheet.getRange(rowNumber, columns[column] + 1, 1, 1)
      .setNumberFormat('@')
      .setValues([[cells[column]]]);
  });
}

function appendRows(name, rows) {
  const sheet = getSheet(name);
  const layout = layouts[name];
  const values = rows.map((row) => {
    const cells = new Array(layout.width).fill('');
    TABLES[name].forEach((column) => { cells[layout.columns[column]] = row[column]; });
    return cells;
  });
  const first = sheet.getLastRow() + 1;
  const missing = first + rows.length - 1 - sheet.getMaxRows();
  if (missing > 0) sheet.insertRowsAfter(sheet.getMaxRows(), missing);
  sheet.getRange(first, 1, rows.length, layout.width).setNumberFormat('@').setValues(values);
}

function deleteRows(name, rowNumbers) {
  if (rowNumbers.length === 0) return;
  const sheet = getSheet(name);
  sheet.insertRowsAfter(sheet.getMaxRows(), rowNumbers.length);
  const sorted = rowNumbers.slice().sort((a, b) => b - a);
  let last = sorted[0];
  sorted.forEach((row, i) => {
    if (sorted[i + 1] === row - 1) return;
    sheet.deleteRows(row, last - row + 1);
    last = sorted[i + 1];
  });
}

function withLock(work, waitMs = LOCK_WAIT_MS) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(waitMs)) {
    throw new ApiError('BUSY', 'Too many people are submitting. Please try again.');
  }
  try {
    const result = work();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

function sheetError(detail) {
  console.error(`Problem in the Sheet: ${detail}.`);
  return new ApiError('SHEET_ERROR',
    'There is a problem in the attendance sheet. Please tell your teacher.');
}

function now() {
  return formatTime(new Date(), 'yyyy-MM-dd HH:mm:ss');
}

function formatTime(date, pattern) {
  const timeZone = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  return Utilities.formatDate(date, timeZone, pattern);
}

function parseDateTime(text) {
  const match = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
    .exec(String(text).trim());
  if (!match) return null;
  const day = new Date(`${match[1]}T00:00:00Z`);
  if (isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== match[1]) return null;
  if (match[2] === undefined) return `${match[1]} 23:59:59`;
  if (Number(match[2]) > 23 || Number(match[3]) > 59 || Number(match[4] || 0) > 59) return null;
  return `${match[1]} ${match[2].padStart(2, '0')}:${match[3]}:${match[4] || '00'}`;
}

function compare(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
