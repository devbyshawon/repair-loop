# F15 - Device Pickup, Delivery and Collection Management

Owner: Amrin Hoque Yeana (M4). Branch: M4-amrin-hoque-yeana-F15.
Base: F8 checkpoint 426303f. Locally verified 17 December 2026.

## Current delivery: backend and frontend

Implementation and local verification are complete. Results were supplied from the owner's Windows
checkout on 17 December 2026; browser checks used clearly labelled development examples.

| Verification | Result |
| --- | --- |
| F15 rules/provider fixtures | 21 checks passed |
| F15 database/API integration | 25 checks passed; temporary test records removed |
| F4 regression after receipt-service integration | 118 checks passed |
| F8 regression after app/route integration | 40 checks passed |
| Total automated F4/F8/F15 checks | 204 passed |
| Targeted frontend ESLint | Passed with no reported errors |
| Client production build | Passed after installing Leaflet 1.9.4 |
| Live Geoapify reverse geocoding | Passed with a demonstration pin |
| Browser development flows | All four task types requested, assigned and completed |

The branch still needs final Git diff review, commit and push. Team merge and end-to-end checks
through the actual F1/F5/F7 screens remain separate integration work.

- Customer requests include contact details, coordinates and an explicitly confirmed address.
- Manager/Admin assign or reassign active Delivery Staff and may cancel a pending task with a reason.
- Delivery Staff can see and complete only currently assigned tasks.
- Customers see only their own tasks. Technician/Inventory Officer are blocked.
- Statuses are Pending, Completed and Cancelled; completion times and actors come from the server.
- Assignment, cancellation and completion history is retained. Completed records cannot be overwritten.
- Duplicate handovers and conflicting pending tasks for the same source are prevented by unique indexes.
- No alternative authentication, repair, invoice, payment or loan system is introduced.

## Integration contracts inspected

| Source | Reference commit | Existing data |
| --- | --- | --- |
| F1 | d0ce821 | repaircases: customerUser, intake, quotations, status |
| F5 | 2ff893c | same repaircases: execution outcome, tasks, check revisions and checks |
| F7 | 86de453 | invoices: repairCase, customer, quotationVersion and integer-paisa balances |
| F4 | included in base | LoanAgreement, LoanRequest, LoanDevice and receiveLoanReturn |

These teammate branches are references, not merged code. Native adapters operate on their actual
shared collections without registering a competing RepairCase or Invoice model.
Their real workflows must be exercised together during team integration.

## Transport gates

### RepairPickup

Requires a Customer-linked Submitted case with intake.method Pickup and no existing centre receipt.
Completion means the device has reached the centre and saves transport.pickupCompletedAt/task/actor.
F1 staff still record physical condition and confirm the assessment receipt through F1. F15 does not
invent an assessment, mark checks passed, or bypass that physical-condition confirmation.

### RepairReturn

Requires actual prior centre receipt and one of:
- Ready for return, Repaired outcome, completed tasks and current passed baseline/device-specific checks;
- Quotation rejected with a recorded latest rejection;
- Repair unsuccessful with a documented closure;
- Closed - unrepairable with F1 diagnosis reason or F5 closure reason.

Every non-Void linked invoice must be financially consistent, belong to the same customer, use BDT,
and have zero outstanding balance. A positive latest Accepted quotation also needs its linked settled
invoice; a missing invoice is not treated as proof of payment. Zero-cost repairs and unbilled
quotation rejections/unrepairable assessments do not require an online payment.

Eligibility is rechecked at request, assignment and completion. Transactional writes lock the case
and checked invoices so concurrent edits cannot commit unnoticed during the completion transaction.
Case __v is incremented to respect F1/F5 optimistic concurrency; financial values are never altered.
Later billing changes made by F7 after delivery still need the team's shared workflow policy.

Completion saves transport.returnDeliveredAt/task/actor, deliveredOutcome, quotationVersion and
warrantyTerms for successfully repaired work. Unrepaired delivery gets no repair-warranty terms.
This is the future F16 handoff; F15 does not itself determine warranty coverage.

