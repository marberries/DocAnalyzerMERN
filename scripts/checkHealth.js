require('dotenv').config();

const port = process.env.PORT || 5001;
const url = (process.env.HEALTH_URL || `http://127.0.0.1:${port}/api/health`).trim();

(async () => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    const body = await res.text();
    console.log(`Health check ${res.status} ${url}`);
    console.log(body);
    if (!res.ok) process.exitCode = 1;
  } catch (err) {
    console.error(`Health check failed for ${url}: ${err.message}`);
    process.exitCode = 1;
  } finally {
    clearTimeout(timer);
  }
})();
