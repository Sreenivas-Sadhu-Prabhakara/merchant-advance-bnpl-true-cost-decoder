/* Merchant-Advance / BNPL True-Cost Decoder — pure logic, no DOM, no network.
   Money is BigInt paise/centavos (1/100 of the currency unit). Entered rates and percentages
   are BigInt scaled by RS (4 decimal places). The rate *search* (an internal rate of return
   over daily cash flows) runs in floating point because a rate is not money; every currency
   figure — payback, holdback, costs, balance — is integer minor units, rounded half away
   from zero. Dates are ISO "YYYY-MM-DD" strings handled in UTC, so results never depend on
   the machine's time zone. Works as a browser global and a CommonJS module. */
(function (root) {
  "use strict";

  var RS = 10000n;                // entered rates and percentages carry 4 decimal places
  var PCT = 100n * RS;            // "100%" as a scaled percentage
  var MAX_ADVANCE = 10n ** 14n;   // keeps Number(paise) exact inside the rate search
  var MAX_FACTOR = 10n * RS;
  var MAX_DAYS = 3650;            // give up if the advance is not repaid within ten years
  var DAY_MS = 86400000;
  var TRADING = [5, 6, 7];        // trading days a week: 5 = closed Sat + Sun, 6 = closed Sun

  // Parse a non-negative decimal string into a BigInt with `dp` decimal places.
  // "" -> 0n. Invalid or negative -> null. Extra digits round half-up. A comma is read only as a
  // thousands separator, 1,00,000 or 100,000; "8,5" or "1,00,00" is refused, never read as 85 or 10000.
  function parseScaled(text, dp) {
    var t = String(text == null ? "" : text).trim();
    if (t === "") return 0n;
    var m = /^([\d,]*)(?:\.(\d*))?$/.exec(t);
    if (!m) return null;
    var whole = m[1];
    if (whole.indexOf(",") >= 0) {
      if (!/^\d{1,3}(,\d{3})+$/.test(whole) && !/^\d{1,2}(,\d{2})*,\d{3}$/.test(whole)) return null;
      whole = whole.replace(/,/g, "");
    }
    if (whole === "" && !m[2]) return null;
    var frac = m[2] || "";
    var v = BigInt((whole || "0") + (frac + "0".repeat(dp)).slice(0, dp));
    if (frac.length > dp && frac.charCodeAt(dp) >= 53) v += 1n; // '5'..'9'
    return v;
  }
  function parseMoney(t) { return parseScaled(t, 2); }
  function parseRate(t) { return parseScaled(t, 4); }

  // Integer division rounded half away from zero. d > 0.
  function divRound(n, d) {
    if (d <= 0n) throw new RangeError("divRound: divisor must be positive");
    if (n < 0n) return -divRound(-n, d);
    return (2n * n + d) / (2n * d);
  }

  // BigInt scaled by 10^dp -> exact decimal string ("-12.34").
  function toDecimalString(v, dp) {
    var neg = v < 0n, a = neg ? -v : v, s = a.toString().padStart(dp + 1, "0");
    return (neg ? "-" : "") + s.slice(0, s.length - dp) + (dp ? "." + s.slice(s.length - dp) : "");
  }

  // Says what was typed, so "8,5" is visibly refused rather than silently read as 85.
  function notNumber(what, text) {
    return what + " \u201c" + String(text).trim() + "\u201d is not a number. Write 1,00,000 or 100,000, with a point for decimals.";
  }

  /* ---------- dates (UTC, ISO strings) ---------- */

  // "YYYY-MM-DD" -> UTC milliseconds, or null if it is not a real calendar date.
  function parseDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso == null ? "" : iso).trim());
    if (!m) return null;
    var ms = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    return new Date(ms).toISOString().slice(0, 10) === m[0] ? ms : null; // rejects 2026-02-30
  }
  function addDays(iso, n) {
    var ms = parseDate(iso);
    if (ms === null) throw new RangeError("addDays: not a date: " + iso);
    return new Date(ms + n * DAY_MS).toISOString().slice(0, 10);
  }
  function weekday(iso) { return new Date(parseDate(iso)).getUTCDay(); } // 0 = Sunday
  function isTradingDay(dow, perWeek) {
    if (perWeek === 7) return true;
    if (perWeek === 6) return dow !== 0;
    return dow !== 0 && dow !== 6;
  }

  /* ---------- the advance running down ---------- */

  // Day 0 is the day the money arrives; the holdback starts the next calendar day.
  // Returns the remittance for every calendar day until the payback amount is cleared
  // (flows[0] is 0n; closed days are 0n; the last remittance is whatever is still owed),
  // or null if that takes longer than MAX_DAYS.
  function runDown(payback, dailyRemit, startDow, perWeek) {
    var flows = [0n], bal = payback, open = 0;
    for (var d = 1; bal > 0n; d++) {
      if (d > MAX_DAYS) return null;
      var r = 0n;
      if (isTradingDay((startDow + d) % 7, perWeek)) {
        r = dailyRemit < bal ? dailyRemit : bal;
        bal -= r;
        open++;
      }
      flows.push(r);
    }
    return { flows: flows, tradingDays: open };
  }

  // Value today of the daily remittances (flows[d] paid d days from now) at daily rate i.
  function presentValue(i, flows) {
    var v = 1 / (1 + i), disc = 1, sum = 0;
    for (var d = 1; d < flows.length; d++) {
      disc *= v;
      if (flows[d]) sum += flows[d] * disc;
    }
    return sum;
  }

  // Daily rate i >= 0 at which the remittances are worth exactly `net` today (bisection).
  function solveDailyRate(net, flows) {
    var total = 0;
    for (var d = 1; d < flows.length; d++) total += flows[d];
    if (total <= net) return 0;
    var lo = 0, hi = 1;
    while (presentValue(hi, flows) > net && hi < 1e9) hi *= 2;
    for (var it = 0; it < 200; it++) {
      var mid = (lo + hi) / 2;
      if (mid === lo || mid === hi) break;
      if (presentValue(mid, flows) > net) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  /* input: { advance, factor, fees, holdback, share, dailySales, costPct, tradingDays, start } —
     all strings as typed. salesPct (whole number, default 100) scales the expected daily sales
     for a what-if run. Returns { errors: [..] } or the full costing. */
  function compute(input, salesPct) {
    var o = input || {}, errors = [];
    var scale = BigInt(salesPct == null ? 100 : salesPct);

    var A = parseMoney(o.advance);
    if (A === null) errors.push(notNumber("Advance amount", o.advance));
    else if (A <= 0n) errors.push("Enter the advance amount.");
    else if (A > MAX_ADVANCE) errors.push("Advance amount is too large for this tool.");

    var f = parseRate(o.factor);
    if (f === null) errors.push(notNumber("Factor rate", o.factor));
    else if (f === 0n) errors.push("Enter the factor rate.");
    else if (f < RS) errors.push("A factor rate is 1 or more — 1.30 means you repay 1.30 for every 1.00 advanced. If you were quoted a fee of 30%, enter 1.30.");
    else if (f > MAX_FACTOR) errors.push("Factor rate looks wrong — over 10.");

    var F = parseMoney(o.fees);
    if (F === null) errors.push(notNumber("Upfront fees", o.fees));
    else if (A !== null && A > 0n && F >= A) errors.push("Upfront fees must be less than the advance.");

    var h = parseRate(o.holdback);
    if (h === null) errors.push(notNumber("Holdback", o.holdback));
    else if (h <= 0n) errors.push("Enter the holdback percentage.");
    else if (h > PCT) errors.push("Holdback cannot be more than 100%.");

    // Blank share = the holdback applies to all sales.
    var sh = String(o.share == null ? "" : o.share).trim() === "" ? PCT : parseRate(o.share);
    if (sh === null) errors.push(notNumber("Share of sales", o.share));
    else if (sh <= 0n || sh > PCT) errors.push("Share of sales the holdback applies to must be above 0% and at most 100%.");

    var S = parseMoney(o.dailySales);
    if (S === null) errors.push(notNumber("Expected daily sales", o.dailySales));
    else if (S <= 0n) errors.push("Enter your expected sales per trading day.");
    else if (S > MAX_ADVANCE) errors.push("Expected daily sales is too large for this tool.");

    var cost = parseRate(o.costPct);
    if (cost === null) errors.push(notNumber("Running costs", o.costPct));
    else if (cost > PCT) errors.push("Running costs cannot be more than 100% of sales.");

    var perWeek = parseInt(o.tradingDays, 10);
    if (TRADING.indexOf(perWeek) < 0) errors.push("Choose 5, 6 or 7 trading days a week.");

    if (parseDate(o.start) === null) errors.push("Enter the date you receive the money.");
    if (scale <= 0n) errors.push("Sales scenario must be above 0%.");
    if (errors.length) return { errors: errors };

    var payback = divRound(A * f, RS);
    var sales = divRound(S * scale, 100n);               // per trading day in this scenario
    var remit = divRound(sales * sh * h, PCT * PCT);     // what the lender takes per trading day
    if (remit <= 0n) return { errors: ["The holdback comes to less than one paisa or centavo a day — check the figures."] };

    var run = runDown(payback, remit, weekday(o.start), perWeek);
    if (run === null) return { errors: ["At these sales the advance is not paid back within 10 years — check the figures."] };

    var days = run.flows.length - 1, net = A - F;
    var repaidNetDay = 0, cum = 0n;
    while (cum < net) cum += run.flows[++repaidNetDay]; // payback >= advance > net, so this ends

    var i = solveDailyRate(Number(net), run.flows.map(Number));
    var costs = divRound(sales * cost, PCT), margin = sales - costs;
    var charge = payback - A + F;

    return {
      errors: [],
      salesPct: Number(scale), start: String(o.start).trim(), tradingPerWeek: perWeek,
      advance: A, fees: F, net: net, payback: payback,
      financeCharge: charge,                                           // factor fee + upfront fees
      costPer100: Number(divRound(charge * PCT, net)) / Number(RS),    // per 100 actually received
      dailySales: sales, dailyRemit: remit, dailyCosts: costs, dailyMargin: margin, dailyLeft: margin - remit,
      marginTakenPct: margin > 0n ? Number(divRound(remit * PCT, margin)) / Number(RS) : null,
      days: days, tradingDays: run.tradingDays, paybackDate: addDays(o.start, days),
      repaidNetDay: repaidNetDay, repaidNetDate: addDays(o.start, repaidNetDay),
      dailyRate: i, aprNominal: i * 365 * 100, aprEffective: (Math.pow(1 + i, 365) - 1) * 100,
      flows: run.flows
    };
  }

  /* The same offer at slower, expected and faster sales. swing is a whole-number % (1..95). */
  function scenarios(input, swing) {
    var t = String(swing == null ? "" : swing).trim();
    var s = /^\d+$/.test(t) ? parseInt(t, 10) : NaN;
    if (!(s >= 1 && s <= 95)) return { errors: ["Sales swing must be a whole number from 1 to 95."], rows: [] };
    return { errors: [], rows: [100 - s, 100, 100 + s].map(function (p) { return compute(input, p); }) };
  }

  /* Cash-flow drag: a computed result cut into blocks of `blockDays` calendar days.
     left = sales - running costs - holdback, i.e. the cash the business keeps in that block. */
  function drag(r, blockDays) {
    var rows = [], owed = r.payback, repaid = 0n;
    for (var from = 1; from <= r.days; from += blockDays) {
      var to = Math.min(from + blockDays - 1, r.days), open = 0, remitted = 0n;
      for (var d = from; d <= to; d++) {
        if (r.flows[d] > 0n) { open++; remitted += r.flows[d]; } // every trading day before payback remits
      }
      var sales = r.dailySales * BigInt(open), costs = r.dailyCosts * BigInt(open);
      owed -= remitted;
      repaid += remitted;
      rows.push({
        from: from, to: to, endDate: addDays(r.start, to), tradingDays: open,
        sales: sales, costs: costs, remitted: remitted, left: sales - costs - remitted,
        owed: owed, advanceLessRepaid: r.net - repaid
      });
    }
    return rows;
  }

  var api = {
    RS: RS, MAX_DAYS: MAX_DAYS, TRADING: TRADING,
    parseMoney: parseMoney, parseRate: parseRate, divRound: divRound, toDecimalString: toDecimalString,
    parseDate: parseDate, addDays: addDays, weekday: weekday, isTradingDay: isTradingDay,
    runDown: runDown, presentValue: presentValue, solveDailyRate: solveDailyRate,
    compute: compute, scenarios: scenarios, drag: drag
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Advance = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