### LoanDelivery

Request/assignment requires an open matching approved Reserved or Issued agreement.
Before delivery completion, authorised F4 staff must record issue, handover condition and a due date.
F4 controls release/start of the loan; F15 records completion of transport to the customer.
Delivery Staff cannot use transport endpoints to approve loans or choose/overwrite the F4 due date.
Transport does not extend a loan deadline or make it depend on repair progress.

### LoanCollection

Requires an Issued or ReturnRequested agreement whose device is still Issued under that agreement.
Completion means arrival at the centre, not merely pickup from the customer's address.
F15 reuses receiveLoanReturn with the caller's transaction. Task completion and physical receipt
either both commit or both roll back. The device remains AwaitingInspection with activeLoan retained.
Only F4 inspection acceptance can restore availability.

The existing F4 receiveLoanReturn call remains backward-compatible; the only change is support
for a server-internal optional transaction session. Routes never accept a client-supplied session.

## HTTP routes

Base: /api/transport. All routes use shared authentication and live database roles.
Customer endpoints require verified email; manager and assigned-staff duties use their shared roles.

| Method | Path | Role / use |
| --- | --- | --- |
| GET | /options | Customer: own source eligibility |
| POST | / | Customer: create request |
| GET | / | Scoped task history; page/limit/status filters |
| GET | /:taskId | Same ownership/assignment scope |
| GET | /staff | Manager/Admin: active Delivery Staff directory |
| PATCH | /:taskId/assignment | Manager/Admin; expectedVersion, deliveryStaffId |
| POST | /:taskId/complete | Assigned Delivery Staff; expectedVersion, optional notes |
| POST | /:taskId/cancel | Manager/Admin; expectedVersion, reason |
| POST | /reverse-geocode | Customer; latitude, longitude |

Task creation body: type (RepairPickup/RepairReturn/LoanDelivery/LoanCollection), sourceId,
contact {name,phone}, location {latitude,longitude,address,confirmed:true}.
Client-supplied customer, status, audit identities and timestamps are rejected.
Details expose the scoped task's confirmed address and pin, not raw source photographs/financial data.

## Geoapify

Put GEOAPIFY_API_KEY privately in server/.env. No key is included in this update or returned to clients.
POST reverse-geocode uses the fixed official Geoapify reverse endpoint, JSON results, a seven-second
timeout, a bounded five-minute cache and a 30-lookup/minute per-user limit in each server process.
Configuration/provider failures are shown explicitly. Customers can still correct/confirm an address
manually at the selected coordinates. Tests use an injected provider fixture, never fake a live success.

Official references:
https://apidocs.geoapify.com/docs/geocoding/reverse-geocoding/
https://leafletjs.com/reference-1.9.4.html

## Checks from repository root

```cmd
node server/scripts/testTransportSuite.js
node server/scripts/testLoanSuite.js
node server/scripts/testCostComparisonSuite.js
```

F15 database tests require NODE_ENV=development, MONGO_URI naming repairloop_yeana_dev and JWT_SECRET.
They connect to repairloop_yeana_f15_tests on the same cluster, generate temporary fixtures and clean
up only their generated IDs. They do not create demo records in the development database.

The pure rules/provider script covers repair eligibility, money/quality gates, all four transport types,
input validation and safe provider errors/cache. API tests exercise real shared middleware/MongoDB,
assignment scope, duplicate/racing completions, financial rechecks and actual F4 receipt/inspection services,
including a forced failure proving transactional rollback.

After configuring the key, run one actual external API check:

```cmd
node server/scripts/testTransportGeoapifyLive.js
```

The live check makes one request at an explicitly chosen Dhaka demonstration pin, makes no database
changes, and prints only the suggested address. The live check and browser address suggestion were
verified locally; the automated provider fixtures remain separate from these live checks.

## Frontend

Main route: http://localhost:5173/device-transport
Customer, Manager/Admin and Delivery Staff dashboard links open their role-specific view.
The shared route guard blocks other roles. Shared login/session utilities are retained.

Leaflet is pinned to 1.9.4. Install and update the client lockfile with:

