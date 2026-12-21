const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../index');
const pkg = require('../package.json');

const startServer = (t) =>
  new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      t.after(() => new Promise((done) => server.close(done)));
      resolve(`http://127.0.0.1:${addr.port}`);
    });
  });

test('GET / returns service metadata and package.json version', async (t) => {
  const base = await startServer(t);
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /application\/json/i);
  const body = await res.json();
  assert.equal(body.service, 'DocAnalyzerMERN API');
  assert.equal(body.version, pkg.version);
});

test('GET / strips x-powered-by and includes Helmet nosniff header', async (t) => {
  const base = await startServer(t);
  const res = await fetch(`${base}/`);
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

test('GET /api/health returns JSON status without hitting external AI', async (t) => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = '';
  try {
    const base = await startServer(t);
    const res = await fetch(`${base}/api/health`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /application\/json/i);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.version, pkg.version);
    assert.equal(body.aiConfigured, false);
    assert.equal(typeof body.database, 'string');
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
  }
});

test('GET /api/nonexistent returns JSON 404', async (t) => {
  const base = await startServer(t);
  const res = await fetch(`${base}/api/nonexistent`);
  assert.equal(res.status, 404);
  assert.match(res.headers.get('content-type') || '', /application\/json/i);
  const body = await res.json();
  assert.equal(body.error, 'Endpoint not found');
});

test('DELETE /api/clearAll returns 403 when DISABLE_CLEAR_ALL=true', async (t) => {
  const prev = process.env.DISABLE_CLEAR_ALL;
  process.env.DISABLE_CLEAR_ALL = 'true';
  try {
    const base = await startServer(t);
    const res = await fetch(`${base}/api/clearAll`, { method: 'DELETE' });
    assert.equal(res.status, 403);
    assert.match(res.headers.get('content-type') || '', /application\/json/i);
    const body = await res.json();
    assert.match(body.error, /disabled/i);
  } finally {
    if (prev === undefined) delete process.env.DISABLE_CLEAR_ALL;
    else process.env.DISABLE_CLEAR_ALL = prev;
  }
});
