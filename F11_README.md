# F11 - Defective-Part Returns and Supplier Claims

## Purpose

Track defective purchased parts against their original purchase receipts,
supplier details and saved warranty terms. Record demonstration supplier
responses, staff decisions, physical returns, replacements and supplier credits.

Supplier communication is recorded manually. This feature does not contact
real suppliers or process payments. Supporting evidence is entered as text notes.

## Dependencies

- Shared authentication and role permissions.
- F2 inventory and stock movement history.
- F6 purchase orders and delivery receipts.
- F3 supplier terms are inherited through the linked F6 purchase order.

MongoDB must support transactions, such as an Atlas replica set.

## Access

Open the dashboard and select Supplier Claims.

Frontend route: /supplier-claims
API base: /api/supplier-claims

| Action | Inventory Officer | Manager | Admin |
| --- | --- | --- | --- |
| View claims, receipts and history | Yes | Yes | Yes |
| Create and submit claims | Yes | No | Yes |
| Record supplier responses | Yes | No | Yes |
| Approve or reject claims | No | Yes | Yes |
| Record returns and replacements | Yes | No | Yes |
| Record supplier credits | No | Yes | Yes |
| Close claims | No | Yes | Yes |

The backend checks the current database role for each request.

## Workflow

1. Create a claim linked to an approved, emailed purchase order receipt.
2. Record its demonstration submission.
3. Record a sample supplier response.
4. Manager or Admin approves or rejects the claim.
5. Complete the approved replacement or credit settlement.
6. Complete required physical returns before settlement.
7. Manager or Admin closes the claim after reconciliation.

Rejected claims can close with their rejection preserved.
Closed claims reject further workflow actions and settlements.

## Inventory and purchase reconciliation

| Operation | Effect |
| --- | --- |
| Claim for previously accepted defective items | Remove the claimed quantity from usable stock and record its stock movement |
| Claim for items damaged on arrival | Do not subtract usable stock again |
| Physical return | Record the return without subtracting usable stock again |
| Replacement of previously accepted items | Restore usable stock without increasing original purchase acceptance again |
| Replacement of arrival-damaged items | Increase usable stock and reconcile outstanding purchase quantity |
| Credit for previously accepted items | Record credit without cancelling unrelated purchase quantities |
| Credit for arrival-damaged items | Record credit and cancel the corresponding outstanding purchase quantity |

Original receipt evidence remains unchanged. Returns and settlements are
recorded separately.

Do not separately record inventory damage for the same accepted items before
creating a claim: claim creation already removes them from usable stock.

## Safeguards

- Accepted-stock and arrival-damage claims have separate receipt allowances.
- Earlier claims continue to consume their original receipt allowance,
  including rejected and closed claims.
- Required returns limit replacement and credit settlement quantities.
- Credit amounts cannot exceed saved unit cost multiplied by credited quantity.
- Duplicate operation keys and repeated credit references within a claim
  are rejected.
- Concurrent actions cannot exceed quantity allowances.
- Transactions roll back related changes if saving an audit record fails.
- Closure checks settlement history against saved claim counters.
- Supplier terms and authenticated staff actors are retained.
- After an uncertain request result, refresh the claim and history before retrying.

## API routes

All routes below require authentication and their applicable staff role.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | /session | Current user and permissions |
| GET | /receipts?orderId=ID | Receipts and remaining claim allowances |
| GET | / | Paginated claim list |
| POST | / | Create claim |
| GET | /:id | Claim details |
| GET | /:id/history?type=events | Workflow history |
| GET | /:id/history?type=settlements | Return and settlement history |
| POST | /:id/submit | Record submission |
| POST | /:id/responses | Record supplier response |
| POST | /:id/decision | Approve or reject |
| POST | /:id/returns | Record physical return |
| POST | /:id/replacements | Record replacement |
| POST | /:id/credits | Record supplier credit |
| POST | /:id/close | Reconcile and close |

Prefix these routes with /api/supplier-claims.

## Automated verification

Run from the project root:

    node server/scripts/testSupplierClaimCreation.js
    node server/scripts/testSupplierClaimWorkflow.js
    node server/scripts/testSupplierClaimSettlements.js
    node server/scripts/testSupplierClaimClosure.js
    node server/scripts/testSupplierClaimApi.js

Previously verified results:

- Creation: 12 passed.
- Workflow: 14 passed.
- Settlements: 16 passed.
- Closure: 12 passed.
- API and permissions: 15 passed.
- Total: 69 passed.

The scripts create isolated temporary test databases and remove them afterward.
They require database permissions for that operation.

## Manual interface verification - 17 December 2026

Replacement workflow completed:

- Created a claim for one previously accepted OnePlus Nord screen.
- Recorded submission and supplier response.
- Manager approved replacement with a required return.
- Officer recorded one return and one replacement.
- Manager closed the claim.
- Usable stock changed from 8 to 7, then returned to 8.
- Original purchase order remained accepted 3, outstanding 0.

Credit workflow completed:

- Created a separate claim for one previously accepted defective screen.
- Usable stock decreased from 8 to 7.
- Recorded submission and supplier response.
- Manager approved credit without a required return.
- Recorded one credited item for BDT 2,600.00.
- Manager closed the claim.
- Original purchase order remained accepted 3, outstanding 0.
- Settlement history displayed DEMO-CREDIT-001, quantity 1,
  BDT 2,600.00 and the recording staff member.

Dashboard navigation to Supplier Claims was also verified.
Frontend ESLint and production build passed.
Vite reported a non-blocking bundle-size warning.

Arrival-damage reconciliation, rejection and concurrency cases were covered
by automated tests; they were not part of the manual interface demonstrations above.

## Team integration

Implementation is on branch M2-asif-ahmed-F11.
Team merging and combined application verification remain pending.
