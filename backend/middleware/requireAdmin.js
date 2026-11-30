const crypto = require("node:crypto");

function requireAdmin(req, res, next) {
  const expected = process.env.ADMIN_TOKEN;
  if (!expected) {
    return res.status(503).json({ success: false, message: "Admin authentication unavailable" });
  }

  const match = /^Bearer ([^\s]+)$/.exec(req.headers.authorization || "");
  if (!match) {
    return res.status(401).json({ success: false, message: "Admin token required" });
  }

  const provided = Buffer.from(match[1], "utf8");
  const configured = Buffer.from(expected, "utf8");
  if (provided.length !== configured.length || !crypto.timingSafeEqual(provided, configured)) {
    return res.status(403).json({ success: false, message: "Invalid admin token" });
  }
  next();
}

module.exports = requireAdmin;
