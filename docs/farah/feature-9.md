# Feature 9: Failed-Test Rework Management

This branch adds corrective work and repeat inspections to the existing repair-case collection. It uses the team's shared authentication and six DB-backed roles. Its public entry point is `/repairs/rework` and API prefix is `/api/rework`.

## Dependencies and branch scope

This corrected package starts from the existing shared-authentication baseline `ee22a44` shown on the user's F9 branch. Shared login and User files already exist and are not added again. The first patch adds only the missing F9 workflow and shared inventory dependencies. It does not create a second login system or User model.

These dependency files are unchanged from published F5 `2ff893c` and can be shared when the team combines its feature branches:

- `server/src/models/Part.js`
- `server/src/models/StockMovement.js`
- `server/src/services/stockService.js`
- `server/src/modules/execution/workflow.js`
- `client/src/modules/execution/execution.css`
- `client/src/assets/brand/repairloop-logo.svg`

The F5 workflow helper is reused for case scoping, history and inspection invalidation. The F9 branch does not include F1/F5 pages or API registrations. Existing cases are read from the same `repaircases` collection using a deliberately narrow `ReworkCaseRecord` adapter. Never copy data into a separate repair database.

## Workflow

1. A received, approved case fails an F5 quality check. Open rework before recording a final F5 closure.
2. A Manager/Admin or the currently assigned Technician opens the record with a failure reason. The original failed inspection is copied as an immutable source snapshot; F5 inspection history is also preserved. Manager/Admin can select the responsible active Technician; a Technician can only keep the existing assignment.
3. Save corrective tasks, responsible personnel, notes and required inventory parts. Done tasks require actual corrective-action notes; Blocked tasks require a blocking reason. Saved tasks/requirements cannot be deleted. A manager may cancel a part requirement with a recorded reason.
4. Planning checks exact normalized device-model compatibility and reports available stock; it does not reserve or consume stock. Use Feature 2 to replenish actual inventory.
5. Issue parts against a saved requirement and an accepted quotation Part line. Compatibility, stock, requirement quantity and the remaining approved quantity are rechecked on the server. Extra scope/quantity requires renewed F1 approval.
6. All tasks must be Done and required parts fulfilled/cancelled before submitting for repeat testing. Each submission creates a new stable attempt with a work and quotation snapshot.
7. All baseline, original failed-inspection, previously saved and device-specific checks are retained. Every submitted result requires Pass/Fail and supporting notes. The inspector and timestamp come from the server. A completed attempt cannot be edited. If any check fails, corrective work opens again; record changed actions before a new submission. Merely resaving the unchanged plan is rejected.
8. Passing all required repeat tests enables explicit successful closure. The rework and repair case are closed consistently with `execution.outcome = Repaired`, progress 100 and status Ready for return. Changing work, consuming another part or obtaining a new quotation invalidates older passing test eligibility.
9. If repair is unsuccessful/unrepairable, staff supply a reason and close both the rework and case. Pending tests are cancelled, completed failures are retained, and no failed result becomes Pass. No successful-repair timestamp is written.

Final case closures are read-only. This feature does not reopen delivered/terminal repairs or create warranty repairs; Feature 16 owns post-return warranty follow-up. Original failed F5 checks and all repeat attempts remain available in their history. Use an active failed test case for the manual demo, not the earlier Ready for return case.

## Approved scope handoff

Manager/Admin can pause rework with a reason. The repair case enters `Assessing` and F9 records the previous quotation version. Issue the revised quote through Feature 1 and obtain the linked customer's acceptance. F9 requires a strictly newer accepted version and a reviewed/saved corrective plan before work can resume. A pending/rejected quotation does not authorise repair.

On separate branches: stop both processes, switch to F1, restart, issue/accept the quote; then stop both, switch back to F9 and restart using the same private database settings. The case and rework data persist across branch switches. When the team integrates its routes, no branch switch is needed.

`execution.outcome = Rework pending` reserves the active repair for F9. Published F5 already rejects editing when its outcome is non-Pending. This avoids F5 work/QC/outcome endpoints bypassing rework's repeat-test gate. F1 quotation writes update their own fields and preserve this marker and the separate rework object.

Earlier F5 and F9 part issues share `execution.partsUsed`. Both features count existing consumption against the approved line, including earlier quotation versions with the same part ID or approved description; a new quotation version alone never resets the allowed quantity. A generic Part description requires staff's explicit scope mapping and note; it does not provide automatic SKU-to-quotation matching.

## Access and persistence

- Customer: own rework status, attempt count, last test result and final outcome/reason only. No internal tasks, check notes, diagnosis, inventory costs or work history.
- Technician: assigned cases only. Assignment changes revoke the old Technician's access.
- Manager/Admin: all cases; reassignment, part cancellation and revised-quotation handoff.
- Inventory Officer and Delivery Staff: no F9 access.

JWT claims cannot override the current DB User role or active status. Every mutation uses the shared case `__v` expectedVersion and a scoped compare-and-swap update. User-supplied actors/timestamps/costs are rejected.

