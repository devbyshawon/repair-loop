# F4 - Temporary Replacement-Device Lending and Return

Owner: Amrin Hoque Yeana (M4). Work branch: M4-amrin-hoque-yeana-F4.

## Main application routes

- `/login`: shared login for every role.
- `/dashboard`: Customer accounts receive a loan-device link; Manager/Admin accounts receive a loan-administration link.
- `/loan-devices`: available-device browsing; verified Customers can submit requests and see their own requests and agreements.
- `/loan-administration`: Manager/Admin device-pool management, request decisions, issuing, return receipt, inspection history and overdue monitoring.

The two development HTML entries reuse these same page components. The main application does not require those HTML entries.

## Local setup

Install the client and server dependencies using the repository's package instructions. Use a MongoDB replica set or Atlas because lifecycle operations use transactions.

Configure `server/.env` using the shared server configuration. This checkout uses port 1660 and development database `repairloop_yeana_dev`.

Configure `client/.env.local`:

```env
VITE_API_BASE_URL=http://localhost:1660/api
```

Start these in separate terminals at the project root:

```cmd
npm --prefix server run dev
```

```cmd
npm --prefix client run dev
```

Use the frontend address printed by Vite. Restart Vite after changing its environment configuration. Keep the API's configured frontend origin consistent with that address.

## Shared authentication and access

F4 uses the existing `authSession` utility, `authenticateUser`, `authorizeRoles`, and `ProtectedRoute`. It adds no login system, JWT keys or alternate role fields. Customer operations additionally require a verified email.

| Operation | Access |
|---|---|
| Browse available devices | Public |
| Submit requests, own history and own return requests | Verified Customer; authenticated ownership is enforced |
| Maintain device pool | Manager, Admin |
| Approve/reject requests | Manager, Admin |
| Issue, receive and inspect loans | Manager, Admin |
| Review agreements and overdue loans | Manager, Admin |

Technician, Inventory Officer and Delivery Staff have no F4 administration access. Feature 15 handles transport duties separately. F4 loans work at the centre without a repair case, appointment, invoice or delivery task.

Backend controllers take actor/customer identity from `req.user`. Role claims in client input or a token do not override the shared middleware's current database user.

## Lifecycle

1. A Customer requests an available device.
2. Approval creates an independent agreement and reserves the device atomically. Rejection records a reason without reserving it.
3. Issuing records the server's actual issue time, future due date and handover condition/accessories.
4. A Customer's return request keeps the device issued until physical arrival.
5. Staff receipt moves it to AwaitingInspection and records arrival time.
6. An unaccepted inspection preserves the open loan and its findings. Condition/accessory differences require discrepancy notes.
7. Acceptance closes the agreement, preserves inspection history, restores availability and permits a new loan for that device.

Overdue applies only after the due time to outstanding Issued/ReturnRequested loans. Physical arrival ends outstanding overdue status; late arrival remains recorded.

## Development accounts

Use shared registration/admin account management for ordinary accounts. Local development fixtures are optional:

- `node server/scripts/seedLoanCustomer.js`: creates the dedicated development Customer if absent. Its password is printed only on creation.
- `node server/scripts/seedLoanCustomer.js --reset-password`: explicitly resets that dedicated local Customer's password.
- For the initial Admin, configure the private ADMIN_NAME, ADMIN_EMAIL, ADMIN_PHONE and ADMIN_PASSWORD variables, then run `node src/scripts/seedAdmin.js` from the `server` directory.

Keep generated credentials in a password manager. Private environment files are not project documentation.

## Verification

From the project root:

```cmd
node server/scripts/testLoanSuite.js
npm --prefix client run build
```

The suite runs ten existing service/API scripts sequentially. Each database test requires development configuration, switches to `repairloop_yeana_f4_tests`, and removes only its temporary records. Do not run other F4 test scripts concurrently with the suite: the overdue query tests expect an isolated set of outstanding loans.

For a faculty demonstration, use shared login, follow the dashboard's feature link, and demonstrate both Customer and Manager/Admin workflows. Use separately provisioned accounts to demonstrate role restrictions.

## Manual checks before the final checkpoint

- Customer and Admin/Manager dashboard links open the correct pages.
- A Customer cannot open the administration route; backend role/ownership tests also pass.
- The full request-to-accepted-return flow works, including an unaccepted inspection and retained history.
- Add/edit changes persist after browser reload.
- The available device can be requested again after an accepted return.
- The Overdue filter and exact deadline/late-arrival rules pass the suite.

Keep feature changes on the M4 branch until the team is ready for integration into main.
