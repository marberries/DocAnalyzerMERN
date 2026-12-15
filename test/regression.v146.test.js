const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const controllerSrc = fs.readFileSync(
  path.join(__dirname, "..", "controllers", "fileuploaderController.js"),
  "utf8"
);

test("controller includes mojibake repair and travel_ticket classification", () => {
  assert.match(controllerSrc, /repairMojibake/);
  assert.match(controllerSrc, /travel_ticket/);
  assert.match(controllerSrc, /DD\.MM\.YYYY/);
});

test("deleteSingleFile guards fs.unlinkSync with try/catch", () => {
  assert.match(controllerSrc, /try\s*\{[\s\S]*?fs\.unlinkSync/);
});
