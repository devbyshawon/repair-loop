# Feature 10 — Repair Operations and Cost Reporting
Owner: Farah Ulfat Oni

## Installation base
This change is based on the published M1-farah-ulfat-oni-F9 commit a946718.
Create M1-farah-ulfat-oni-F10 FROM that F9 branch. Do not start from the older member/main branch.
Apply the feature patch once with git am. Existing .env and dependencies are reused.
The original F9 route and workflow remain available; F10 does not modify case, stock, quotation, invoice or payment data.

## Access and UI
URL: http://localhost:5173/reports/operations
Only current database Manager/Admin roles are allowed. Customers, technicians, inventory and delivery staff receive HTTP 403; no token receives 401.
The route is protected in both React and Express; JWT role claims alone do not grant access.
Dashboard contains the new reporting link. Original RepairLoop burgundy/cream design and logo are retained.

Filters: physical receipt date range, device category, model, assigned technician, current repair outcome.
Category/model are literal case-insensitive exact matches, not regular expressions.
Default: last 30 Dhaka calendar dates, including today.
Maximum: 366 days, 5,000 physically received cases, 10,000 invoices and 20,000 successful payment candidates. Exceeding a bound returns 422 and asks for a narrower range.
Results are sorted by latest receipt, highest parts cost or longest turnaround.
Pagination: 25 source cases per page; all KPI/group totals use the entire selected cohort.

## Date and measurement definitions
This is a PHYSICAL-RECEIPT COHORT report, not an event-date cash-flow statement.
From/to are inclusive Asia/Dhaka calendar dates. Cases without confirmed physical receipt, or future receipt, are not in the cohort.
Once selected, case histories and payments/costs are reported through generatedAt, even if those events happened outside the receipt date interval.
This basis is stated in the UI and API. Users must not interpret collected amounts as cash collected during the receipt date interval.
Reports reflect current records, not a historical reconstruction of queue state at the interval end. Assigned-technician filters/grouping use the current assignment, not the inspector or former assignee.

- Received cases: distinct case records with physical receipt in the interval, subject to other filters.
- Accepted quotations: distinct Accepted quotation version numbers per case, including earlier accepted versions later superseded. Approved cases is the number of cases with at least one such version. This is a count, not quotation revenue.
- Completed repairs: recorded Repaired outcomes with a valid ready-for-return timestamp.
- Waiting: currently open cases in Submitted/Requested/Pending/Received/Awaiting pickup/Awaiting receipt/Assessing/Awaiting approval/Approved/Quality check states.
- Blocked: currently open cases with a Blocked F5/F9 task or a recorded delay reason. Waiting and blocked can overlap.
- Turnaround: ready-for-return minus confirmed receipt, in hours. Repaired cases use execution.readyForReturnAt. Unsuccessful/unrepairable repair closures use execution.closedAt because closure authorises return of an unrepaired device. Physical delivery itself is separate.
- Invalid/missing/backwards/future ready timestamps are excluded from averages and counted as data needing review. N/A is shown when no eligible observations exist.
- First-pass quality: cases whose FIRST COMPLETED inspection passed every check / cases with a first completed inspection. A completed inspection has at least one check and every result is Pass/Fail. Partial/Pending inspections do not enter the denominator.
- Inspection chronology uses saved F5 checkHistory.inspectedAt, current checksRecordedAt, F9 source.inspectedAt and completed repeat-test attempts. If a completed inspection is undated/future, order is unknown and the case is excluded with a warning. Tied snapshots conservatively retain any failure. Later rework success never erases the first failure.
- Collected payments: linked invoices' successful BDT payment records, counted from payments.amountPaisa, not invoice totals or paidAmountPaisa. SSLCOMMERZ additionally requires verifiedAt. Cash/bank records require Success and paidAt, matching the shared F7 lifecycle.
- Duplicate transaction IDs are counted once; conflicting duplicates are excluded. Repeated gateway transaction IDs are excluded with a review count. Pending/On Hold/Failed/Cancelled, non-BDT, unverified gateway, malformed/future paid records and unlinked invoices do not count.
- Parts costs: execution.partsUsed quantity * saved issue-time unitCost, including F5 and F9 issues. Current Part.unitCost is never substituted. Operation IDs (or issue IDs) deduplicate retries. Legacy rows without either identity remain separate recorded issues. Invalid amounts/quantities/dates are excluded with a warning.
- Money calculations use integer paisa throughout, displayed as BDT. Payments and parts costs are separate and are not profit.
- Reports do not issue payments, contact the payment gateway, consume stock, change source data or repair legacy mappings.

