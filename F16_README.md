# F16 - Repair Warranty Claims and Follow-Up Resolution

Owner: Amrin Hoque Yeana (M4).
Branch: M4-amrin-hoque-yeana-F16. Base: completed F15 commit 9cb810d.
Prepared 22 December 2026 from the original feature-development source, separately from integration-ui.

## Implementation and verification status

The implementation includes claim/evidence upload, coverage review, linked follow-up repair requests,
private evidence access, progress tracking and final outcomes. Covered prices are enforced through
the real F1 quotation function; actual follow-up work uses F1 intake/approval and F5 execution/quality.

Verified on the owner's PC on 22 December 2026 (terminal output supplied):

| Suite | Passing checks |
| --- | ---: |
| F4 loan suite | 118 |
| F8 cost comparison suite | 40 |
| F15 transport suite | 46 |
| F16 warranty suite: 19 rules/F1 quotation + 30 API/workflow | 49 |
| Total | 253 |

Targeted frontend ESLint and the production client build passed. The F16 API suite used the isolated
F16 test database and reported cleanup of its generated records. Existing imported F5 code emitted
Mongoose deprecation warnings about the `new` update option; the suite completed successfully.
Preparation-workspace rule, syntax, health and route authentication checks also passed.

Manual browser checks completed on the owner's PC using labelled development examples:
- CURRENT: customer submitted recurring fault and evidence; evidence preview worked. Admin recorded
  Covered with the original 30-day expiry, creating one unreceived/unquoted follow-up.
- The real F1 screen recorded receipt/assessment, issued both covered items at BDT 0, and recorded
  the owning customer's quotation acceptance before work.
- Admin assigned the demo technician. That technician saved a completed task and 100% progress.
  A saved failed charging test blocked Ready for return. A subsequent work change reset current
  checks and retained the earlier inspection in history. All three retests passed, then F5 recorded
  Repaired / Ready for return.
- Admin finalized the claim as Resolved from the saved repair. The customer could see the final
  explanation, BDT 0 accepted quotation, unchanged original expiry and four claim-history events.
- EXPIRED: Admin recorded Not covered / Submitted outside period with a reason. The new follow-up
  received a separate BDT 500 labour quotation; customer acceptance changed it to Approved.
  This example remains approved with work pending; it was not completed or invoiced in the browser.
- UNREPAIRED: the options screen excluded it and explained that an unrepaired return creates no
  repair warranty. Duplicate submission against the active EXPIRED claim was also unavailable.
- LEGACY: duration initially required manual entry, documentary basis and confirmation. Admin recorded
  the original written 30-day duration and Covered decision; the original expiry was retained and
  one new Submitted follow-up was created. This example remains unreceived and unquoted.

Browser repairs, test results and uploaded images were simulated demonstration data, not proof of
physical repair. Automated checks cover additional access, rollback, concurrency and input cases.
The browser exercise did not run F7 payment screens, stock consumption or follow-up return delivery;
F7 zero-balance invoicing and F15 return eligibility were covered by the isolated API suite.
Full combined-team application verification remains pending after the later merge.
Git review, commit/push and Jira completion remain pending at this checkpoint.

## Customer and staff workflow

1. A verified Customer selects their original successfully repaired device after an actual F15 return
   completion, describes the recurring fault and attaches 1-3 evidence images.
2. The server verifies the owner, source repair, current passed checks, accepted delivered quotation
   and matching completed RepairReturn task. A returned unrepaired device creates no repair warranty.
3. Manager/Admin records Covered or NotCovered, explains how the fault relates to the original work,
   and records the decision reason. Covered decisions also identify covered original quotation items
   and the covered follow-up scope. Technicians do not decide coverage.
4. The decision creates one linked F1 repair request in Submitted status. It does not invent physical
   receipt, diagnosis, customer quotation acceptance, completed work or passed tests.
5. For Pickup, the Customer requests transport against the new follow-up case through F15. F15
   records centre arrival; F1 still records receipt/physical condition. Walk-in uses F1 receipt directly.
6. Staff assess the follow-up in the existing F1 screen. Its quotation pre-fills covered item prices
   at zero. The same items cannot be deleted, duplicated, reduced or charged in a revision. Extra
   work can be quoted separately; the Customer must accept the current quotation before F5 starts.
