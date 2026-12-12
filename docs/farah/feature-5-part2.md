# Feature 5 · Parts consumption and quality verification

Branch: `M1-farah-ulfat-oni-F5`, on top of published Part 1 + original UI restoration (`ec9f12f`). No member/main merge is included. No new production dependencies or environment variables are needed. The original sidebar, Work queue, case header, typography and execution form are retained; functional quality/parts sections use the existing checklist/card styles.

## Completed behavior

- Shared-inventory parts search with exact normalized device-model compatibility, availability and recorded BDT unit cost.
- Transactional stock issue, stock movement and case consumption record, with server actor/cost/quote snapshots and idempotent operation IDs.
- Required baseline and repair-specific quality checks, Pending/Pass/Fail results, supporting notes, inspector and attempt history.
- Completed tasks + 100% progress + all current tests Pass are required for successful Ready for return closure.
- Unsuccessful/Unrepairable closure requires a reason and retains actual progress, tasks, Fail/Pending checks and history. It does not fabricate passes or a success timestamp.
- Manager/Admin can pause approved work for a revised F1 quotation. Repair work remains blocked while the case is Assessing/Awaiting approval/Rejected. A new accepted quotation unlocks it, with renewed quality verification required.
- Physical work changes and parts issues invalidate current checks to Pending while retaining earlier observations in inspection history. Quote-version/work-revision tags prevent old passes from satisfying a new repair.

## Central inventory reuse

These files are copied **byte-for-byte, unmodified** from the team's F2 branch `7b5a338774fef357768d6fa8c37225e9dcbb9b4a`:

- `server/src/models/Part.js`
- `server/src/models/StockMovement.js`
- `server/src/services/stockService.js`

They are included as shared dependencies so F5 can run independently before branch integration. F2/F6 use the same file contents, collections (`parts`, `stockmovements`) and movement service; these are not a parallel inventory. F5 calls `applyStockMovement(..., session)` with `type: REPAIR_ISSUE`, positive quantity, actual actor, case reference and unique operationKey. No F2 UI/controller/authentication is copied and no teammate branch is edited.

Legacy personal `RepairLoopPart` / `repairloopparts` records are not automatically migrated to the central `Part` schema. If only those old demo parts exist, the new selector is empty until F2 adds stock or the explicit demo script below is used. Do not migrate by renaming collections or copying balances without movements.

### Consumption contract

1. Shared live-user JWT role check, case ownership/assignment scope, expected `__v`, active Technician, receipt and accepted latest quote.
2. Chosen inventory ID must exist and `compatibleModels` must exactly match normalized case model or `brand + model`; no substrings/wildcards. This follows the central model-string contract (which has no separate brand/category tuple).
3. Link to a real Part line (not Labour) and state how the physical part matches the accepted work. A privileged staff confirmation is required because F1 quote items are descriptions rather than inventory foreign keys.
4. Enforce available stock and remaining approved quantity. Same-version use is counted by line index; earlier approved versions are counted when the inventory Part ID or normalized approved description matches, so revising price does not reset consumed quantities. Use unique Part-line descriptions. Unmapped legacy consumption blocks further issues until reviewed; the feature does not silently invent mappings.
5. In one replica-set transaction: invoke the shared stock service, create REPAIR_ISSUE movement, append consumption and audit snapshot, and compare-and-increment case `__v`. An exception aborts all three records. Transactions are required; there is no unsafe standalone fallback.
6. Replaying the same operationId and same payload returns the current scoped case without another issue, even after the case advances. Changing the part, quantity, quotation version/line or scope note with that key returns 409. The key is namespaced by case ID. Current role/assignment is still checked before replay.

A network failure can leave the client unsure whether a transaction committed. The UI retains the identical payload/key for Retry and freezes its fields. Refresh and inspect recorded consumption before starting another issue. Unique movement indexes are initialized before the first transactional operation.

## Quality and history

Baseline checks: Power-on and charging, Core functionality, Final visual inspection. Add appropriate device/repair tests as required, e.g. Touchscreen accuracy or Camera focus. Every saved check is required for success and cannot be deleted/renamed. Unsaved added rows can be removed. Pass and Fail require supporting notes. Every changed inspection stores current inspector and previous non-Pending results in history.

Quality can be saved after all tasks are Done and progress 100. It sets the case to Quality check, not Ready for return. Final Repaired uses saved state only and requires current `checksWorkRevision` and `checksQuotationVersion`. Editing tasks/work notes/progress/delays or recording a part resets the checklist and increments the work revision. Prior Pass/Fail results remain available for future Feature 9 rework integration. Formal Feature 9 rework records are not created here.

Successful closure sets `execution.readyForReturnAt`, `completedAt`, `closedAt` and `closedBy`; unsuccessful closure records only actual outcome/reason/closed time. All terminal states are read-only. Delivery and payment clearance remain their respective features; F5 never marks delivery complete.

The existing capacity limits remain: 100 tasks, 50 tests, 200 archived inspection snapshots, 1000 work-log entries, 1000 part issues and approximately 2 MiB execution data. Reaching a limit rejects the next update, without trimming evidence. Partial inspection snapshots have a `complete` flag so future reports can distinguish them from fully recorded inspections.

## Shared RBAC

All routes use the existing auth middleware and roles. Customer can read only their own status/progress/final reason; no internal tasks, checks, stock cost or history. Technician sees and updates assigned cases only. Manager/Admin manage all approved cases. Inventory Officer/Delivery Staff cannot invoke execution APIs. Assignment/quote/work changes share the same case `__v`. No client-supplied actor, stock balance, cost, history, completion timestamp or final status is accepted.

## API additions

Base `http://localhost:1093/api/execution`. Existing Bearer token and JSON body. Success returns updated scoped case JSON (except paginated parts list).

