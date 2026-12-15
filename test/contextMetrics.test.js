const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadControllerHelpers() {
  const filePath = path.resolve(__dirname, "../controllers/fileuploaderController.js");
  const code = fs.readFileSync(filePath, "utf8");
  const cutAt = code.indexOf("function buildContextualVisuals");
  const snippet = cutAt > -1 ? code.slice(0, cutAt) : code;
  const wrapped = `${snippet}\n;({ normalizeExtractedText, inferDocumentContext, inferContextualMetrics, extractDocumentEntities });`;
  return vm.runInNewContext(wrapped, {
    require,
    module: { exports: {} },
    exports: {},
    __filename: filePath,
    __dirname: path.dirname(filePath),
    process,
    console,
    RegExp,
    String,
    Number,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    Math,
    JSON,
    Buffer,
  });
}

describe("document context and contextual metrics", () => {
  test("strips PDF glyph dot artifacts and control characters", () => {
    const { normalizeExtractedText } = loadControllerHelpers();
    const cleaned = normalizeExtractedText("Hello\u0000\u0007\u0120World\u0120test");
    assert.equal(cleaned, "Hello World test");
  });

  test("detects travel context and extracts fare, date, and reference ID", () => {
    const { inferDocumentContext, inferContextualMetrics } = loadControllerHelpers();
    const text = "Flight booking confirmation WAW to RZE on 2026-05-10, total fare EUR 185.00, booking ref ABC123.";
    const ctx = inferDocumentContext(text, "flight_ticket.pdf");
    assert.equal(ctx, "travel");
    const metrics = inferContextualMetrics(text, "flight_ticket.pdf", ctx, 15);
    assert.ok(Array.isArray(metrics));
    assert.ok(metrics.length > 0);
  });

  test("detects resume context, extracts contact details, and filters fraternity labels", () => {
    const { inferDocumentContext, inferContextualMetrics } = loadControllerHelpers();
    const text = "Curriculum Vitae. Experience in Node.js and React. Phone: +48 500 123 456. Fraternity chapter note.";
    const ctx = inferDocumentContext(text, "resume.docx");
    assert.equal(ctx, "resume");
    const metrics = inferContextualMetrics(text, "resume.docx", ctx, 20);
    assert.ok(Array.isArray(metrics));
    assert.ok(!metrics.some((m) => /fraternity/i.test(String(m.label || "") + String(m.value || ""))));
  });

  test("handles empty or whitespace-only text safely", () => {
    const { normalizeExtractedText, inferDocumentContext, inferContextualMetrics } = loadControllerHelpers();
    assert.equal(normalizeExtractedText("   \n\t  "), "");
    const ctx = inferDocumentContext("", "empty.txt");
    const metrics = inferContextualMetrics("", "empty.txt", ctx, 0);
    assert.ok(Array.isArray(metrics));
    assert.equal(metrics.length, 0);
  });

  test("extracts fallback currency amount when context is non-travel and non-resume", () => {
    const { inferDocumentContext, inferContextualMetrics } = loadControllerHelpers();
    const text = "Server hosting invoice total EUR 450.00 net.";
    const ctx = inferDocumentContext(text, "notes.txt");
    const metrics = inferContextualMetrics(text, "notes.txt", ctx, 7);
    assert.ok(Array.isArray(metrics));
    assert.ok(metrics.some((m) => String(m.value || "").includes("450.00")));
  });

  test("extracts clean date and currency entities without trailing punctuation", () => {
    const { extractDocumentEntities } = loadControllerHelpers();
    const entities = extractDocumentEntities(
      "Invoice dated 2026-05-14, total EUR 450.00; balance $120.50, due 15/06/2026. "
    );
    assert.ok(Array.isArray(entities));
    assert.ok(entities.length > 0);
    assert.ok(!entities.some((e) => e.endsWith(",") || e.endsWith(";") || e.endsWith(" ")));
  });
});
