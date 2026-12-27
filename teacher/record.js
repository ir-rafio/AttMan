const TYPES = ['OK', 'LATE', 'EXCUSED'];

let saved = null;
let classes = [];
let students = [];
let cells = new Map();
let unsaved = 0;
let saving = false;

const cellKey = (studentId, classId) => `${studentId}\n${classId}`;
const typeIn = (map, key) => map.get(key) ?? '';
const savedClass = (id) => saved.classes.find((cls) => cls.id === id);
const isEnrolled = (id) => saved.students.some((student) => student.id === id);
const isCellEdited = (key) => typeIn(cells, key) !== typeIn(saved.cells, key);
const openClasses = () => classes.filter((cls) => !cls.gone);
const openStudents = () => students.filter((student) => !student.gone);
const capitalise = (text) => (text === 'OK' ? text : text[0].toUpperCase() + text.slice(1).toLowerCase());
const byDate = (a, b) => (a.date + a.id < b.date + b.id ? -1 : 1);
const byStudentId = (a, b) => (a.id < b.id ? -1 : 1);

function dayName(date) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', timeZone: 'UTC',
  });
}

function emptyStatus(cls) {
  if (cls.date < saved.today) return 'absent';
  return cls.date === saved.today ? 'pending' : 'upcoming';
}

function describeType(type, cls) {
  return capitalise(type || emptyStatus(cls));
}

function readRecord(record) {
  const map = new Map();
  for (const student of record.students) {
    student.statuses.forEach((status, i) => {
      const type = status.toUpperCase();
      if (TYPES.includes(type)) map.set(cellKey(student.id, record.classes[i].id), type);
    });
  }
  return {
    course: record.course,
    today: record.today,
    classes: record.classes,
    students: record.students.map(({ id, name }) => ({ id, name })),
    cells: map,
  };
}

function startFrom(snapshot) {
  saved = snapshot;
  classes = saved.classes.map((cls) => ({ ...cls }));
  students = saved.students.map((student) => ({ ...student }));
  cells = new Map(saved.cells);
}

function claimsIn(classId) {
  return saved.students.filter((student) => saved.cells.has(cellKey(student.id, classId))).length;
}

function getEdits() {
  const marks = [];
  for (const student of openStudents()) {
    for (const cls of openClasses()) {
      const key = cellKey(student.id, cls.id);
      if (isCellEdited(key)) {
        marks.push({
          studentId: student.id, classId: cls.id, was: typeIn(saved.cells, key), type: typeIn(cells, key),
        });
      }
    }
  }
  const isChanged = ({ id, name, date }) => {
    const was = savedClass(id);
    return was && (was.name !== name || was.date !== date);
  };
  return {
    students: students.filter((student) => !isEnrolled(student.id)),
    removedStudents: students.filter((student) => student.gone),
    addedClasses: classes.filter((cls) => !savedClass(cls.id)),
    changedClasses: openClasses().filter(isChanged).map((cls) => ({ ...cls, was: savedClass(cls.id) })),
    removedClasses: classes.filter((cls) => cls.gone).map((cls) => ({ id: cls.id, claims: claimsIn(cls.id) })),
    marks,
  };
}

function countEdits(edits) {
  return Object.values(edits).reduce((sum, list) => sum + list.length, 0);
}

function markOk(key) {
  if (!typeIn(cells, key)) cells.set(key, 'OK');
}

function resetCell(key) {
  cells.set(key, typeIn(saved.cells, key));
}
