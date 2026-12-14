const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const { createRequire } = require("node:module");

function loadControllerHelpers() {
  const filePath = path.join(__dirname, "..", "controllers", "fileuploaderController.js");
  const code = fs.readFileSync(filePath, "utf8");
  const marker = "const analyzeDocument = async";
  const idx = code.indexOf(marker);
  assert.ok(idx > 0, "Expected analyzeDocument marker in controller");
  const slice = code.slice(0, idx);
  const localRequire = createRequire(filePath);
  const sandbox = {
    require: localRequire,
    module: { exports: {} },
    exports: {},
    __filename: filePath,
    __dirname: path.dirname(filePath),
    console,
    RegExp,
    String,
    Number,
    Array,
    Object,
    Math,
    Date,
    Buffer,
    process,
  };
  vm.runInNewContext(
    `${slice}\nthis.__helpers = { normalizeExtractedText, inferDocumentContext, inferContextualMetrics };`,
    sandbox
  );
  return sandbox.__helpers;
}

describe("document context and contextual metrics", () => {
  const { normalizeExtractedText, inferDocumentContext, inferContextualMetrics } = loadControllerHelpers();

  it("strips PDF glyph dot artifacts and control characters", () => {
    const raw = "SBBĠTicket\u0000\u0007\nCHF\u00a0124.00";
    const cleaned = normalizeExtractedText(raw);
    assert.ok(!cleaned.includes("Ġ"));
    assert.ok(!cleaned.includes("\u0000"));
    assert.ok(cleaned.includes("SBB") && cleaned.includes("Ticket"));
  });

  it("detects travel context and extracts fare, date, and reference ID", () => {
    const sample = "SBB Saver Day Pass Ticket-ID: 9482716 Date: 11.09.2026 Total CHF 124.00";
    assert.equal(inferDocumentContext(sample, "General Document"), "travel");
    const metrics = inferContextualMetrics(sample, "General Document", []);
    assert.ok(metrics.some((m) => m.label === "Ticket Fare" && m.value === "CHF 124.00"));
    assert.ok(metrics.some((m) => m.label === "Travel Date" && m.value === "11.09.2026"));
    assert.ok(metrics.some((m) => m.label === "Reference ID" && m.value === "9482716"));
  });

  it("detects resume context, extracts contact details, and filters fraternity labels", () => {
    const resumeText = "Resume: Jan 2024 - Present Email: dev@example.com Phone: +48 512 345 678 Experience with Node and React.";
    assert.equal(inferDocumentContext(resumeText, ""), "resume");
    const filtered = inferContextualMetrics(resumeText, "resume", [
      { label: "Fraternity Chapter", value: "Alpha Beta", unit: "org", kind: "resume" },
      { label: "Email", value: "dev@example.com", unit: "contact", kind: "resume" },
    ]);
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].label, "Email");
  });
  it("handles empty or whitespace-only text safely", () => {
    assert.equal(inferDocumentContext("", ""), "general");
    assert.equal(inferDocumentContext("   \n\t  ", "General Document"), "general");
    assert.equal(inferContextualMetrics("", "General Document", []).length, 0);
    assert.equal(inferContextualMetrics("   ", "General Document", []).length, 0);
  });

  it("extracts fallback currency amount when context is non-travel and non-resume", () => {
    const note = "Project status update: monthly cloud hosting costs EUR 450.00 across staging.";
    const metrics = inferContextualMetrics(note, "General Document", []);
    assert.ok(metrics.some((m) => m.label === "Detected Amount" && m.value === "EUR 450.00"));
  });

});
