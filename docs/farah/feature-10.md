# Feature 10 — Parts 1–2: Repair operations and quality
Base: completed M1-farah-ulfat-oni-F9 at a946718.
Create M1-farah-ulfat-oni-F10 FROM F9. Apply Part1 once.

UI: http://localhost:5173/reports/operations
Manager/Admin only; shared current database roles are enforced on every API route.
Date range selects physically received cases using inclusive Asia/Dhaka days.
Defaults to the most recent30 days; maximum366 days.
Filter by category/model (literal, exact, case-insensitive), assigned technician and current outcome.
View current received, accepted-quotation, repaired, waiting and blocked counts plus source cases.
Accepted quote versions are counted once per version per case, including superseded accepted versions.
Completed repairs require Repaired plus a valid ready-for-return timestamp.
Waiting and blocked can overlap. Cases without physical receipt are not in this report.
25-case pages keep whole-cohort totals; more than5000 cases requires a narrower range.
API (Bearer JWT): GET /api/reports/operations, /api/reports/cases/:id, /api/reports/technicians.
Dates: from/to YYYY-MM-DD. Optional category, model, technician, outcome, page.
Only sort=received is enabled in Part1.
Every operation is read-only. Existing F9 UI remains available.

Test:
1. Start server1093/client5173 as before. Existing .env/dependencies reused.
2. Log in as Admin and open report.
3. Receipt from/to2026-12-17, categoryPhone, modelGalaxy S22; Apply filters.
4. Locate RL-DEMO-F9-S22-01; compare receipt/ready, Repaired outcome and accepted quotation count.
5. View records, test technician/outcome filters, empty model, refresh and pagination.
6. Customer/Technician report access must be denied.
7. Push only after these UI tests pass.
Part2 adds turnaround and first-pass quality. Part3 adds financial totals and issue/payment records.
Full definitions and Postman examples arrive with Part3.


## Part 2 — Quality and turnaround
Apply only after Part1. Same route, account and env; restart server/client.
Turnaround = confirmed receipt to execution.readyForReturnAt for repaired devices.
Unsuccessful/unrepairable repair closure uses execution.closedAt because the case is then ready for return.
Missing/backwards/future times are excluded with a warning, and an empty average shows N/A.
First-pass = cases passing the first completed inspection / cases with a first completed inspection.
Completed means all saved checks are Pass/Fail; partial checks are excluded.
Source chronology includes original F5 history and F9 source/repeat attempts.
An undated completed inspection makes first order unknown; it is excluded with a warning.
Later rework Pass cannot erase an earlier Fail.
Sort by longest turnaround is now available.
Test: use the existing demo receipt date2026-12-17 and verify its first inspection remains Fail after successful rework closure.
Check receipt/ready timestamps against turnaround, empty results show N/A.
Financial totals remain absent until Part3.
