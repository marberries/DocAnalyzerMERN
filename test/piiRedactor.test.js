const test = require("node:test");
const assert = require("node:assert/strict");
const { redactSensitiveText } = require("../helpers/piiRedactor");

test("masks emails, phones, and IBANs", () => {
  const out = redactSensitiveText(
    "Mail john@example.com or +48 500 600 700 IBAN PL61109010140000071219812874"
  );
  assert.match(out, /\[REDACTED_EMAIL\]/);
  assert.match(out, /\[REDACTED_PHONE\]/);
  assert.match(out, /\[REDACTED_IBAN\]/);
});

test("does not mask ISO dates, European dates, or invoice numbers as phones", () => {
  const out = redactSensitiveText(
    "Invoice #INV-2026-042\nDate: 2026-12-20\nDue: 20.12.2026\nContact: +48 500 600 700"
  );
  assert.match(out, /#INV-2026-042/);
  assert.match(out, /Date: 2026-12-20/);
  assert.match(out, /Due: 20\.12\.2026/);
  assert.match(out, /Contact: \[REDACTED_PHONE\]/);
});
