const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");

const securityHeaders = helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: false
});

const aiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many AI analysis requests. Please try again in 15 minutes." }
});

module.exports = { securityHeaders, aiRateLimiter };
