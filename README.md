# Merchant-Advance / BNPL True-Cost Decoder

A free, single-page tool that turns a merchant cash advance or revenue-based financing offer —
quoted as a **factor rate** and a **daily holdback** — into the numbers that actually let you
judge it: the **true APR**, the **payback date**, and a **cash-flow-drag simulation** of what
is left in the till each day until it is repaid. Part of **Open MSME**, a family of free,
open-source tools for micro and small businesses in **India and the Philippines**
([all tools](https://sreenivas-sadhu-prabhakara.github.io/openmsme/)).

**Use it:** <https://sreenivas-sadhu-prabhakara.github.io/merchant-advance-bnpl-true-cost-decoder/>

## What it does

Enter the advance amount, factor rate, any upfront fees, the holdback %, and your expected
sales per trading day. The tool:

1. Fixes the **payback amount** = advance × factor rate, and the **cash you receive** =
   advance − upfront fees.
2. Plays the advance forward **one day at a time**: every trading day the lender takes
   `sales × share of sales covered × holdback %` until nothing is owed. That gives the number
   of days and the **payback date**.
3. Finds the single daily rate at which all those remittances are worth exactly the cash you
   received (an internal rate of return). Daily rate × 365 is the **APR**; compounding it over
   365 days gives the **effective annual rate**.
4. Re-runs the same offer with sales **slower and faster** by a swing you choose — the price
   is fixed, so faster sales mean a *higher* yearly rate and slower sales a longer drag.
5. Sets the holdback against your **running costs** (as a % of sales) to show, week by week,
   sales, costs, holdback, cash left and the balance still owed — and warns when the holdback
   is bigger than your margin.

Worked example (the page's default): 5,00,000 at factor 1.30, 10,000 fee deducted, 15% holdback
on 40,000 a day, open 7 days. You receive 4,90,000, repay 6,50,000 at 6,000 a day over 109
days; the cost is 1,60,000 and the true APR is **198.81%** (626.22% effective). With running
costs at 80% of sales the holdback takes 75% of the daily margin.

## Who it's for

Shop owners, restaurants, online sellers and other MSMEs who have been offered a merchant cash
advance, revenue-based financing or a merchant BNPL line repaid from card, QR or marketplace
settlements — and the accountants and advisers who help them compare it with a bank or NBFC loan.

## The named rules it implements

No statutory rate, cap or threshold is hard-coded: every figure is your own input. The tool
applies the *method* these disclosure rules are built on — an all-in annual rate found by
discounting the repayments back to the net amount received.

| Where | Rule | What it asks of lenders | What the tool does with it | Source |
|---|---|---|---|---|
| India | RBI Key Facts Statement rules: circular "Key Facts Statement (KFS) for Loans & Advances", 15 April 2024; since 28 November 2025 in the RBI Responsible Business Conduct Directions, 2025, issued separately for each kind of lender (commercial banks, NBFCs, urban co-operative banks and others) | Retail and MSME term-loan borrowers get a KFS showing the Annual Percentage Rate — interest plus all other charges | Turns factor rate, fees and holdback into an all-in APR to set beside a lender's KFS | [banks](https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=13140) (updated 1 Oct 2026) · [NBFCs](https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12942) (updated 1 Jul 2026) — checked 22 Dec 2026 · [urban co-operative banks](https://rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=13013) (issued 28 Nov 2025) — checked 29 Dec 2026 |
| India | RBI Digital Lending rules, by the date of the loan: "Guidelines on Digital Lending", 2 September 2022 (to 7 May 2025); RBI (Digital Lending) Directions, 2025, of 8 May 2025, which repealed them (to 27 November 2025); from 28 November 2025, the RBI Credit Facilities Directions, 2025, issued separately for each kind of lender (Chapter III for commercial banks and for NBFCs) | Digital loans disclose the all-inclusive cost as an APR upfront | Counts upfront fees as part of the cost of credit | [2025 Directions, Annex III](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12848) · [banks, Ch. III](https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=13156) (updated 1 Oct 2026) · [NBFCs, Ch. III](https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12957) (updated 15 Jul 2026) — checked 22 Dec 2026 |
| Philippines | Republic Act No. 3765, the Truth in Lending Act | Written disclosure, before the credit is given, of the finance charge in pesos and as a simple annual rate | Shows the finance charge (factor fee + upfront fees) and an annual rate | not re-checked in the 22 Dec 2026 update — check current rules |
| Philippines | BSP Circular No. 730, series of 2011 (updated Truth in Lending rules) | BSP-supervised lenders disclose the effective interest rate — the rate that discounts the scheduled payments back to the net proceeds | Uses the same discounted-cash-flow method on daily remittances; shows APR and effective annual rate | not re-checked in the 22 Dec 2026 update — check current rules |

Some advances are written as a purchase of future sales rather than as a loan. Whether these
rules reach a particular provider or product, and exactly how a disclosure must annualise the
rate, depends on its structure and changes over time — **check current rules**.

## Install and run

It is a static page — no build step, no dependencies, no network calls.

```sh
git clone https://github.com/Sreenivas-Sadhu-Prabhakara/merchant-advance-bnpl-true-cost-decoder.git
cd merchant-advance-bnpl-true-cost-decoder
python3 -m http.server 8137      # then open http://localhost:8137/
```

Run the tests (Node 18+; no packages to install):

```sh
node --test
```

Layout: `assets/advance.js` is the pure logic (parsing, day-by-day run-down, rate search,
scenarios, drag table) and is what the tests import; `assets/app.js` only wires it to the page.

## Scope and accuracy

This is a **check on an offer, not financial or legal advice**.

- **Steady sales.** Sales are the same on every trading day; the slower/faster table shows a
  steady change. Real sales are lumpy, so the payback date is a central estimate. Public
  holidays are not modelled; a 6-day week is closed Sunday, a 5-day week Saturday and Sunday.
- **Percentage holdback only.** Fixed daily or weekly instalments, minimum-payment or
  "true-up" clauses, early-payoff discounts, renewals that roll a balance into a new advance,
  and late fees are not modelled.
- **Running costs are a flat % of sales.** Fixed costs such as rent and salaries do not shrink
  when sales fall, so a slow month is tighter than the table shows.
- **Two annual rates.** APR here is the daily rate × 365; the effective annual rate compounds
  it and gets very large for short, expensive advances. A lender's own disclosure may
  annualise differently.
- **No tax or accounting treatment** of the fee, and no currency conversion — the ₹/₱ switch
  only changes the symbol and number grouping.
- **Money is exact.** Amounts are whole paise/centavos (BigInt), rounded half away from zero;
  only the rate search uses floating point, because a rate is not money.
- **Private.** Nothing is stored or sent; the page makes no network requests.

Build decisions made without a spec: the first holdback is taken the trading day after the
money arrives; a "share of sales the holdback applies to" input was added because many
advances only sweep card/QR settlements; the headline figure is the nominal APR (daily × 365)
with the compounded rate beside it; simulations stop with an error if payback would take more
than ten years.

MIT licensed.
