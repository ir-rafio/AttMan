const STATUS_LABELS = {
  ok: 'OK',
  late: 'Late',
  excused: 'Excused',
  absent: 'Absent',
  pending: 'Pending',
  upcoming: 'Upcoming',
};

function element(tag, className, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function classMark(cls, status) {
  const mark = element('span', '');
  mark.dataset.tip = `${formatShortDate(cls.date)}, ${cls.name}: ${STATUS_LABELS[status]}`;
  mark.append(element('i', `box ${status}`));
  return mark;
}

function classRow(cls, status) {
  const row = element('li', '');
  row.append(
    element('time', '', formatShortDate(cls.date)),
    element('span', '', cls.name),
    element('b', status, STATUS_LABELS[status]),
  );
  return row;
}

function showMarks(marks) {
  const box = byId('marks');
  const tip = element('div', 'tip');
  tip.hidden = true;
  box.replaceChildren(...marks, tip);
  box.addEventListener('mouseover', (event) => {
    const mark = event.target.closest('[data-tip]');
    if (!mark) return;
    tip.textContent = mark.dataset.tip;
    tip.style.left = '0';
    tip.hidden = false;
    const centred = mark.offsetLeft + (mark.offsetWidth - tip.offsetWidth) / 2;
    const furthest = box.clientWidth - tip.offsetWidth - 2;
    tip.style.left = `${Math.max(2, Math.min(centred, furthest))}px`;
    tip.style.top = `${mark.offsetTop - tip.offsetHeight - 4}px`;
  });
  box.addEventListener('mouseleave', () => { tip.hidden = true; });
}

async function load() {
  try {
    const { course, classes, student } = await callApi('getRecord', { token }, showRetrying);
    byId('name').textContent = student.name;
    byId('id').textContent = student.id;
    byId('course').textContent = course.name;
    for (const status of ['ok', 'late', 'excused', 'absent']) {
      byId(status).textContent = student.counts[status];
    }
    showMarks(classes.map((cls, index) => classMark(cls, student.statuses[index])));
    byId('classes').replaceChildren(
      ...classes.map((cls, index) => classRow(cls, student.statuses[index])).reverse());
    byId('record').hidden = false;
  } catch (error) {
    if (error.code === 'NOT_CLAIMED') {
      showNotice('', 'This slip has not been claimed yet.');
      showNext('Claim it', pageUrl('claim'));
    } else {
      showError(error);
    }
  }
  byId('skeleton').hidden = true;
  byId('loading-toast').textContent = '';
}

load();
