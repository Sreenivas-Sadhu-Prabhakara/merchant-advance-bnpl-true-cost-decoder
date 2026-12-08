/* Page wiring for the true-cost decoder. Logic lives in advance.js. No network, no storage. */
(function () {
  "use strict";
  var A = window.Advance;
  var LOCALE = { INR: "en-IN", PHP: "en-PH" };
  var SYM = { INR: "₹", PHP: "₱" };
  var FIELDS = ["advance", "factor", "fees", "holdback", "dailySales", "share", "tradingDays", "start", "costPct", "swing"];
  var EXAMPLE = { advance: "500000", factor: "1.30", fees: "10000", holdback: "15", dailySales: "40000", share: "100", tradingDays: "7", costPct: "80", swing: "30" };
  var cur = "INR";

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function add(parent) {
    for (var k = 1; k < arguments.length; k++) if (arguments[k]) parent.appendChild(arguments[k]);
    return parent;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  function money(p) {
    return new Intl.NumberFormat(LOCALE[cur], { style: "currency", currency: cur })
      .format(A.toDecimalString(p, 2)); // exact decimal string, no float
  }
  function num(x, dp) {
    return new Intl.NumberFormat(LOCALE[cur], { minimumFractionDigits: dp, maximumFractionDigits: dp }).format(x);
  }
  function pct(x) {
    if (!isFinite(x) || x > 1e6) return "over " + num(1e6, 0) + "%";
    return num(x, 2) + "%";
  }
  function date(iso) {
    return new Intl.DateTimeFormat(LOCALE[cur], { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
      .format(new Date(iso + "T00:00:00Z"));
  }
  function days(r) {
    return r.days + (r.days === 1 ? " day" : " days") + (r.tradingDays !== r.days ? " · " + r.tradingDays + " trading" : "");
  }
  function today() {
    var d = new Date(), p = function (n) { return String(n).padStart(2, "0"); };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); // the user's local calendar date
  }

  function read() {
    var o = {};
    FIELDS.forEach(function (f) { o[f] = $(f).value; });
    return o;
  }
  function fill(values) {
    FIELDS.forEach(function (f) { if (values[f] != null) $(f).value = values[f]; });
  }

  // rows: array of arrays; a cell is text, or { t: text, num: true, cls: "neg" }.
  function table(node, head, rows, foot) {
    clear(node);
    var tr = el("tr");
    head.forEach(function (h) { var th = el("th", h.num ? "num" : null, h.t); th.scope = "col"; tr.appendChild(th); });
    add(node, add(el("thead"), tr));
    var body = el("tbody");
    rows.forEach(function (row) { body.appendChild(line(row, head)); });
    node.appendChild(body);
    if (foot) add(node, add(el("tfoot"), line(foot, head)));
  }
  function line(row, head) {
    var tr = el("tr", row.cls || null);
    row.cells.forEach(function (c, k) {
      var cell;
      if (k === 0) { cell = el("th", null, c); cell.scope = "row"; }
      else cell = el("td", (head[k] && head[k].num ? "num" : "") + (c && c.neg ? " neg" : ""), c && c.t != null ? c.t : c);
      if (c && c.span) cell.colSpan = c.span;
      tr.appendChild(cell);
    });
    return tr;
  }
  function signed(p) { return { t: money(p), neg: p < 0n }; }

  function renderResult(r) {
    var quoted = Number(A.divRound((r.payback - r.advance) * 1000000n, r.advance)) / 10000;
    $("apr").textContent = pct(r.aprNominal);
    $("apr-sub").textContent = pct(r.aprEffective) + " effective annual rate (compounded daily). The factor rate makes it sound like " + pct(quoted) + ".";
    $("r-net").textContent = money(r.net);
    $("r-payback").textContent = money(r.payback);
    $("r-charge").textContent = money(r.financeCharge);
    $("r-per100").textContent = num(r.costPer100, 2);
    $("r-remit").textContent = money(r.dailyRemit);
    $("r-days").textContent = days(r);
    $("r-date").textContent = date(r.paybackDate);
    $("r-even").textContent = date(r.repaidNetDate);

    var d = $("dragline"), losing = r.dailyLeft < 0n;
    d.className = "dragline" + (losing ? " neg" : "");
    if (r.dailyCosts === 0n) {
      d.textContent = "The holdback takes " + money(r.dailyRemit) + " of each trading day’s " + money(r.dailySales) + " sales for " + days(r) + ". Enter your running costs to see what is left after them.";
    } else if (losing) {
      d.textContent = "The holdback (" + money(r.dailyRemit) + " a day) is bigger than your margin after running costs (" + money(r.dailyMargin) + "): you lose " + money(-r.dailyLeft) + " every trading day until payback, and would be living off the advance itself.";
    } else {
      d.textContent = "The holdback takes " + pct(r.marginTakenPct) + " of your daily margin after running costs: you keep " + money(r.dailyLeft) + " of " + money(r.dailyMargin) + " each trading day, for " + days(r) + ".";
    }
  }

  function renderScenarios(input) {
    var s = A.scenarios(input, input.swing), node = $("scen");
    if (s.errors.length) { clear(node); add(node, add(el("caption"), el("span", "neg", s.errors[0]))); return; }
    var swing = 100 - s.rows[0].salesPct;
    var labels = [swing + "% slower", "As expected", swing + "% faster"];
    var head = [{ t: "Sales" }, { t: "Sales a day", num: true }, { t: "Holdback a day", num: true }, { t: "Paid back in", num: true },
      { t: "Payback date", num: true }, { t: "True APR", num: true }, { t: "Left after costs, a day", num: true }];
    table(node, head, s.rows.map(function (r, k) {
      if (r.errors.length) return { cells: [labels[k], { t: r.errors[0], span: head.length - 1 }] };
      return { cls: k === 1 ? "here" : null, cells: [labels[k], money(r.dailySales), money(r.dailyRemit), days(r), date(r.paybackDate), pct(r.aprNominal), signed(r.dailyLeft)] };
    }));
  }

  function renderDrag(r) {
    var block = r.days <= 182 ? 7 : r.days <= 728 ? 28 : 91; // keep the table readable for long paybacks
    var rows = A.drag(r, block), t = { open: 0, sales: 0n, costs: 0n, left: 0n };
    rows.forEach(function (x) { t.open += x.tradingDays; t.sales += x.sales; t.costs += x.costs; t.left += x.left; });
    $("dr-note").textContent = "Each trading day: " + money(r.dailySales) + " sales − " + money(r.dailyCosts) + " running costs − " + money(r.dailyRemit) +
      " holdback = " + money(r.dailyLeft) + " left. After " + date(r.paybackDate) + " you keep " + money(r.dailyMargin) + " a day again.";
    table($("drag"),
      [{ t: block === 7 ? "Week" : "Days" }, { t: "Ends", num: true }, { t: "Trading days", num: true }, { t: "Sales", num: true },
        { t: "Running costs", num: true }, { t: "Holdback", num: true }, { t: "Cash left", num: true }, { t: "Still owed", num: true }],
      rows.map(function (x, k) {
        return { cells: [block === 7 ? "Week " + (k + 1) : x.from + "–" + x.to, date(x.endDate), String(x.tradingDays), money(x.sales), money(x.costs), money(x.remitted), signed(x.left), money(x.owed)] };
      }),
      { cells: ["Total", days(r), String(t.open), money(t.sales), money(t.costs), money(r.payback), signed(t.left), money(0n)] });
  }

  function render() {
    var input = read(), r = A.compute(input), bad = r.errors.length > 0;
    var $errors = $("errors");
    $errors.hidden = !bad;
    $("result").hidden = bad;
    $("sc-card").hidden = bad;
    $("dr-card").hidden = bad;
    clear($errors);
    if (bad) {
      var ul = el("ul");
      r.errors.forEach(function (e) { ul.appendChild(el("li", null, e)); });
      $errors.appendChild(ul);
      return;
    }
    renderResult(r);
    renderScenarios(input);
    renderDrag(r);
  }

  var curBtns = document.querySelectorAll("[data-cur]");
  function setCur(next) {
    if (!SYM[next]) return;
    cur = next;
    curBtns.forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-cur") === cur ? "true" : "false"); });
    document.querySelectorAll(".cursym").forEach(function (s) { s.textContent = SYM[cur]; });
    render();
  }
  curBtns.forEach(function (b) { b.addEventListener("click", function () { setCur(b.getAttribute("data-cur")); }); });

  FIELDS.forEach(function (f) {
    $(f).addEventListener("input", render);
    $(f).addEventListener("change", render); // selects and date pickers
  });
  $("print").addEventListener("click", function () { window.print(); });
  $("reset").addEventListener("click", function () { fill(EXAMPLE); $("start").value = today(); render(); });

  fill(EXAMPLE);
  $("start").value = today();
  render();
})();
