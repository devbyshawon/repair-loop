# Feature 10 — Part 1: Repair operations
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