## Source records and interoperability
Reads the existing MongoDB collections repaircases, users, invoices and payments.
F7 model/controller contract reviewed from the team's M3-md-shawon-hossain-F7 branch; F7 files are not copied into this branch.
Missing F7 collections simply produce no recorded payments, not invented revenue. Populate payments through the team's F7 flow when testing live reconciliation.
Native projections avoid duplicate Mongoose model registration and do not create new collections or indexes.
Case drill-down shows timestamps, first inspection outcome, accepted version count, individual invoice/transaction references and recorded parts issues.
The rework link opens the original case using the existing F9 UI. Cases that never entered rework may have no editable F9 record; report details remain readable.

## API
Bearer JWT and current Manager/Admin role required for every endpoint:
- GET /api/reports/operations?from=2026-12-01&to=2026-12-20
  Optional category, model, technician (ObjectId), outcome, sort=received|partsCost|turnaround, page=1.
  Outcome: Pending|Rework pending|Repaired|Unsuccessful|Unrepairable.
  Returns filters, generation timestamp, summary, category/technician groups, data-quality warning counts, total, pageSize, rows.
- GET /api/reports/cases/:id with the SAME report query
  Case must belong to the filtered receipt cohort; otherwise 404.
  Returns the source ledger row with individual included payments and parts.
- GET /api/reports/technicians
  Returns technician names/IDs/activity for the filter, including inactive technicians for historical reporting.

Validation failures return 400, scope misses 404, unavailable database 503, report bounds/precision overflow 422.
No report write endpoint exists.
A report is an operational view assembled from current collections, not an accounting snapshot transaction. Concurrent source changes can affect a subsequent refresh/detail request.

## Verification and manual UI test
Automated tests cover receipt timezone boundaries, invalid filters, chronology, rework fail-to-pass, incomplete/undated inspection data, turnaround exclusions, stock issue costs, payment reconciliation exclusions/deduplication, exact money, sorting, role enforcement, pagination, bounds and read-only output.
The pre-existing F9 tests are run for regression. Its optional real MongoDB transaction test remains opt-in; no live Atlas credentials are used in development checks.
Frontend production build and targeted ESLint are required. Interactive browser and live Atlas reconciliation must still be verified on the user's Mac.

1. Start server/client normally on 1093/5173, log in as Admin.
2. Open /reports/operations. Set receipt dates to 2026-12-17 through 2026-12-17, category Phone, model Galaxy S22.
3. Locate RL-DEMO-F9-S22-01. If other cases share these filters, compare the ledger rows rather than assuming the KPI totals describe only the demo.
4. This demo was received Dec17, failed its original inspection, failed attempt1 and passed attempt2 before successful closure. It must contribute one repaired case and a FIRST inspection Fail, not a first pass.
5. View records: its one F9 screen issue should be quantity1 and recorded cost BDT300.00. It should not show invented payments; demo creation did not create an F7 invoice/payment.
6. Verify turnaround matches the displayed received/ready timestamps.
7. Filter by its technician/outcome, change record order, test an empty date/model selection (N/A quality/turnaround and zero money), and refresh.
8. Test as Customer or Technician: report access denied.
9. Compare a real, successful Feature7 BDT payment against its linked case drill-down when that shared collection contains records.
10. Push only after manual verification. Keep .env out of commits.

## Known limits
The first-pass rate is only as reliable as saved inspection chronology. Legacy records with missing timestamps require source review rather than guessed passes.
No operating expenses, labour cost, refunds or supplier credits are inferred. The feature reports collected payments and recorded part issue costs separately.

## Report view persistence
Applied filters, record order, page and selected case are encoded in the report URL.
Reloading the page re-fetches current records using the same URL parameters and reopens the selected details.
Back/Forward and reopening the same link restore that view. Close details removes only the case parameter.
Reset intentionally returns the default filters and closes details; drafts not submitted with Apply filters are not saved.
URL parameters contain no token or credentials and do not bypass Manager/Admin access or backend validation.
This does not save a financial snapshot: report data is still freshly loaded from the backend.
Frontend state checks: node --test client/test/reportLocation.test.mjs