| Method | Path | Body / role |
| --- | --- | --- |
| GET | `/cases/:id/parts?search=&page=1&limit=25` | Assigned Technician / Manager / Admin |
| POST | `/cases/:id/parts/consume` | Same roles, request below |
| PATCH | `/cases/:id/quality` | Same roles: `{expectedVersion, checks:[{name,result,notes}]}` |
| PATCH | `/cases/:id/outcome` | Same roles: `{expectedVersion, outcome, reason}`; outcome Repaired / Unsuccessful / Unrepairable |
| PATCH | `/cases/:id/requote` | Manager/Admin only: `{expectedVersion, reason}` |

Parts request example (use actual current case version, stock ID and quote line):

```json
{
  "expectedVersion": 4,
  "partId": "<Part._id from this case's parts endpoint>",
  "quantity": 1,
  "operationId": "<unique UUID, reused unchanged on retries>",
  "quotationVersion": 1,
  "quotationItemIndex": 0,
  "withinApprovedScope": true,
  "scopeNote": "Stock screen matches the accepted replacement-screen item"
}
```

`quotationItemIndex` is zero-based in the full items array. Do not use the case ID as partId. `expectedVersion` is the case's `__v`, not quotationVersion. Quantities are whole numbers 1–1000, bounded by remaining approval/stock. Quality/final requests cannot include tasks, history or client timestamps; save work separately.

## Optional fixture for an empty personal inventory

Run **only if demonstration stock is needed**, from the working clone's server folder:

```bash
node src/scripts/seedExecutionDemoParts.js --case <actual-case-id> --confirm-demo
```

Uses existing private MONGO_URI and ADMIN_EMAIL; the email must identify a current active Admin/Manager. Requires Atlas/replica-set transactions. It creates at most two case-specific `F5-DEMO-<case suffix>-MATCH/OTHER` codes through the shared schema and OPENING movement service: compatible stock 3 and incompatible stock 2, unit cost 300 BDT. Existing codes are left alone and stock is never reset. It does not create users, approve quotes, modify cases or move legacy data. It does not run at startup. Do not seed the central shared database unless those demo records are intended there.

## Verification

- `node --test test/execution*.test.js`: **45 tests passed, 1 optional real-database suite skipped**.
- Shared Express/JWT middleware, all original Part 1 tests, exact compatibility, stock/scope limits, same-key retries, rolled-back repository updates, invalidation/history, closure gates, scoped HTTP QC/outcome, and revision handoff covered.
- Repository/transaction doubles test the service contract; they do **not** prove real MongoDB transaction behavior.
- Full frontend build, execution JSX lint, app/module load and seed-script syntax checks passed.
- A real MongoMemoryReplSet was attempted with MongoDB 7.0.24. This environment's mongod exited with `open: Operation not permitted`; that database check did **not pass**. No live Atlas credentials/database were used.
- A temporary combined F1+F5 copy built successfully; 82 non-live tests passed and the optional Mongo suite was skipped. The F2 source files are byte-identical, but combining the full F2 branch still has existing app/router-registration conflicts for team integration; this patch does not merge that branch.
- No usable browser binary here; interactive UI tests and visual confirmation are still required locally.

The optional real suite always chooses a fresh random database named `repairloop_f5_test_<UUID>` and drops only that exact generated database. It requires DB-user permission to create a test database and a replica-set URI. From server, if authorized to create this isolated test DB:

```bash
RUN_F5_MONGO_TESTS=1 node -r dotenv/config --test test/execution-mongo.test.js
```

It uses private F5_TEST_MONGO_URI or existing MONGO_URI as the server address, overriding the database name; no application collection is used. Tests cover actual commit/retry, forced case-write rollback, same-key concurrency and two cases competing for the last stock unit. A standalone mongod will fail this suite. Do not call the skipped suite a pass.

## Manual acceptance after apply

1. Preserve private .env and existing original layout; restart F5 server/client. Use a received Approved case assigned to Technician A. Latest quote needs a Part item for stock consumption. A labour-only quote cannot authorize inventory use.
2. If needed, explicitly seed the case-specific demo parts. Check compatible/incompatible option flags. Copy actual stock `_id` from API only if using Postman.
3. Select compatible stock, approved Part line, quantity 1 and scope explanation; confirm scope and record. Refresh: same consumption entry, stock 3→2 and matching movement should persist. Retry identical operationId in Postman: still 2 and one movement. Changed payload/same key: 409. Incompatible/out-of-stock/over-budget: rejected.
4. Save tasks Done and progress 100. Baseline tests appear alongside custom tests. Save one Fail with notes: Ready for return remains disabled. Keep actual results; optionally close unsuccessful with a reason on a separate test case, checking failure survives refresh.
5. Retest all required checks Pass with real supporting notes, save quality, then Mark ready for return. Refresh: status Ready for return, Repaired outcome, server timestamp and read-only form.
6. Before closure, change work or consume another approved part: old QC goes to history, active results reset Pending and retesting is required. Add a repair-specific test and verify it cannot be omitted to bypass success.
7. Manager can pause for revised quotation with reason. Status Assessing blocks F5. Switch to F1 (restart processes), issue revised quote, Customer accepts; return to F5 and verify current scope plus renewed testing. Same-description/same-stock consumed quantities carry forward into the approval cap.
8. Customer B and unassigned Technician direct URLs cannot access case. Customer A sees only own status/outcome, no internal notes/cost/checks. Stale saved forms get 409, including stale approval/assignment.
9. After review/manual verification, push only F5 through GitHub Desktop. PR/member/main merge is a separate team integration step.

References for transaction mechanics: https://mongoosejs.com/docs/transactions.html and https://www.mongodb.com/docs/manual/core/write-operations-atomicity/ .
