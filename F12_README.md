# F12 — Stock Replenishment Planning

Implemented by Asif Ahmed (M2).
Branch: M2-asif-ahmed-F12

## Purpose

Help staff review stock and repair usage, prepare restocking plans,
record Manager decisions, and prepare linked purchase orders.

## User workflow

1. Inventory Officer opens Stock Replenishment from the dashboard.
2. Creates a restocking plan and selects inventory parts.
3. Enters a target stock level for each part.
4. Calculates suggested purchase quantities.
5. Reviews available stock, recent repair usage, and existing orders.
6. Can change suggested quantities by providing a reason.
7. Saves the plan with status PENDING.
8. Manager reviews the plan and approves or rejects it with a reason.
9. Inventory Officer can prepare purchase orders from an approved plan.
10. Those orders continue through the existing F6 purchasing workflow.

## Calculation

Suggested quantity = max(0, target stock - available stock - already ordered)

Already ordered includes outstanding quantities from PENDING and
APPROVED purchase orders. REJECTED orders are excluded, and accepted
or cancelled quantities are excluded from outstanding quantities.

Recorded repair consumption from the preceding 30 days is displayed
to help staff choose targets. It is not subtracted again because
recorded consumption already reduced available stock.

## Permissions

| Action | Inventory Officer | Manager | Admin |
| --- | --- | --- | --- |
| View plans and stock | Yes | Yes | Yes |
| Calculate suggestions | Yes | No | Yes |
| Create plans | Yes | No | Yes |
| Review plans | No | Yes | Yes |
| Prepare linked orders | Yes | No | Yes |

Creators cannot review their own plans, including Admin users.
Permissions use the current database user's role and active status.

## Plan records

Each plan stores:

- Plan reference, title, notes, creator, and creation date.
- Selected parts and target stock levels.
- Available stock, repair consumption, and purchasing snapshot.
- Suggested and planned quantities.
- Reasons for changing suggestions.
- Review decision, reviewer, date, and reason.
- Linked purchase orders and purchasing allocation.

Saved stock snapshots remain historical records.
Refresh purchasing information to see current order allocations.

## Purchasing rules

- Only APPROVED plans can prepare purchase orders.
- The supplier offer must match the selected plan part.
- Combined orders cannot exceed the approved planned quantity.
- PENDING and APPROVED orders consume the plan allowance.
- Rejected orders release their allowance.
- Cancelled quantities release only the cancelled allowance.
- Received units remain allocated to their original plan.
- Existing F3 supplier requirement limits still apply.
- Ordinary F6 orders remain supported without a restocking plan.

Transactions protect allocation and order creation.
Operation keys prevent duplicate creation.
Concurrent requests cannot both consume the final allowance.

Creating or approving a plan does not change stock.
Preparing a purchase order does not change stock.
Accepted deliveries update stock through the existing F6 process.

## Dependencies

- F2: inventory parts, available stock, and stock movements.
- F5: recorded repair consumption through REPAIR_ISSUE movements.
- F6: purchase orders, approval, cancellation, and receipt workflow.
- F3: selected supplier offers for normal purchasing.

Development demo offers can be used when explicitly enabled.

## API

Base path: /api/replenishment-plans

All endpoints require authentication and applicable role permissions.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /session | Current staff permissions |
| GET | /parts | Inventory parts |
| GET | /offers | Available selected supplier offers |
| POST | /suggestions | Calculate suggestions |
| GET | / | List and filter plans |
| POST | / | Create a plan |
| GET | /:id | Plan details |
| PATCH | /:id/review | Approve or reject a plan |
| GET | /:id/purchasing | Allocations and linked orders |
| POST | /:id/items/:itemId/orders | Prepare a linked order |

## Automated verification

Run from the project root:

```powershell
node server/scripts/testReplenishmentPlans.js
node server/scripts/testReplenishmentPurchasing.js
node server/scripts/testReplenishmentApi.js
```

Verified results:

- 12 replenishment planning tests passed.
- 12 replenishment purchasing tests passed.
- 14 replenishment API tests passed.
- Total: 38 tests passed.

Tests cover calculations, validation, saved snapshots, role permissions,
self-review prevention, duplicate submissions, purchasing limits,
concurrency, rollback, and unchanged usable stock.

The scripts use separate temporary test databases and remove them
after execution.

The client production build and targeted frontend lint checks passed.
Vite reported a non-blocking bundle-size warning.

## Manual verification — 22 December 2026

1. Inventory Officer selected OnePlus Nord Screen.
2. Available stock was 7 and target stock was 10.
3. With no outstanding orders, the suggested quantity was 3.
4. Officer changed the planned quantity to 4 with a buffer-stock reason.
5. The saved plan retained the snapshot and adjustment reason.
6. Manager approved the plan with a recorded decision reason.
7. Officer prepared a linked purchase order for 4 screens.
8. Allocation showed planned 4, allocated 4, and remaining 0.
9. The linked order showed PENDING approval and NOT_SENT email status.
10. Inventory still showed 7 available screens.
11. A fresh calculation counted the 4 pending units and suggested 0.

The linked order's later approval and delivery remain part of F6.