```cmd
npm --prefix client install --save-exact leaflet@1.9.4
```

Customers select a device/task, enter contact information, click the interactive map (or enter exact
coordinates), request a Geoapify address suggestion, correct it if needed, and explicitly confirm the
pin/address pairing before submitting. Editing either clears the confirmation. In-flight lookups are
aborted if the pin changes; old responses cannot overwrite the new location.

Leaflet displays OpenStreetMap basemap tiles with visible attribution. Standard browser caching and
referrer behavior are retained. No geolocation/tracking permission, routing API or second API key is used.
If tiles fail, coordinates and confirmed address can still be entered/read. OSM tile policy:
https://operations.osmfoundation.org/policies/tiles/

Manager/Admin can assign/reassign active Delivery Staff and cancel pending tasks with a reason.
Delivery Staff see only assigned tasks and confirm physical handover in a dialog before completion.
Pickup/collection completion means centre arrival. Customer return/delivery completion means physical
handover at the customer address. Eligibility errors appear in the dialog as well as on the page.
All participants can view the stored pin, confirmed address, task status/dates and history within their scope.

```cmd
cd client
node node_modules/eslint/bin/eslint.js src/features/transport src/pages/transport src/App.jsx src/pages/DashboardPage.jsx
cd ..
npm --prefix client run build
```

## Local demonstration records

```cmd
node server/scripts/seedTransportDemo.js
```

This script is development-only and database-name guarded, reuses the existing verified
loan.customer@example.test and active loan.admin@example.test, and creates clearly labelled sample
repair pickup, rejected-quotation return and approved/reserved loan examples. Existing examples are
preserved. It creates no invoice/payment and represents no real assessment or manager decision.
Actual F1/F5/F7 end-to-end workflows must still be checked during team integration.

It creates a local verified Delivery Staff demo account named F15 Demo Delivery Staff at
loan.delivery@example.test with a random hashed password, printing the password only to your terminal.
Save it privately; do not paste it into chat, a report, Git or Jira. Existing different-role/identity/inactive
accounts are not overwritten or promoted. Default reruns preserve the existing delivery password.

For an explicitly requested password reset of this exact local demo account:

```cmd
node server/scripts/seedTransportDemo.js --reset-delivery-password
```

To create a fresh set of demonstration devices/cases after previous tasks are finished:

```cmd
node server/scripts/seedTransportDemo.js --new-example
```

After assignment of the demo loan-delivery task, use the existing F4 loan administration page to issue
the sample reserved loan with a future due date and actual condition/accessories. Delivery Staff can
then complete delivery. The Customer can subsequently request collection. Completing collection puts
the loan/device into AwaitingInspection; Manager/Admin inspect/accept it through F4 as usual.

Sample records stay in development storage for browser testing and are not bundled as database dumps.
The automated suite uses a separate test database and temporary accounts, not these demo credentials.

## Browser verification recorded on 17 December 2026

- Customer dashboard navigation opened the request page; Admin and Delivery Staff views were exercised.
- Map selection/coordinate entry and live address suggestions produced saved address/pin pairs.
- Repair pickup progressed from Customer request to Admin assignment and assigned-staff completion.
- Loan delivery required F4 issue details; staff then completed the customer handover.
- Loan collection completion recorded F4 centre receipt at the same time and left the loan/device
  AwaitingInspection. The pool disabled editing while the loan remained active.
- Admin F4 inspection acceptance closed the agreement as Returned and reported availability restored;
  the original issue, due date, handover details and recorded return condition remained visible.
- The separate rejected-quotation repair-return example completed through request, assignment and handover.
- Task history showed Requested, Assigned and Completed entries. Earlier completed tasks stayed visible
  after signing in as the owning Customer again.

These are development simulations. Browser verification of repair return used the rejected-quotation
example; successful paid repair, unsuccessful repair and unrepairable gates were covered by automated
fixtures. Cancellation/reassignment and unrelated-role denial were automated API checks, not additional
manual browser claims. Actual teammate workflows and the merged application must be tested together.
