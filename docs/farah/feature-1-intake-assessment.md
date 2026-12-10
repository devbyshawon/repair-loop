# Farah — Feature 1 part 1: shared authentication and RBAC

Target: `M1-farah-ulfat-oni` (Member 1), based on central `ee22a44`.
Personal feature source: `farahulfatoni-svg/repairloop` at `4299b61477fc4ea85351f9c06854817b3a8a6428`.

## Scope

Includes intake/customer/device/faults/accessories, persistent condition photos, receipt, manual assessment, estimates and pre-quotation unrepairable closure. Manager/Admin may assign a Technician to assessment. This is case assignment, not the later execution/task feature. The selected logo and burgundy/cream design are retained with scoped CSS.

Gemini/review, quotations/revisions/approval, repair execution, stock consumption and quality verification remain outside this first delivery.

## Shared implementation

Backend reuses `src/middleware/authMiddleware.js` and `src/middleware/authorizeRoles.js`. No new authentication middleware, login, role hierarchy, `Staff` role or `staffRole` field is introduced. The shared authentication middleware verifies the JWT and fetches the current database user; a supplied frontend role or JWT role claim cannot override that user's role or active status.

Frontend reuses `src/utils/authSession.js`, `ProtectedRoute` and the Axios instance exported by `authService.js`. This retains shared `repairloop_token` / `repairloop_user` storage and Remember Me behavior. Protected photos are fetched as authenticated blobs, not by including tokens in URLs. The old standalone `intake.html` entry is removed.

| Operation | Customer | Manager | Technician | Inventory Officer | Delivery Staff | Admin |
| --- | --- | --- | --- | --- | --- | --- |
| Create intake | Own account | Walk-in or validated Customer | No | No | No | All |
| List/read case and photo | Own only | All | Assigned only | No | No | All |
| Receipt/assessment update | No | Manage | Assigned only | No | No | All |
| List technicians; assign/unassign assessment | No | Manage | No | No | No | All |

Record-level query scope uses `customerUser` and `assignedTechnician` references to the shared User model. The server applies scope to lists, details, assessment updates and image retrieval, not just UI buttons. Disallowed roles receive 403; an allowed role querying someone else's case/photo receives 404. Unauthenticated or expired sessions receive 401. Only phase-one fields are returned; photo binary and unrelated legacy workflow/internal fields are excluded from case JSON.

A Customer's identity/contact comes from the authenticated database user. Customer creation cannot forge ownership or assignment. Manager/Admin can provide an optional top-level `customerUser` ID to link intake to an active Customer account; the server validates that account and uses its contact details. Otherwise the case is a walk-in without a linked customer login. Assignment accepts only active Technician accounts or null to unassign.

### Existing personal data

No Atlas migration or live data change was performed. The `repaircases` collection is retained. Legacy cases without owner/assignment references remain accessible to Manager/Admin only; they are **not automatically claimed using matching email/name**. A Customer does not gain access to historical personal records merely by registering with the same email.

Closed or advanced quotation/execution records stay read-only in this first phase. Request whitelists and document-version checks prevent arbitrary updates and stale overwrites. Reassignment increments the version, so a stale Technician assessment cannot overwrite it.

## Local setup

Keep your original personal checkout and its private `.env` separately.

1. In `server/`, run `npm ci`. Copy `.env.example` to `.env` and configure existing central authentication settings.
2. Set `PORT=1093`, `CLIENT_URL=http://localhost:5173`, `SERVER_URL=http://localhost:1093`.
3. Set `MONGO_URI` to your personal Atlas URI **with the same database name**. The personal app called it `MONGODB_URI`; the central server calls it `MONGO_URI`. Keep the actual URI/JWT secret private.
4. Run `npm run dev` inside `server/`. Use one backend process on 1093.
5. In `client/`, run `npm ci`. Set `VITE_API_BASE_URL=http://localhost:1093/api` in private `client/.env`, plus the central `VITE_GOOGLE_CLIENT_ID` as needed. Run `npm run dev`.
6. Open `http://localhost:5173/login`, use the shared login and follow **Repair intake and assessment** from the shared dashboard. Direct URL: `http://localhost:5173/repairs/intake`.