Stock is changed only through the team's `applyStockMovement` service. A single MongoDB transaction writes the Part balance, immutable `REPAIR_ISSUE` movement and scoped case update. There is no non-transactional fallback. The unique movement key is `f9:<caseId>:<operationId>`. Retrying an equivalent operation does not decrement stock again; changing its payload conflicts. Replay still checks current case ownership/assignment. Keep the operation UUID/payload unchanged after an uncertain response. Refresh and check history before intentionally issuing a new part.

Limits: 100 corrective tasks, 50 part requirements, 30 repeat attempts, 50 checks per attempt, 300 rework history events, existing F5 history limits, 1,000 part issues, and a combined 4 MiB case-history bound. Updates fail before exceeding limits; history is not silently trimmed.

Delivery completion and payment clearance are outside F9. Ready for return does not mark a delivery complete or bypass an outstanding invoice.

## API

Base: `http://localhost:1093/api/rework`. All requests use the existing Bearer token. JSON writes use `Content-Type: application/json`. Use actual case/part/user IDs and the most recent returned `__v` for `expectedVersion`.

| Method | Endpoint | Action |
|---|---|---|
| GET | `/cases?page=1` | Scoped queue, 25 records per page |
| GET | `/cases/:id` | Scoped case/rework detail |
| GET | `/technicians` | Active technicians for staff |
| POST | `/cases/:id/open` | `{expectedVersion, technicianId, reason}` |
| PATCH | `/cases/:id/plan` | `{expectedVersion, technicianId, tasks, requiredParts, notes}` |
| GET | `/cases/:id/parts?search=&page=1` | Inventory compatibility/stock lookup |
| POST | `/cases/:id/parts/consume` | Transactional issue; see collection |
| POST | `/cases/:id/submit` | `{expectedVersion}` |
| POST | `/cases/:id/inspection` | `{expectedVersion, attemptId, checks}` |
| PATCH | `/cases/:id/requote` | `{expectedVersion, reason}`; Manager/Admin |
| PATCH | `/cases/:id/outcome` | `{expectedVersion, outcome, reason}` |

Task input: `{id?, title, status, action, blockedReason}`. Use server IDs for existing tasks. Part requirement input: `{id?, partId, quantity, reason, cancelled, cancellationReason}`. Inspection check input: `{name, result, notes}`. Allowed final outcomes: Repaired, Unsuccessful, Unrepairable. GET responses carry the stable requirement/attempt IDs needed by subsequent writes. The included Postman collection has examples and saves response versions/IDs for the next request. Read it before sending writes.

## Verification

Run from project root:

```sh
node --test server/test/feature9*.test.js
```

19 F9 automated tests passed (domain validation, real shared JWT middleware with isolated model doubles, scoped HTTP requests, CAS rejection, stock service transaction contracts, replay/rollback contracts, repeat attempts and closure). The real MongoDB test is optional and skipped by default. A local replica-set launch was attempted here but the database process exited with code 100, so actual MongoDB transaction execution was not verified here. No user's Atlas credentials/data were accessed.

To run the real transaction suite against an authorised test replica set, set `F9_TEST_MONGO_URI` privately and run from server:

```sh
RUN_F9_MONGO_TESTS=1 node --test test/feature9-mongo.test.js
```

It overrides the database name to a unique `repairloop_f9_test_<UUID>`, checks that name before dropping it, and tests committed issues, concurrent same-key retry, case-CAS rollback and competing last-unit issues. The DB user needs permission to create/drop that isolated test database. It never selects the application database name.

The standalone and composed F1/F5/F9 frontend production builds passed. Targeted F9 ESLint passed. In the composed tree, existing F1/F5 and F9 non-live regression tests passed (106 pass; 2 optional database suites skipped). This is a composed integration check, not a merge into any user's branch. Full interactive browser verification could not run because the available Chromium wrapper lacked its executable and browser installation was blocked. Manual UI testing is still required.

## Manual acceptance checks

1. In F5, save a failed quality checklist on an active received/approved case. Do not close that test case. Confirm the failed notes persist after refresh.
2. Switch to F9 and use `/repairs/rework`; open the case with a reason and active Technician. Verify the original failed checks are displayed.
3. Save a corrective task as Blocked without a reason: reject. Supply a reason and save; refresh retains the task and personnel. Mark Done only after entering corrective-action notes.
4. If parts are needed, add a compatible requirement, map to an approved Part line and record one unit. Refresh: one saved issue and stock reduced by one. Incompatible, insufficient-stock and excess-approved-quantity requests must reject. Retry the same operation ID: still one issue.
5. Submit repeat tests. Save one Fail with notes: successful closure remains unavailable. Earlier failure notes remain in history.
6. Save changed corrective actions and submit again. Pass every required test with notes, then explicitly close successfully. Refresh retains Ready for return and both failed/passed attempts.
7. On another test case, close unsuccessful/unrepairable with a reason. Failures remain and there is no repaired timestamp.
8. Log in as the other Technician / Customer B: direct case URL must show Repair case not found. Own Customer gets status only and cannot POST changes.
9. Manager requests revised scope. F9 locks work until a newer F1 quotation is accepted and the corrective plan is reviewed. Old passing results cannot close the new scope.

After successful manual testing, publish/push only `M1-farah-ulfat-oni-F9`. No member/main merge or PR is created by these patches.
