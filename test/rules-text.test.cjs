"use strict";
// The rules the page cites must not narrow RBI's lender-wise Directions to two kinds of lender.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

for (const f of ["index.html", "README.md"]) {
  const text = fs.readFileSync(path.join(__dirname, "..", f), "utf8");
  test(f + ": RBI 2025 Directions are cited for every kind of lender, not only banks and NBFCs", () => {
    assert.doesNotMatch(text, /commercial banks or NBFCs/);
    assert.match(text, /each kind of lender \(commercial banks, NBFCs, urban co-operative banks and others\)/);
  });
  test(f + ": the 2022 Digital Lending guidelines are cited only with their end date", () => {
    for (const m of text.matchAll(/Guidelines on Digital Lending/g)) {
      assert.match(text.slice(m.index, m.index + 80), /to 7 May 2025/);
    }
  });
}
