# F8 - Repair-or-Replacement Cost Comparison

Member: Amrin Hoque Yeana (M4)
Branch: M4-amrin-hoque-yeana-F8
Base: F4 checkpoint 5f30548

## Scope

- Customers select the latest current valid quotation for one of their own repair cases.
- Pending quotations work before customer approval; Accepted quotations are also supported while valid.
- Customers enter a replacement price and budget in BDT, compare prices and budget eligibility, save multiple named scenarios, and record a preference.
- No external API is required for F8.
- Comparison and preference changes do not approve/reject quotations, alter repair cases, or create purchases.

## F1 dependency

The adapter reads F1's existing `repaircases` collection directly and never writes to it.
The integration contract was checked against Oni's F1 branch at commit
`33c1f60e9e11325f29b8590e4fb2224d39ece98d`.

Relevant source: `server/src/modules/intake/RepairCase.js` and `quotation.js` on that branch.
Ownership uses `customerUser`, not contact email or a client-supplied customer ID.
Quotations are embedded, have no separate quotation ID, and are identified by case ID and version.
F1 treats the final array entry as the current quotation. F8 follows this rule and never falls back
to an old quotation when its replacement has expired or been rejected.

Eligibility: final quotation status Pending/Accepted; positive integer version; valid issue date;
future `validUntil`; no `supersededAt`; valid non-negative total; case not marked unrepairable.
Across cases, the selector defaults to the most recently issued eligible quotation.
Walk-in cases without a linked customer account cannot be accessed by matching an email address.

F1 is currently on a separate branch. This update does not merge F1, add its UI, or install Gemini/multer.
Before the faculty demonstration, merge the agreed F1/F8 work and verify a real F1-issued quotation
appears in its customer's comparison screen. If F1 changes its schema, review the adapter contract.

## Calculations and history

- Difference = replacement price minus quoted repair cost. Positive means repair is cheaper.
- Repair percentage = repair cost / replacement price * 100, rounded to two decimal places.
- Each cost fits the budget if it is less than or equal to that budget.
- Replacement price must be positive; budget and repair total can be zero.
- Money accepts up to two decimal places, maximum BDT 1,000,000,000,000; comparisons use integer cents.
- The server retrieves the total and revalidates the source/version when previewing and saving.
- Saved scenarios keep immutable price/quotation snapshots. Current source state is checked when listing
  history; expired/revised/rejected/unrepairable/missing sources are marked without rewriting prices.
- A preference is per scenario and can remain historical. It does not authorise repair work.

## Access and routes

Shared authentication, live database roles, active account checks and verified email are required.
Only Customer can use F8. Each list/update/delete is restricted to the authenticated owner.
No new authentication system, roles, credentials or private configuration files are introduced.

Browser: `/cost-comparison`; Customer dashboard link: Compare repair and replacement costs.

API base: `/api/cost-comparisons`

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /quotations | Safe summaries of the owner's eligible quotations |
| POST | /preview | Server-calculated comparison without persistence |
| GET | /?page=1&limit=10 | Owner's paginated saved scenarios and source-state warnings |
| POST | / | Save scenario with a verified quotation snapshot |
| PATCH | /:comparisonId/preference | Record Repair, Replacement or Undecided |
| DELETE | /:comparisonId | Remove the owner's saved scenario |

Preview input: repairCaseId, quotationVersion, replacementPrice, budget.
Save input additionally requires scenarioName and optionally preferredOption.
Client-supplied identity, quoted prices and calculated outputs are rejected.

## Local checks

Run from the repository root in a free terminal. Keep frontend/backend in their own terminals.
The scripts resolve `server/.env` themselves; do not paste secrets into chat.

```cmd
node server/scripts/testCostComparisonSuite.js
```

The suite runs pure rules and real MongoDB/HTTP API checks. Database tests require the existing
`NODE_ENV=development`, `MONGO_URI` pointing to `repairloop_yeana_dev`, and `JWT_SECRET`.
They connect instead to the isolated `repairloop_yeana_f8_tests` database on the same cluster,
use temporary test records, and clean up only the IDs they generated. They do not run the dev demo seed.

```cmd
cd client
node node_modules/eslint/bin/eslint.js src/pages/comparisons src/App.jsx src/pages/DashboardPage.jsx
cd ..
npm --prefix client run build
```

After F8 passes, run the existing F4 regression suite once to verify the combined app:

```cmd
node server/scripts/testLoanSuite.js
```

## Clearly labelled development demonstration

Because F1 is not yet merged into this branch, there is no F1 case-submission/quotation screen here.
For local F8 browser testing only, create a sample case with a Pending BDT 2,500 quotation:

```cmd
node server/scripts/seedCostComparisonDemo.js
```

Default Customer is the existing `loan.customer@example.test`. No user credentials or roles are changed.
An existing active Manager/Admin provides the fixture's issuedBy reference. The script is allowed only
against `repairloop_yeana_dev` in development. It creates one F8-DEMO case with a seven-day quote,
does not overwrite an existing case, and prints no password. The sample does not represent real
assessment work and is not a replacement for F1 integration verification.

An optional existing Customer email may be supplied as the first argument.
Remove just the marked default demo case with:

```cmd
node server/scripts/seedCostComparisonDemo.js --remove
```

Saved scenario snapshots remain available and display Unavailable after the source is removed.

## Browser checklist

1. Sign in as the existing Customer through shared login. Open `/dashboard` and click the F8 link.
2. With the BDT 2,500 Pending demo quotation, enter replacement 10000 and budget 4000.
   Expect repair cheaper by BDT 7,500; repair percentage 25%; only repair within budget.
3. Save scenario `New phone 10000` with preference Repair. Reload and confirm persistence.
4. Enter replacement 2000 and budget 2000. Expect replacement cheaper by BDT 500;
   repair percentage 125%; only replacement within budget. Save a second scenario.
5. Change a saved preference. Confirm the other scenario's prices and preference remain independent.
6. Try replacement price zero and a negative budget. The form/API must reject them.
7. Sign in as Admin/Manager and enter `/cost-comparison`. Shared guard must redirect to dashboard.
8. Once F1 is integrated, create/issue a real quotation through F1, compare it before approval,
   then revise it. F8 must use the new version and flag the saved old version as Superseded.

## Merge notes

Only three existing files change: server/src/app.js, client/src/App.jsx and
client/src/pages/DashboardPage.jsx. Preserve both teams' routes/imports when resolving conflicts.
Keep the existing `/api/cases`, F4 routes and their dashboard links; add the F8 entries alongside them.
Do not overwrite F1 code with files from this ZIP during later integration.
