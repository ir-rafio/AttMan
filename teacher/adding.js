let newCourseId = '';

function openCourseBox() {
  byId('course-form').reset();
  byId('course-status').textContent = '';
  newCourseId = randomString(ID_LENGTH);
  byId('course-box').showModal();
}

async function addCourse(event) {
  event.preventDefault();
  const name = byId('course-name').value.trim();
  if (!name) return;
  const box = byId('course-box');
  setBusy(box, true);
  try {
    await withLoading('Adding…', (onRetry) => callAdmin('addCourse', {
      id: newCourseId, name, description: byId('course-about').value.trim(),
    }, onRetry));
    box.close();
    toast('Course added');
    location.hash = newCourseId;
  } catch (error) {
    byId('course-status').textContent = explain(error)[1];
  }
  setBusy(box, false);
}

function newClasses() {
  const name = byId('class-name').value.trim();
  const date = byId('class-date').value;
  const more = byId('class-more').valueAsNumber;
  if (!date || date < '2000' || !Number.isInteger(more) || more < 0 || more > 30) return [];
  return Array.from({ length: more + 1 }, (_, week) => {
    const day = addDays(date, 7 * week);
    return { name: week === 0 ? name : dayName(day), date: day };
  });
}

function summariseClasses() {
  const list = newClasses();
  byId('class-add').textContent = list.length > 1 ? `Add ${list.length} classes` : 'Add class';
  if (list.length < 2) {
    byId('class-summary').textContent = '';
    return;
  }
  const weekday = new Date(`${list[0].date}T00:00:00Z`)
    .toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
  byId('class-summary').textContent =
    `Every ${weekday}, ${formatShortDate(list[0].date)} to ${formatShortDate(list.at(-1).date)}`;
}

function openClassBox() {
  byId('class-form').reset();
  byId('class-date').value = saved.today;
  byId('class-more').value = 0;
  summariseClasses();
  byId('class-box').showModal();
}

function addClasses(event) {
  event.preventDefault();
  const list = newClasses();
  if (list.length === 0 || !list[0].name) return;
  const added = list.map((cls) => ({ id: randomString(ID_LENGTH), ...cls }));
  classes.push(...added);
  classes.sort(byDate);
  byId('class-box').close();
  buildSheet();
  classViews[classes.indexOf(added[0])].cell.scrollIntoView({ block: 'nearest', inline: 'center' });
}

byId('add-course').addEventListener('click', openCourseBox);
byId('course-form').addEventListener('submit', addCourse);
byId('add-class').addEventListener('click', openClassBox);
byId('class-form').addEventListener('input', summariseClasses);
byId('class-form').addEventListener('submit', addClasses);