7. NotCovered requests also need a new quotation and customer acceptance. They do not gain a waiver.
8. F5 handles technician assignment, work/progress, parts compatibility/consumption and quality checks.
   Previous failed tests remain in the existing F5 history. F16 does not provide an alternate repair editor.
9. Manager/Admin records the final claim outcome from the saved follow-up record. Repaired requires
   current passed checks; Unsuccessful/Unrepairable retain the real outcome. Unstarted work can close
   as NotProceeding only with explicit confirmation, a reason, no accepted quotation or recorded work,
   and no non-void invoice. It cannot be labelled a successful repair.
10. The Customer views the decision, follow-up quotation/progress, final explanation and audit history.
    F15 independently handles return delivery. A received earlier follow-up must be delivered back
    before a further recurring-fault claim is submitted against the original warranty.

A Customer may withdraw an unreviewed claim. Reviewed decisions and submitted evidence cannot be edited.
An active-claim unique index prevents concurrent claims for the same original repair. Review and linked
case creation are transactional. Expected claim/case versions prevent stale forms overwriting work.

## Warranty period and legacy records

New F1 quotations can record warrantyDurationDays (0-1095 whole days) alongside coverage text.
F15 snapshots that duration, the terms and repair scope when return delivery completes. Existing F15
records remain supported; no database backfill or mass migration is performed.

- The period starts at the original F15 return-completion instant.
- Duration uses 24-hour days. Coverage ends at the exact expiry instant.
- Timeliness uses server claim submission time, so a review delayed past expiry does not invalidate
  a claim filed within the period.
- A recorded numeric duration cannot be extended by a reviewer.
- Old text-only quotations are not silently assigned a default period or parsed by a guess. The
  reviewer must record the originally agreed duration, its documentary basis and an explicit
  confirmation that it matches the original text terms. This remains a human coverage assessment.
- Zero-day/undocumented terms cannot receive Covered approval. Expired claims may still be submitted
  for a reasoned NotCovered decision and a separate quotation request.
- Follow-ups refer to the original warranty. They do not automatically restart it or become a new
  original warranty source. New claim eligibility remains tied to the original delivered repair.

The original quotation, original repair history and original delivery date are retained. Internal __v
locking may advance to serialize source reads; it does not rewrite original scope, prices or dates.

## Waived charges and F7 handoff

The linked repair stores a server-owned warrantyFollowup reference to the claim and original repair.
Selected covered item descriptions/types/quantities are retained at unitPrice 0. The F1 quotation
function enforces them on every new/revised quotation; an extra positive-price line needs fresh
customer acceptance. F16 never marks a chargeable quotation accepted on the customer's behalf.

For example, an originally BDT 1,000 covered Part becomes BDT 0 on the follow-up quote. An unrelated
BDT 500 extra Part may be quoted separately and requires approval. A wholly waived quotation totals
BDT 0. The F7 reference invoicing controller then computes a Paid invoice with zero outstanding balance,
without an online payment. Original invoice/payment records are not modified.

The API suite includes unchanged F7 invoice/model/calculation reference fixtures to verify that handoff.
Those fixtures are test-only and are not mounted in the running app. Full team payment/UI integration
still belongs to the later combined application checks.

## Access, evidence and endpoints

Shared authentication and live account roles are retained. Customers require verified email and own
records. Manager/Admin review all claims; Technicians see only claims/evidence linked to repairs
currently assigned to them. Inventory Officer and Delivery Staff cannot access warranty claims.

Evidence uses authenticated multipart upload: 1-3 JPG/PNG/WebP images, at most 2 MB each and 4 MB total.
F1's file-signature checks and filename normalization are reused. Bytes are stored separately in MongoDB,
excluded from JSON and served only through scoped endpoints with private/no-store and nosniff headers.
No external evidence-storage API or new external API key is required.

Base: /api/warranty-claims

| Method | Path | Access / action |
| --- | --- | --- |
| GET | /options | Customer's delivered repair options, including reasons a source is unavailable |
| GET | / | Role-scoped history; page, limit and status |
| POST | / | Customer multipart claim JSON plus evidence files |
| GET | /:claimId | Scoped source snapshot, decision, progress and history |
| GET | /:claimId/evidence/:ordinal | Scoped binary evidence, ordinal 0-2 |
| POST | /:claimId/review | Manager/Admin coverage decision and linked follow-up creation |
| POST | /:claimId/withdraw | Owner withdrawal before review |
| POST | /:claimId/close | Manager/Admin final outcome from the linked repair |

