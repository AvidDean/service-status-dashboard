const test = require("node:test");
const assert = require("node:assert/strict");
const { validServiceUrl } = require("../middleware/validateService");

process.env.ADMIN_TOKEN = "test-token-not-for-deployment";
process.env.CORS_ORIGIN = "https://service-status-dashboard.online,https://www.service-status-dashboard.online";
const app = require("../server");

let server;
let base;
test.before(async () => {
  server = app.listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (server) await new Promise(resolve => server.close(resolve)); });

test("health endpoint works without database", async () => {
  const response = await fetch(`${base}/health`);
  assert.equal(response.status, 200);
});

test("readiness returns 503 when database is disconnected", async () => {
  const response = await fetch(`${base}/ready`);
  assert.equal(response.status, 503);
});

test("metrics are available internally", async () => {
  const response = await fetch(`${base}/metrics`);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /ssd_requests_total/);
});

test("POST requires admin token before any database call", async () => {
  const response = await fetch(`${base}/api/services`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Test", environment: "test", url: "https://example.org" })
  });
  assert.equal(response.status, 401);
});

test("invalid token is rejected", async () => {
  const response = await fetch(`${base}/api/services`, {
    method: "POST", headers: { "content-type": "application/json", authorization: "Bearer wrong" },
    body: JSON.stringify({ name: "Test", environment: "test", url: "https://example.org" })
  });
  assert.equal(response.status, 403);
});

test("authenticated malformed URL is rejected without a database call", async () => {
  const response = await fetch(`${base}/api/services`, {
    method: "POST", headers: { "content-type": "application/json", authorization: "Bearer test-token-not-for-deployment" },
    body: JSON.stringify({ name: "Test", environment: "test", url: "http://169.254.169.254/latest/meta-data/" })
  });
  assert.equal(response.status, 400);
});

test("cross-origin unknown domain receives no allow-origin header", async () => {
  const response = await fetch(`${base}/health`, { headers: { origin: "https://unauthorized.example" } });
  assert.equal(response.headers.get("access-control-allow-origin"), null);
});

test("configured origin receives matching allow-origin header", async () => {
  const response = await fetch(`${base}/health`, { headers: { origin: "https://service-status-dashboard.online" } });
  assert.equal(response.headers.get("access-control-allow-origin"), "https://service-status-dashboard.online");
});

test("URLs block obvious local targets", () => {
  for (const url of ["http://localhost:5000", "http://10.0.0.1", "http://192.168.1.1", "javascript:alert(1)", "https://user:pass@example.org"]) {
    assert.equal(validServiceUrl(url), false, url);
  }
  assert.equal(validServiceUrl("https://example.org"), true);
});
