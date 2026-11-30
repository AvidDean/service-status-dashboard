const net = require("node:net");

function validServiceUrl(input) {
  if (typeof input !== "string" || input.length > 2048) return false;
  let url;
  try { url = new URL(input); } catch { return false; }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, "").replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") ||
      host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".")) return false;

  // No server-side probing exists in this version; do not treat validation as a DNS-aware SSRF guard.
  if (net.isIP(host) === 6) return false;
  if (net.isIP(host) === 4) {
    const [a, b, c] = host.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224 ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 192 && b === 0 && c === 0) ||
        (a === 192 && b === 0 && c === 2) ||
        (a === 198 && b === 18) ||
        (a === 198 && b === 19) ||
        (a === 198 && b === 51 && c === 100) ||
        (a === 203 && b === 0 && c === 113)) return false;
  }
  return true;
}

function validateCreate(req, res, next) {
  const { name, environment, url, status } = req.body || {};
  if (typeof name !== "string" || !name.trim() || name.length > 100 ||
      typeof environment !== "string" || !environment.trim() || environment.length > 50 ||
      !validServiceUrl(url) ||
      (status !== undefined && !["healthy", "degraded", "down"].includes(status))) {
    return res.status(400).json({ success: false, message: "Invalid service details or URL" });
  }
  req.validatedService = { name: name.trim(), environment: environment.trim(), url, ...(status && { status }) };
  next();
}

function validateUpdate(req, res, next) {
  const permitted = ["name", "environment", "url", "status"];
  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      !Object.keys(body).length || Object.keys(body).some(k => !permitted.includes(k))) {
    return res.status(400).json({ success: false, message: "Invalid service update fields" });
  }
  if ((body.name !== undefined && (typeof body.name !== "string" || !body.name.trim() || body.name.length > 100)) ||
      (body.environment !== undefined && (typeof body.environment !== "string" || !body.environment.trim() || body.environment.length > 50)) ||
      (body.url !== undefined && !validServiceUrl(body.url)) ||
      (body.status !== undefined && !["healthy", "degraded", "down"].includes(body.status))) {
    return res.status(400).json({ success: false, message: "Invalid service update values" });
  }
  req.validatedService = { ...body };
  if (body.name !== undefined) req.validatedService.name = body.name.trim();
  if (body.environment !== undefined) req.validatedService.environment = body.environment.trim();
  next();
}

module.exports = { validServiceUrl, validateCreate, validateUpdate };
