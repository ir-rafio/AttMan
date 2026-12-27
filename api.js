const MAX_RETRIES = 5;
const MIN_DELAY_MS = 1000;

async function callApi(action, params, onRetry) {
  for (let retry = 1; ; retry += 1) {
    try {
      return await sendRequest(action, params);
    } catch (error) {
      const temporary = error.code === 'BUSY' || error.code === 'NETWORK_ERROR';
      if (!temporary || retry > MAX_RETRIES || !navigator.onLine) throw error;
      onRetry();
      const longest = MIN_DELAY_MS * 2 ** retry;
      const delay = MIN_DELAY_MS + Math.random() * (longest - MIN_DELAY_MS);
      await new Promise((resolve) => { setTimeout(resolve, delay); });
    }
  }
}

async function sendRequest(action, params) {
  let body;
  try {
    const response = await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      // Avoids a preflight request, which Apps Script cannot answer.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...params, action }),
    });
    body = await response.json();
  } catch (cause) {
    const error = new Error('Could not reach the attendance server. Please reload the page to try again.', { cause });
    error.code = 'NETWORK_ERROR';
    throw error;
  }
  if (!body.ok) {
    const error = new Error(body.error.message);
    error.code = body.error.code;
    throw error;
  }
  return body.data;
}