Public registration creates a Customer. Obtain employee access via the existing Admin account/user-management process; no role-escalating seed is included. Use a real team Manager/Admin account for walk-in intake and assignment, or an assigned Technician account to assess.

The updated central baseline now contains `PasswordResetPages.jsx`, and the **full client build passes**. The earlier missing-file limitation and standalone preview instructions no longer apply to this version.

## API contract and Postman

Base: `http://localhost:1093/api`. **All case endpoints require `Authorization: Bearer <token>`**, obtained from the shared `/auth/login`. Import the accompanying Postman collection, set existing account email/password and run Login first. Do not put credentials/tokens into Git.

| Method | Path | Input |
| --- | --- | --- |
| GET | `/cases` | No body; account-scoped results. |
| GET | `/cases/:id` | Actual case ID. |
| POST | `/cases` | Intake JSON, or multipart `case` = JSON string and repeated `photos` = files. |
| GET | `/cases/:id/photos/:photoId` | Actual case and photo IDs, same access scope. |
| PATCH | `/cases/:id` | Assessment JSON with `expectedVersion` from latest `__v`. |
| GET | `/cases/technicians` | Manager/Admin only; active Technician IDs/names. |
| PATCH | `/cases/:id/assignment` | Manager/Admin only; `assignedTechnician` ID or null, plus `expectedVersion`. |

JSON uses `Content-Type: application/json`. Let Postman/browser set multipart Content-Type with its boundary. Creation returns 201, reads/updates 200; invalid input 400; missing/not-visible case/photo 404; stale update or advanced read-only record 409.

Create example (a Customer's contact is replaced with authenticated account contact):

```json
{
  "customer": { "name": "Test walk-in customer", "email": "", "phone": "01000000000" },
  "device": { "category": "Laptop", "brand": "Dell", "model": "Inspiron 15", "reportedFaults": "Does not charge", "accessories": ["Charger"] },
  "intake": { "method": "Walk-in" }
}
```

Assessment example (use actual past receipt time and latest version):

```json
{
  "expectedVersion": 0,
  "intake": { "receivedAt": "2026-11-18T10:00:00.000Z", "physicalCondition": "Scratched charging port" },
  "diagnosis": { "findings": "Loose connector", "recommendedWork": "Replace connector", "estimatedParts": 300, "estimatedLabour": 200, "unrepairable": false }
}
```

Assignment: `{ "expectedVersion": 0, "assignedTechnician": "<active Technician user ID>" }`; use null to unassign. Fetch the latest case/version after an update or 409. Accessory names are trimmed/deduplicated ignoring case (maximum 20). Photos: at most five, 5 MiB each and 10 MiB total, with signature/MIME validation. Existing receipt dates cannot be removed or set in the future. Costs must be non-negative. Server assigns assessment timestamps. Unrepairable closure requires physical receipt and a reason.

## Verification

- Server `npm run test:intake`: **20 tests passed**. These exercise the real shared JWT/role middleware with database/model doubles, including all six roles, owner isolation, technician assignment, protected photos, forged role/owner attempts, inactive accounts, stale updates and validation. They do not prove actual MongoDB persistence.
- Client `npm run build`: **full application build passed**.
- Client `npx eslint src/modules/intake/IntakeWorkspace.jsx src/pages/DashboardPage.jsx src/App.jsx`: passed.
- `npm run test:intake:db` supplies actual temporary MongoDB/reconnect tests with shared authentication. Earlier MongoDB startup attempts were blocked by this environment (CPU detection abort / `open: Operation not permitted`), so real persistence remains unverified here. Run locally; it does not use personal Atlas. First run downloads a MongoDB binary.
- No live Atlas users, records or roles were changed. No remote branch was changed: GitHub credentials are unavailable here.

Manual checks: Customer creates with accessory/photo, refreshes and reopens; another Customer must not access that case/photo. Manager assigns Technician; that Technician records receipt and assessment, refreshes and confirms persistence. Another Technician and Inventory/Delivery roles must be denied. This delivery belongs only on Farah's member branch.
