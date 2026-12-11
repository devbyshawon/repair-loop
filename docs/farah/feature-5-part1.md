# Feature 5 · Repair execution · Part 1

Feature 5 is **Repair Execution and Quality Verification** (Module 2, member Farah Ulfat Oni). `M1` in the branch name denotes the member, not the module. Work belongs on `M1-farah-ulfat-oni-F5` based on `M1-farah-ulfat-oni` at `ee22a44`.

## Delivered in this commit

- Authenticated `/repairs/execution` workspace with responsive burgundy/cream styling and the shared logo.
- Paginated own/assigned/all repair list, case details and progress.
- Manager/Admin assignment and reassignment of approved cases to active Technicians.
- Latest accepted quotation scope, items and diagnosis available to assigned Technicians and management.
- Add/update stable repair tasks, Pending/In progress/Done/Blocked states, required blocking reasons, progress, work notes and delay reason.
- Saved tasks cannot be removed. Unsaved tasks can be removed before saving.
- Every actual assignment/work change records server actor ID, name/role, timestamp, assigned technician, approved quotation version and a task/work snapshot. No-op saves create no extra audit or version.
- Shared case document `__v` comparison prevents stale forms from overwriting a newer quote, reassignment or work update. Conflicts return 409; refresh before retrying.
- Progress 100 requires all tasks Done but leaves the case In repair; it never marks checks passed or declares a device Ready for return.

## Deliberately next: Part 2

Parts compatibility, atomic inventory consumption, idempotent movement IDs, quality checklists, pass/fail history and final repaired/unsuccessful/unrepairable closure. Those endpoints/actions are not included here. Existing `partsUsed`, checks, checkHistory and other legacy execution fields are preserved by Part 1 writes. Any record already in Quality check or a terminal state remains read-only in this first installment.

## Shared login and access

No new login, token key, role or User model is introduced. The client uses the existing `authService` interceptor and `authSession`; server routes use `authMiddleware.js` and `authorizeRoles.js`. Tokens identify the user; the current DB User decides their role and isActive status.

| Actor | Read | Assignment | Work update |
| --- | --- | --- | --- |
| Customer | Own cases, status/progress only | No | No |
| Technician | Assigned cases, diagnosis/authorised scope/internal work | No | Assigned, active approved repairs only |
| Manager / Admin | All cases | Approved active repairs | Approved active repairs with active assigned Technician |
| Inventory Officer / Delivery Staff | Denied | Denied | Denied |

A role check alone is insufficient: DB queries use `customerUser` or `assignedTechnician`. Other people's direct URLs return 404. Customer responses omit internal work notes, task details, audit history, diagnosis, quotation prices, AI and photos.

## Database and parallel feature branches

`CaseRecord.js` uses a **limited model named ExecutionCaseRecord over the same `repaircases` collection**. This lets F5 start from the shared auth branch without copying F1 code, registering its model twice, or creating a second case database. F1 can continue using its `RepairCase` schema. Reads explicitly select only the fields F5 needs; binary photos/AI are not loaded. Atomic writes allow only `execution`, `status` and/or `assignedTechnician`, increment `__v`, and preserve all other top-level fields.

The F5 branch does not expose F1's intake/quotation pages or endpoints until team integration. Use cases already created and accepted through F1 **in the same private database**. Switching branches does not change the database. This is intentional; no F1 branch/member/main merge is part of this patch. If no case is Approved, prepare one through the F1 branch first, stop its processes, then return to F5 and restart.

For accepted quotes, `validUntil` limits the customer's acceptance window; an already accepted scope does not expire midway through an ongoing repair. A newer Pending/Rejected/superseded quote blocks work. No work starts without confirmed receipt. An unrepairable flag or previously recorded outcome blocks edits. Each execution history is capped at 2 MiB/1000 entries and tasks at 100; limits reject another write without deleting history.

All case writers must respect and increment the same `__v`. Use a separate archive feature rather than bypassing version checks or trimming histories. Parts/stock transactions will be integrated with Asif's existing inventory contract in Part 2; this commit does not create stock models or edit his feature.

## API

Base: `http://localhost:1093/api/execution`. Every request requires the existing `Authorization: Bearer <token>`. PATCH requires JSON. Successful PATCH returns the scoped updated case including its new `__v`.

| Method | Path | Role |
| --- | --- | --- |
| GET | `/cases?page=1&limit=25` | Customer / Technician / Manager / Admin |
| GET | `/cases/:id` | Same, scoped |
| GET | `/technicians` | Manager / Admin |
| PATCH | `/cases/:id/assignment` | Manager / Admin |
| PATCH | `/cases/:id/work` | Assigned Technician / Manager / Admin |

Assignment body:

```json
{"expectedVersion": 0, "technicianId": "<active Technician User _id>"}
```

Work body (use the **latest case `__v`**, not a quote version):

```json
{
  "expectedVersion": 1,
  "execution": {
    "progress": 25,
    "workNotes": "Inspected the charging connector",
    "delayReason": "",
    "tasks": [
      {"title": "Replace charging connector", "status": "In progress", "notes": "Loose connector confirmed", "blockedReason": ""}
    ]
  }
}
```

For an existing task, send its returned `id`. Do not send `updatedAt`, workLog, technician name, partsUsed, checks, outcome or status: those are server-owned or belong to Part 2. New tasks omit `id`. Keep all saved tasks in every update.

## Validation performed

- `cd server && node --test test/execution*.test.js`: 22 tests passed.
- Real shared Express/JWT middleware exercised against isolated user/case repository doubles, including role spoofing, inactive users, scoped lists/direct IDs, reassignment races, stale forms, no-op replay and rejecting terminal-state tampering.
- Model mapping/shape and domain rules covered without a live database.
- Full client build and execution module lint passed.
- An isolated combined F1+F5 tree merged cleanly: 59 non-database tests and its full client build passed; the combined app loads both routers/models targeting the same collection. No member/main/remote merge was performed.
- Browser automation was attempted but the installed Chromium executable is absent and browser download was blocked (403). Interactive visual behavior has **not** been verified here.
- No live Atlas records, actual credentials, Google APIs or remote GitHub branches were modified during these tests. Saving/reloading and RBAC must still be verified in the user's actual app.

## Local smoke test after applying the patch

1. Preserve existing private server/client `.env` files. No new credentials or dependencies are needed for this part. Stop old frontend/backend processes before switching features.
2. Start server from the clone's `server` folder, client from `client`. Backend 1093; frontend 5173. Open `http://localhost:5173/repairs/execution`.
3. Admin: open a physically received case whose latest quote is Accepted; assign Technician A. Check the authorised scope/items/findings.
4. Technician A: open the assigned case, add task, progress 25, work notes, then save. Refresh/reopen: same values and one history entry should remain.
5. Mark a task Blocked: empty reason must prevent saving; a real reason saves. Retain saved tasks. A fake task ID/removed existing task must be rejected.
6. Mark tasks Done, progress 100. Status stays **In repair**, not Ready for return. No QC/parts buttons should exist yet.
7. Two windows with the same case: save one, then save stale changes in the other; second gets 409 and must refresh.
8. Admin: reassign A's case to Technician B. A's list/direct link no longer exposes it; B can view/update. Customer A sees only their own progress and cannot edit. Customer B sees no A case and gets 404 for a direct URL. Inventory Officer/Delivery Staff cannot access APIs.
9. Pending/Rejected/latest revised quotations, missing receipt, inactive assignee, unrepairable/closed/Quality check cases must not accept work updates.
10. Only after review/testing, push the new commit to **F5 only** using GitHub Desktop. PR/merge into member/main is a separate team integration step.
