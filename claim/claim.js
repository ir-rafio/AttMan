let students = [];
let matches = [];
let chosen = null;
let active = -1;

function closeOptions() {
  byId('options').hidden = true;
  byId('search').setAttribute('aria-expanded', 'false');
  byId('search').removeAttribute('aria-activedescendant');
}

function choose(student) {
  chosen = student;
  byId('search').value = student.id;
  byId('submit').disabled = false;
  closeOptions();
}

function setActive(index) {
  active = index;
  const options = byId('options').querySelectorAll('.option');
  options.forEach((option, i) => option.classList.toggle('active', i === index));
  if (options[index]) {
    options[index].scrollIntoView({ block: 'nearest' });
    byId('search').setAttribute('aria-activedescendant', options[index].id);
  } else {
    byId('search').removeAttribute('aria-activedescendant');
  }
}

function optionFor(student, index) {
  const option = document.createElement('div');
  option.id = `option-${index}`;
  option.className = 'option';
  option.setAttribute('role', 'option');
  option.setAttribute('aria-selected', String(student === chosen));
  const id = document.createElement('span');
  id.className = 'id';
  id.textContent = student.id;
  const name = document.createElement('span');
  name.className = 'name';
  name.textContent = student.name;
  option.append(id, name);
  option.addEventListener('click', () => choose(student));
  return option;
}

function openOptions() {
  const query = chosen ? '' : byId('search').value.trim().toLowerCase();
  matches = students.filter((student) =>
    student.id.toLowerCase().includes(query) || student.name.toLowerCase().includes(query));
  const rows = matches.map(optionFor);
  if (rows.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'warn';
    empty.textContent = 'No matching student found';
    rows.push(empty);
  }
  byId('options').replaceChildren(...rows);
  byId('options').classList.toggle('none', matches.length === 0);
  byId('options').hidden = false;
  byId('search').setAttribute('aria-expanded', 'true');
  setActive(chosen ? matches.indexOf(chosen) : query ? 0 : -1);
}

function onSearchKey(event) {
  const isOpen = !byId('options').hidden;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (!isOpen) {
      openOptions();
    } else if (matches.length > 0) {
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive(Math.min(Math.max(active + step, 0), matches.length - 1));
    }
  } else if (event.key === 'Enter' && isOpen) {
    event.preventDefault();
    if (matches[active]) choose(matches[active]);
  } else if (event.key === 'Escape') {
    closeOptions();
  }
}

function showStub(id) {
  for (const part of ['form', 'ticket', 'notice']) byId(part).hidden = part !== id;
  byId('message').hidden = true;
  byId('loading-toast').textContent = '';
}

function showTicket({ stamp, detail = '', look, progress = '', back = '', submit = '', question = false }) {
  byId('question').hidden = !question;
  byId('chosen-name').textContent = chosen.name;
  byId('chosen-id').textContent = chosen.id;
  setStamp('stamp', look, stamp, detail);
  byId('progress').textContent = progress;
  byId('actions').hidden = !back;
  byId('cancel').textContent = back;
  byId('confirm-button').textContent = submit;
  byId('confirm-button').hidden = !submit;
  showStub('ticket');
  byId('ticket').focus();
}

function showConfirm() {
  showTicket({ look: 'empty', question: true, back: 'Go back', submit: 'Yes, it\'s me' });
}

function showClaimed() {
  showStub('notice');
  showNotice('Claimed', 'This slip has already been used.');
  showNext('See attendance record', pageUrl('view'));
}

function showExpired() {
  showStub('notice');
  showNotice('Expired', 'This slip can no longer be claimed.');
}

function showStamp(claimedAt) {
  const [date, time] = claimedAt.split(' ');
  const type = byId('type').textContent;
  showTicket({ look: type.toLowerCase(), stamp: type, detail: `${formatShortDate(date)}, ${time.slice(0, 5)}` });
  showNext('See attendance record', pageUrl('view'));
}

async function load() {
  try {
    const info = await callApi('getToken', { token }, showRetrying);
    byId('course').textContent = info.course.name;
    byId('class').textContent = info.class.name;
    byId('date').textContent = formatDate(info.class.date);
    byId('type').textContent = info.type;
    for (const id of ['type', 'submit', 'confirm-button']) {
      byId(id).classList.add(info.type.toLowerCase());
    }
    byId('info').hidden = false;
    if (info.state === 'claimed') {
      showClaimed();
    } else if (info.state === 'expired') {
      showExpired();
    } else {
      students = info.students;
      showStub('form');
    }
  } catch (error) {
    showStub('notice');
    showError(error);
  }
  byId('skeleton').hidden = true;
  byId('slip').hidden = false;
}

async function submit() {
  showTicket({ look: 'empty waiting' });
  byId('loading-toast').textContent = 'Submitting… Keep this page open.';
  try {
    const claim = await callApi('claim', { token, studentId: chosen.id }, () => {
      byId('loading-toast').textContent = 'Still trying… Keep this page open.';
    });
    showStamp(claim.claimedAt);
  } catch (error) {
    if (error.code === 'ALREADY_CLAIMED') showClaimed();
    else if (error.code === 'EXPIRED') showExpired();
    else if (error.code === 'BUSY' || error.code === 'NETWORK_ERROR') {
      showTicket({
        look: 'void', stamp: 'Not sent', progress: 'Wait a little, then try again.', back: 'Go back', submit: 'Try again',
      });
    } else if (error.code === 'STUDENT_HAS_CLAIM') {
      showTicket({
        look: 'void', stamp: 'Recorded', progress: 'This student already has attendance for this class.', back: 'Select another ID',
      });
    } else {
      showStub('form');
      showMessage(error.message);
    }
  }
}

byId('search').addEventListener('input', () => {
  chosen = null;
  byId('submit').disabled = true;
  openOptions();
});
byId('search').addEventListener('focus', () => byId('search').select());
byId('search').addEventListener('click', openOptions);
byId('search').addEventListener('keydown', onSearchKey);
byId('search').addEventListener('blur', closeOptions);
byId('options').addEventListener('mousedown', (event) => event.preventDefault());
byId('form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (chosen) showConfirm();
});
byId('cancel').addEventListener('click', () => {
  showStub('form');
  byId('submit').focus();
});
byId('confirm-button').addEventListener('click', submit);
load();
