// Ask the server for /health and show the result on the page.
const el = document.getElementById('health');
fetch('/health')
  .then((res) => res.json())
  .then((data) => {
    el.textContent = `Server status: ${data.status} (v${data.version}, up ${data.uptimeSeconds}s)`;
    el.classList.add(data.status === 'ok' ? 'ok' : 'down');
  })
  .catch(() => {
    el.textContent = 'Server status: unreachable';
    el.classList.add('down');
  });
