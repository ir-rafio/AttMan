const token = new URLSearchParams(location.search).get('t') ?? '';
const byId = (id) => document.getElementById(id);

function pageUrl(page) {
  return `../${page}/?t=${encodeURIComponent(token)}`;
}

function showMessage(text) {
  byId('message').textContent = text;
  byId('message').hidden = false;
}

function setStamp(id, look, text = '', detail = '') {
  const strong = document.createElement('strong');
  const small = document.createElement('small');
  strong.textContent = text;
  small.textContent = detail;
  byId(id).className = `stamp ${look}`;
  byId(id).replaceChildren(...(text ? [strong] : []), ...(detail ? [small] : []));
}

function showNotice(stamp, text) {
  setStamp('notice-stamp', stamp ? 'void' : 'empty', stamp);
  byId('notice-text').textContent = text;
  byId('notice').hidden = false;
}

function showError(error) {
  if (error.code === 'INVALID_TOKEN') {
    showNotice('Invalid', 'Check the link, or scan the slip again.');
  } else if (error.code === 'NETWORK_ERROR' || error.code === 'BUSY') {
    showNotice('No reply', 'The server could not be reached.');
    showNext('Try again', location.href);
  } else {
    showNotice('Error', error.message);
  }
}

function showNext(text, url) {
  byId('next').textContent = text;
  byId('next').href = url;
  byId('next').hidden = false;
}

function showRetrying() {
  byId('loading-toast').textContent = 'Still loading…';
}

function formatDate(date) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

function formatShortDate(date) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', timeZone: 'UTC',
  });
}
