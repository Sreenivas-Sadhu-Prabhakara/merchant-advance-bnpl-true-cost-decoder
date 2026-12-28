"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../assets/advance.js");

const P = (units) => BigInt(Math.round(units * 100)); // test helper only: literal rupees -> paise
// The page's worked example: 5,00,000 at factor 1.30, 10,000 fees, 15% of 40,000 a day, open daily.
const base = {
  advance: "500000", factor: "1.30", fees: "10000", holdback: "15", share: "100",
  dailySales: "40000", costPct: "80", tradingDays: "7", start: "2026-01-05" // a Monday
};
const run = (o, pct) => A.compute({ ...base, ...o }, pct);
const near = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg || "value"}: ${actual} not within ${tol} of ${expected}`);
const sum = (rows, key) => rows.reduce((s, r) => s + r[key], 0n);

test("parseMoney / parseRate: exact, half-up, commas, rejects junk", () => {
  assert.equal(A.parseMoney("5,00,000"), 50000000n);
  assert.equal(A.parseMoney("12.345"), 1235n);
  assert.equal(A.parseMoney("12.344"), 1234n);
  assert.equal(A.parseMoney(".5"), 50n);
  assert.equal(A.parseMoney(""), 0n);
  assert.equal(A.parseMoney("-5"), null);
  assert.equal(A.parseMoney("abc"), null);
  assert.equal(A.parseMoney("."), null);
  assert.equal(A.parseRate("1.35"), 13500n);
});

test("divRound rounds half away from zero; toDecimalString is exact", () => {
  assert.equal(A.divRound(5n, 2n), 3n);
  assert.equal(A.divRound(-5n, 2n), -3n);
  assert.equal(A.divRound(7n, 3n), 2n);
  assert.throws(() => A.divRound(1n, 0n), RangeError);
  assert.equal(A.toDecimalString(123456n, 2), "1234.56");
  assert.equal(A.toDecimalString(-5n, 2), "-0.05");
});

test("dates: UTC arithmetic, month and leap-year rollover, impossible dates rejected", () => {
  assert.equal(A.addDays("2026-01-05", 109), "2026-04-24");
  assert.equal(A.addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(A.addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(A.weekday("2026-01-05"), 1); // Monday
  assert.equal(A.parseDate("2026-02-30"), null);
  assert.equal(A.parseDate("05/01/2026"), null);
  assert.equal(A.parseDate(""), null);
  assert.equal(A.isTradingDay(0, 7), true);
  assert.equal(A.isTradingDay(0, 6), false);
  assert.equal(A.isTradingDay(6, 6), true);
  assert.equal(A.isTradingDay(6, 5), false);
});

test("worked example: payback, holdback, days, dates and cost add up", () => {
  const r = run();
  assert.deepEqual(r.errors, []);
  assert.equal(r.payback, P(650000));          // 5,00,000 x 1.30
  assert.equal(r.net, P(490000));              // fees come out of the disbursal
  assert.equal(r.financeCharge, P(160000));    // 1,50,000 factor fee + 10,000 fees
  assert.equal(r.dailyRemit, P(6000));         // 15% of 40,000
  assert.equal(r.days, 109);                   // 108 x 6,000 = 6,48,000, then a last 2,000
  assert.equal(r.tradingDays, 109);
  assert.equal(r.flows[109], P(2000));
  assert.equal(sum(r.flows.map((f) => ({ f })), "f"), r.payback);
  assert.equal(r.paybackDate, "2026-04-24");
  assert.equal(r.repaidNetDay, 82);            // 82 x 6,000 = 4,92,000 >= 4,90,000 received
  assert.equal(r.repaidNetDate, "2026-03-28");
  near(r.costPer100, 32.6531, 1e-4, "cost per 100 received");
  assert.equal(r.dailyCosts, P(32000));
  assert.equal(r.dailyMargin, P(8000));
  assert.equal(r.dailyLeft, P(2000));
  assert.equal(r.marginTakenPct, 75);
  near(r.aprNominal, 198.81, 0.005, "APR");
  near(r.aprEffective, 626.22, 0.005, "effective annual rate");
});

test("the solved daily rate discounts the remittances back to the cash received", () => {
  const r = run();
  near(A.presentValue(r.dailyRate, r.flows.map(Number)), Number(r.net), 1, "present value in paise");
  near(r.aprNominal, r.dailyRate * 365 * 100, 1e-9);
  near(r.aprEffective, (Math.pow(1 + r.dailyRate, 365) - 1) * 100, 1e-9);
});

test("closed form: one remittance the next day is simply fee / advance per day", () => {
  // 1,000 advanced, 1,100 owed, and a single day's holdback clears it: 10% a day.
  const r = A.compute({ advance: "1000", factor: "1.1", holdback: "100", dailySales: "5000", tradingDays: "7", start: "2026-01-05" });
  assert.deepEqual(r.errors, []);
  assert.equal(r.days, 1);
  assert.equal(r.flows[1], P(1100));
  near(r.dailyRate, 0.1, 1e-12, "daily rate");
  near(r.aprNominal, 3650, 1e-6, "APR");
});

test("closed form: level daily remittances obey the annuity formula", () => {
  // 16.25% of 40,000 = 6,500 a day clears 6,50,000 in exactly 100 equal days, no fees.
  const r = run({ fees: "", holdback: "16.25" });
  assert.equal(r.days, 100);
  assert.ok(r.flows.slice(1).every((f) => f === P(6500)));
  const i = r.dailyRate, annuity = 6500 * (1 - Math.pow(1 + i, -100)) / i;
  near(annuity, 500000, 1e-6, "annuity value");
});

test("a factor of exactly 1 with no fees costs nothing", () => {
  const r = run({ factor: "1", fees: "" });
  assert.equal(r.financeCharge, 0n);
  assert.equal(r.dailyRate, 0);
  assert.equal(r.aprNominal, 0);
});

test("upfront fees raise the APR without changing the payback or the date", () => {
  const withFees = run(), noFees = run({ fees: "" });
  assert.equal(withFees.payback, noFees.payback);
  assert.equal(withFees.paybackDate, noFees.paybackDate);
  assert.ok(withFees.aprNominal > noFees.aprNominal);
  near(noFees.aprNominal, 183.86, 0.005, "APR without fees");
  assert.equal(noFees.costPer100, 30);
});

test("closed days stretch the calendar, not the number of remittances", () => {
  const six = run({ tradingDays: "6" }), five = run({ tradingDays: "5" });
  assert.equal(six.tradingDays, 109);
  assert.equal(five.tradingDays, 109);
  assert.equal(six.days, 127);
  assert.equal(six.paybackDate, "2026-05-12");
  // Starting on a Monday: Sunday is day 6, and Saturday day 5 as well in a 5-day week.
  assert.equal(six.flows[5], P(6000));
  assert.equal(six.flows[6], 0n);
  assert.equal(five.flows[5], 0n);
  assert.equal(five.flows[6], 0n);
  assert.equal(five.flows[7], P(6000));
  assert.equal(five.days, 151);                 // Tue-Fri (4), then 21 full weeks of 5 = 109
  assert.equal(A.weekday(five.paybackDate), 5); // so it ends on a Friday
  assert.ok(six.aprNominal < run().aprNominal && five.aprNominal < six.aprNominal);
});

test("a start date on a Saturday skips the weekend first", () => {
  const r = run({ tradingDays: "5", start: "2026-01-03" });
  assert.equal(r.flows[1], 0n); // Sunday
  assert.equal(r.flows[2], P(6000)); // Monday
});

test("holdback on only part of sales remits less and takes longer", () => {
  const r = run({ share: "50" });
  assert.equal(r.dailyRemit, P(3000));
  assert.equal(r.days, 217); // 216 x 3,000 = 6,48,000, then 2,000
  assert.equal(run({ share: "" }).dailyRemit, P(6000)); // blank = all sales
});

test("scenarios: same price, slower sales pay back later at a lower yearly rate", () => {
  const s = A.scenarios(base, "30");
  assert.deepEqual(s.errors, []);
  const [slow, expected, fast] = s.rows;
  assert.deepEqual([slow.salesPct, expected.salesPct, fast.salesPct], [70, 100, 130]);
  assert.equal(slow.dailyRemit, P(4200));
  assert.equal(fast.dailyRemit, P(7800));
  assert.equal(slow.days, 155);
  assert.equal(fast.days, 84);
  assert.equal(slow.financeCharge, expected.financeCharge);
  assert.equal(fast.financeCharge, expected.financeCharge);
  assert.ok(slow.aprNominal < expected.aprNominal && expected.aprNominal < fast.aprNominal);
  assert.equal(expected.aprNominal, run().aprNominal);
  for (const bad of ["", "0", "96", "2.5", "-3", "x"]) assert.equal(A.scenarios(base, bad).errors.length, 1, bad);
});

test("drag: blocks cover every day once and reconcile to the totals", () => {
  const r = run(), rows = A.drag(r, 7);
  assert.equal(rows.length, 16);
  assert.equal(rows[0].from, 1);
  assert.equal(rows[15].to, 109);
  assert.equal(rows[15].endDate, r.paybackDate);
  assert.equal(sum(rows, "remitted"), r.payback);
  assert.equal(rows.reduce((n, x) => n + x.tradingDays, 0), r.tradingDays);
  assert.equal(sum(rows, "sales"), P(40000) * 109n);
  assert.equal(sum(rows, "left"), sum(rows, "sales") - sum(rows, "costs") - r.payback);
  assert.equal(rows[0].remitted, P(42000));
  assert.equal(rows[0].left, P(14000));      // 7 x (40,000 - 32,000 - 6,000)
  assert.equal(rows[0].owed, P(608000));
  assert.equal(rows[15].tradingDays, 4);
  assert.equal(rows[15].remitted, P(20000)); // 3 x 6,000 + the last 2,000
  assert.equal(rows[15].owed, 0n);
  assert.equal(rows[15].advanceLessRepaid, -r.financeCharge);
  assert.equal(A.drag(r, 28).length, 4);
  assert.equal(sum(A.drag(r, 28), "remitted"), r.payback);
});

test("drag: a holdback bigger than the margin shows cash going backwards", () => {
  const r = run({ costPct: "90" }); // margin 4,000 a day, holdback 6,000
  assert.equal(r.dailyLeft, P(-2000));
  assert.equal(r.marginTakenPct, 150);
  assert.equal(A.drag(r, 7)[0].left, P(-14000));
  assert.equal(run({ costPct: "100" }).marginTakenPct, null); // no margin to take a share of
});

test("validation: every bad input is named, nothing is computed", () => {
  const errs = (o) => run(o).errors;
  assert.match(errs({ advance: "" })[0], /advance amount/i);
  assert.match(errs({ advance: "abc" })[0], /not a number/);
  assert.match(errs({ advance: "99999999999999" })[0], /too large/);
  assert.match(errs({ factor: "" })[0], /factor rate/i);
  assert.match(errs({ factor: "0.3" })[0], /1 or more/);
  assert.match(errs({ factor: "30" })[0], /over 10/);
  assert.match(errs({ fees: "500000" })[0], /less than the advance/);
  assert.match(errs({ holdback: "" })[0], /holdback/i);
  assert.match(errs({ holdback: "101" })[0], /100%/);
  assert.match(errs({ share: "0" })[0], /Share of sales/);
  assert.match(errs({ share: "120" })[0], /Share of sales/);
  assert.match(errs({ dailySales: "" })[0], /sales per trading day/);
  assert.match(errs({ costPct: "101" })[0], /Running costs/);
  assert.match(errs({ tradingDays: "4" })[0], /5, 6 or 7/);
  assert.match(errs({ start: "2026-02-30" })[0], /date/);
  assert.equal(run({ advance: "", factor: "", holdback: "", dailySales: "" }).errors.length, 4);
  assert.equal(A.compute(null).errors.length > 0, true);
  assert.equal(run({ advance: "x" }).payback, undefined);
});

test("validation: holdback too small to ever pay back", () => {
  assert.match(run({ dailySales: "0.01", holdback: "1" }).errors[0], /less than one paisa/);
  assert.match(run({ dailySales: "100" }).errors[0], /10 years/); // 15 a day against 6,50,000
  // Just inside the limit still works: 6,50,000 / 3,650 days needs 178.09 a day.
  const edge = run({ dailySales: "1190", fees: "" }); // 178.50 a day
  assert.deepEqual(edge.errors, []);
  assert.ok(edge.days <= A.MAX_DAYS);
  near(A.presentValue(edge.dailyRate, edge.flows.map(Number)), Number(edge.net), 1, "long-run present value");
});

test("commas: only well-formed thousands groups are read; anything else is refused, quoting what was typed", () => {
  assert.equal(A.parseMoney("5,00,000"), 50000000n);   // Indian grouping
  assert.equal(A.parseMoney("500,000"), 50000000n);    // international grouping
  assert.equal(A.parseMoney("1,234.5"), 123450n);
  assert.equal(A.parseRate("8,5"), null);              // decimal comma: was read as an 85% holdback
  assert.equal(A.parseMoney("1,00,00"), null);         // misplaced group: was read as 10,000
  assert.equal(A.parseMoney("80,50"), null);
  assert.equal(A.parseMoney("1,000,00"), null);
  const e = run({ holdback: "8,5" }).errors;
  assert.equal(e.length, 1);
  assert.match(e[0], /Holdback “8,5” is not a number/);
  assert.match(run({ advance: "1,00,00" }).errors[0], /Advance amount “1,00,00”/);
  // A well-formed amount still gives the same answer as the bare digits.
  assert.equal(run({ advance: "5,00,000", dailySales: "40,000" }).aprNominal, run({}).aprNominal);
});
