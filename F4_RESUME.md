# F4 - Verified Checkpoint
Date: 11 December 2026
Branch: M4-amrin-hoque-yeana-F4

Status: Implemented and verified locally.

Completed:
- Shared authentication, roles and customer ownership checks.
- Customer browsing, requests, history and agreements.
- Manager/Admin pool management and persistent add/edit operations.
- Approval/rejection and overlapping-loan prevention.
- Issuing, future due dates, handover condition and accessories.
- Customer return requests and physical return receipt.
- Inspection, discrepancies, acceptance and retained inspection history.
- Availability restored only after acceptance.
- Overdue detection and late-return tracking.
- Main application routes and dashboard links.

Verification passed:
- Full backend suite: 10 scripts, 118 checks.
- F4 frontend lint.
- Production frontend build.
- Full browser loan lifecycle, including an unaccepted inspection.
- Admin and Customer dashboard navigation.
- Customer blocked from the administration route.
- Returned Pixel available again; old agreement retained as Returned.

Main routes:
http://localhost:5173/loan-devices
http://localhost:5173/loan-administration

Keep work on the F4 branch until team integration.
No feature merge into main or pull request yet.

Runtime:
Backend: npm --prefix server run dev
Frontend: npm --prefix client run dev
Use separate terminals and keep both running.

Private configuration remains in server/.env and client/.env.local.
Do not include passwords in these notes.