Claim JSON fields: originalCase, fault, followupMethod (Walk-in or Pickup). Identity, decision, status,
prices, timestamps, linkage and results are server-owned and cannot be supplied by the Customer.

Review fields: expectedVersion, decision, reason, scopeAssessment, optional agreedDurationDays,
durationBasis/existingTermsConfirmed for legacy terms, withinOriginalScope, coveredItemIndices and
coveredScope. Closure requires expectedVersion, expectedFollowUpVersion and explanation; unstarted
closure additionally requires notProceedingConfirmed=true.

Frontend routes:
- /repair-warranty: claim submission, coverage review and progress/outcome history.
- /repairs/intake: the existing F1 receipt, assessment and quotation workspace.
- /repairs/execution: the existing F5 technician/work/quality workspace.

## Install and verify from the repository root

Server dependencies add exact multer@2.5.0, already used by the inspected F1 reference. It is middleware,
not an external API. The supplied server package-lock is updated. Client dependencies are unchanged.

```cmd
npm --prefix server install
node server/scripts/testWarrantySuite.js
```

The database suite requires NODE_ENV=development, JWT_SECRET and the original development MONGO_URI
naming repairloop_yeana_dev. It connects to repairloop_yeana_f16_tests on that cluster, uses generated
IDs/emails and removes only its own fixtures. It never seeds the development database or changes
existing user passwords. It uses actual HTTP requests, shared middleware and MongoDB transactions.

After the F16 suite passes:

```cmd
node server/scripts/testLoanSuite.js
node server/scripts/testCostComparisonSuite.js
node server/scripts/testTransportSuite.js
cd client
node node_modules/eslint/bin/eslint.js src/features/warranty src/pages/warranty src/modules/intake src/modules/execution src/App.jsx src/pages/DashboardPage.jsx
cd ..
npm --prefix client run build
```

The API suite checks owner/role/evidence privacy, strict inputs, source/delivery eligibility, active-claim
uniqueness, expiry and legacy review, one transactional follow-up per decision, forced rollback,
actual F1 receipt/quotation/acceptance, zero-balance F7 invoicing, assigned F5 work, failed/repeat quality
checks, final outcomes, F15 return eligibility, withdrawal, changed-source detection and current roles.

## Clearly labelled local browser examples

Run only after database/API tests pass:

```cmd
node server/scripts/seedWarrantyDemo.js
```

The guarded development seed reuses loan.customer@example.test and loan.admin@example.test, and creates
CURRENT, EXPIRED, LEGACY and UNREPAIRED labelled repair/delivery fixtures. Existing fixtures are preserved.
Original examples are zero-cost: no invoice or successful payment is invented. These are synthetic
source records, not evidence of actual repair/delivery actions. Browser follow-up work must use F1/F5.

It creates warranty.technician@example.test (F16 Demo Technician) with a random hashed password printed
only in the local terminal. Existing different/inactive accounts are not promoted or overwritten.
Default reruns preserve the technician password. Explicit maintenance options:

```cmd
node server/scripts/seedWarrantyDemo.js --reset-technician-password
node server/scripts/seedWarrantyDemo.js --new-example
```

Use shared login and /repair-warranty. Save account credentials privately. No .env, credentials or
real evidence is shipped in the update. Existing F4/F8/F15 demo accounts are not reset.

## Dependency provenance and integration

See F16_DEPENDENCIES.md. F1/F5 modules are included from their feature branches because they were absent
from the F15 base. Shared auth/core source was retained; only the required app routes/dashboard links
were added. No files were taken from the temporary integration-ui branch.

Team integration must reconcile common app/routes and F1/F7 RepairCase exports. The canonical
server/src/models/RepairCase.js re-exports F1's actual model; do not register F7's separate same-named
schema alongside it. Preserve the F16 quote fields, warrantyFollowup linkage and price guard when
combining newer F1/F5/F9 changes. Actual combined feature and payment screens need joint verification.
