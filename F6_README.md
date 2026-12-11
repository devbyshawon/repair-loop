# F6 — Purchase Orders and Delivery Reconciliation

## Integration branch

`M2-asif-ahmed-F6-F3-integration`

This branch connects F3 supplier selections to F6 purchase orders.
It includes F3 backend files adapted for this branch.
It has not been merged into the shared main branch.

## Workflow

1. An Inventory Officer creates an F3 requirement linked to an inventory part.
2. Supplier offers are recorded and compared through F3.
3. A Manager selects an eligible offer.
4. An Inventory Officer creates a purchase order from that selection.
5. A different authorised reviewer approves or rejects the purchase order.
6. An Inventory Officer sends the approved order to the controlled test inbox.
7. An Inventory Officer records accepted, damaged, incorrect and missing quantities.
8. Only accepted quantities increase inventory.
9. A Manager may cancel outstanding quantities with an audited reason.

F3 supplier selection and F6 purchase order approval are separate decisions.

## Setup

Install dependencies in both directories:

```powershell
cd server
npm install
```

In another terminal, from the project root:

```powershell
cd client
npm install
```

Copy `server/.env.example` to `server/.env` if a local configuration does not
already exist. Fill in the database, authentication and email settings.

Do not commit `.env` or API keys.

MongoDB must support transactions, such as an Atlas cluster or replica set.

Start the backend from the `server` directory:

```powershell
npm run dev
```

Start the frontend from the `client` directory:

```powershell
npm run dev
```

Local addresses:

- Frontend: http://localhost:5173
- Backend: http://localhost:1660
- Purchase orders: http://localhost:5173/purchase-orders
- Inventory: http://localhost:5173/inventory

Use authenticated accounts with the required project roles.

## Resend configuration

Purchase order emails use:

- `RESEND_API_KEY`
- `PURCHASE_EMAIL_FROM`
- `PURCHASE_TEST_EMAIL`

With the Resend onboarding sender, use the email address associated with the
Resend account as the test recipient. Sending to other recipients requires
appropriate verified-domain setup.

Purchase emails go to the server-configured test inbox, not to the supplier.

Shared authentication emails continue using the existing SMTP configuration.

A Sent status means the provider accepted the request. It does not guarantee
inbox delivery.

An uncertain outcome must be checked against provider activity and matching
email evidence before a Manager records an audited resolution.

## F3 integration

F3 routes are mounted at `/api/supplier-requirements`.

The requirement creation request accepts an optional `partId`.
F6 requires this inventory link, a completed supplier selection and an
eligible selected offer.

The linked part name and compatible device model must match the requirement.

Older F3 requirements without an inventory link are unavailable for F6 orders.
Create a new linked requirement through the supported API.

F3 requirement creation, offer submission, comparison and selection were tested
through API requests. This integration does not add an F3 frontend.

F6 reads the stored selection and copies the offer terms into the purchase
order. Client-submitted prices are not used.

F3 prices in BDT are converted to whole paisa. Fractional paisa values and
unsafe totals are rejected.

## Quantity protection

Pending and approved orders share the requirement's purchasing allowance.

For each selected F3 offer:

Allocated quantity = sum of ordered quantity minus cancelled quantity
across pending and approved orders.

Allocated quantity cannot exceed the required quantity.

Rejected orders release their allowance.
Cancelled quantities release only the cancelled amount.
Accepted deliveries still count toward the requirement.

Concurrent order creation is coordinated through the requirement document
inside a MongoDB transaction.

Existing orders with the same F3 offer reference also count toward the limit.

## Delivery and cancellation rules

Creating, approving, emailing or cancelling an order does not increase stock.

Only accepted delivery quantities increase stock.

Damaged, incorrect and missing quantities remain outstanding until accepted
through a later delivery or cancelled.

Delivery and cancellation submissions use operation keys to reject duplicate
submissions.

Stock changes, receipt records and order quantities are saved transactionally.

Delivery, cancellation and email histories retain audit details.

## Development demo offers

Set both of these to enable the original development fixtures:

```dotenv
NODE_ENV=development
ENABLE_PURCHASE_DEMO_OFFERS=true
```

The fixtures require matching test inventory part codes:

- `TEST-ONEPLUS-NORD-SCREEN`
- `TEST-A14-SCREEN`

Demo offers are separate from F3 selections and are labelled in the interface.

## Automated tests

Run from the project root:

```powershell
node server/scripts/testPurchaseEmailResolution.js
node server/scripts/testPurchaseReceipts.js
node server/scripts/testPurchaseCancellations.js
node server/scripts/testPurchaseF3Integration.js
```

Test counts:

- Email recovery: 9
- Delivery and stock safety: 11
- Cancellation safety: 9
- F3/F6 integration: 13
- Total: 42

These scripts require `NODE_ENV=development`.
Each uses a randomly named temporary database and removes that database
afterward. They do not send real purchase emails.

## Manual verification completed

The F3 integration was exercised with sample quotation data:

- Selected eligible supplier offer.
- Created a purchase order for 3 items, total BDT 7,900.
- Approved the purchase order separately.
- Received the purchase email in the controlled inbox through Resend.
- Accepted all 3 items.
- Confirmed order status Received with zero outstanding quantity.
- Confirmed inventory increased from 5 to 8.

The earlier demo workflow also verified mixed delivery results and cancellation
of the remaining outstanding quantities without removing accepted stock.

## Remaining integration work

Coordinate the final merge with the team.
The shared project and F3 frontend require their own integration checks.
The current demonstration does not place real supplier orders.