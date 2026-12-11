# Farah — Feature 1 part 2: visual observations, review and quotation approval

Apply after the published part-one commit `67be313` on `M1-farah-ulfat-oni-F1`.
This is the second logical Feature 1 commit. It includes no Feature 5 execution, inventory or quality endpoints and changes no central authentication implementation.

## Behavior and permissions

| Operation | Customer | Manager/Admin | Technician | Inventory Officer / Delivery Staff |
| --- | --- | --- | --- | --- |
| Read quotations | Own cases | All cases | Assigned cases | Denied |
| Analyse saved photo or upload; review AI | Denied | Before quotation/closure | Assigned case before quotation/closure | Denied |
| Issue/revise quotation | Denied | Manage | Denied | Denied |
| Accept/reject linked customer quotation | Owner only | Cannot impersonate linked customer | Denied | Denied |
| Record walk-in customer's communicated decision | Denied | Explicit confirmation + communication note required | Denied | Denied |

Every operation uses the central JWT middleware, current database role and case ownership/assignment. Anonymous requests return 401, forbidden roles 403 and another customer's/technician's records 404. Frontend continues using the shared session utility and Axios interceptor. Unreviewed AI observations are not exposed to Customers.

### Visual observations and review

Saved intake photos can be analysed without uploading again. A temporary analysis upload is validated as JPEG/PNG/WebP, maximum 5 MiB, and is not added to the permanent intake photos. The image is sent to Google Gemini only when an authorized user starts analysis. Observations are visible-evidence suggestions, not a diagnosis or proof of hidden faults. A physical inspection and manual assessment remain necessary.

A successful response stores at most 20 observations, source saved-photo ID (if any), analysis ID, model, actor and timestamp. Each observation starts Pending with its original label retained. Review can edit the label and accept/reject each observation; original text, confidence, reviewer and review time are preserved. Quotations require all saved observations to have a completed review. AI itself is optional: manual assessment/quotation can proceed without a successful analysis.

Replacing existing observations requires an explicit replacement choice. Failed or malformed analysis leaves previous saved observations unchanged. Transient network/408/429/5xx errors get at most three attempts with short backoff and jitter, then a useful retry-later message. Provider keys and raw provider errors are never returned/logged. The model is configurable; the default retains the personal project's `gemini-3.8-flash` setting. No paid fallback model is selected automatically.

Edits/assignment made while analysis is running prevent its stale response from being saved. AI is read-only after quotation or closure. Unsaved manual assessment or observation-review drafts block other mutation controls so a new analysis/quotation does not silently discard them.

### Quotation and customer decision

Physical receipt must be saved, non-future, with physical condition and diagnostic findings. An unrepairable case cannot receive a quotation. Quotes contain scope, itemized Part/Labour costs, quantities, a future validity date and warranty terms. Amounts are validated to two decimal places and totals are calculated on the server in cents; client totals are not accepted.

Quotations are versioned snapshots. A revision creates a new Pending version, supersedes an earlier Pending proposal and returns the case to Awaiting approval. An earlier Accepted/Rejected decision remains historical, including its original scope, prices, actor, note and time; its supersededAt is set when revised. Only the latest Pending version can receive a decision. An expired version cannot be accepted. Accept sets Approved; Reject sets Quotation rejected. A later revision always requires a new customer decision.

Linked Customers decide through their own login. Staff cannot accept for them. For an unlinked walk-in, Manager/Admin can explicitly record an actual communicated customer decision with a required note; the stored source says Recorded customer confirmation and retains the staff actor. It is not represented as an online customer action.

Manual assessment/source AI locks once a quotation is issued; revisions change scope/costs through the quotation editor. Cases already in repair/quality/terminal states from a full personal-project database remain read-only in this Feature 1 delivery. Integration with execution-stage rework belongs to the later Feature 5 work; this commit does not mutate execution history.

## Private configuration

Keep the existing personal Atlas connection and database name, JWT secret, admin/test accounts and port 1093. Add these settings to **server/.env**, not client/.env:

```env
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.8-flash
```

Paste the real key from the original working private .env after GEMINI_API_KEY=. Keep an existing working model value if different. Do not replace the whole .env or publish the key. Restart the backend after editing .env. No new npm dependency is needed; Gemini uses Node's built-in fetch and the server REST endpoint. The existing frontend API base remains `http://localhost:1093/api`.

Official references used for the REST request and retries:
- https://ai.google.dev/api/generate-content
- https://ai.google.dev/gemini-api/docs/troubleshooting

## New API contract

Base URL `http://localhost:1093/api`. All requests need `Authorization: Bearer <shared-login-token>`.

`expectedVersion` always means the case document's latest `__v` in **every** new endpoint, not the quotation version. The quotation version is in the response URL path. A stale document, old analysis ID or old quotation version returns 409; reload the case rather than guessing a new version.

| Method | Path | Request body |
| --- | --- | --- |
| POST | `/cases/:id/analyse-image` | JSON `{ "expectedVersion": 2, "photoId": "<saved photo ID>" }`, or multipart `image` file + `expectedVersion` text. Add `replaceExisting: true` (multipart text `true`) only to replace prior analysis. Use a photo ID or file, not both. |
| PATCH | `/cases/:id/ai-suggestions` | JSON `{ "expectedVersion": 3, "analysisId": "<latest analysis ID>", "suggestions": [{ "_id": "<observation ID>", "label": "Physically checked description", "decision": "Accepted" }] }`. Keep every current observation in order; decision Pending/Accepted/Rejected. |
| POST | `/cases/:id/quotation` | JSON example below. Manager/Admin only. |
| POST | `/cases/:id/quotation/:version/respond` | JSON `{ "expectedVersion": 5, "decision": "Accepted", "reason": "I agree" }`. Decision Accepted/Rejected. Walk-in staff recordings also require `customerConfirmed: true` and a non-empty reason. |

Successful mutations return the updated, account-scoped case JSON with a new `__v` (HTTP 200). GET `/cases/:id` includes version history and server-derived UI permissions. JSON uses `Content-Type: application/json`; let browser/Postman generate multipart Content-Type with its boundary.

Quotation example (replace version/date with actual values):

```json
{
  "expectedVersion": 4,
  "scope": "Replace the damaged charging connector",
  "items": [
    { "description": "Replacement connector", "type": "Part", "quantity": 1, "unitPrice": 300 },
    { "description": "Repair labour", "type": "Labour", "quantity": 1, "unitPrice": 200 }
  ],
  "validUntil": "2026-12-20T18:00:00.000Z",
  "warrantyTerms": "90 days on the replaced connector"
}
```

Use `feature1-part2.postman_collection.json` for requests; enter tokens/credentials only locally, not into Git-tracked files.

## Validation results and limits

- `npm run test:feature1` in server: **37 tests passed**, covering part-one regression tests, shared auth/roles/scoping, Gemini request schema/retries/failure preservation, file validation, concurrent reassignment, observation identity/review, price validation, quote history/revisions, expiry, walk-in recording and owner-only approval.
- These HTTP tests use the real shared auth middleware with database/model doubles, and a mocked Gemini provider. They do not prove live Gemini availability or real MongoDB persistence.
- `npm run build` in client: passed. ESLint for all Feature 1 JS/JSX: passed.
- Temporary real-MongoDB suite could not start MongoDB in this execution environment. `npm run test:intake:db` now also includes AI review, typed quotation history/approval persistence across reconnect, and a real optimistic-concurrency check; run locally if supported. No live Atlas data was touched here.
- Live Gemini with the user's private key and save/reopen in the user's Atlas database still need the manual checks below. No credentials were requested or embedded in this package.

## Manual checks after applying

1. Customer A: create an intake with a condition photo. Admin/Manager: open it, assign Technician A if desired, save actual receipt, physical condition and diagnostic findings.
2. Admin or assigned Technician A: Analyse saved photo; review/edit every observation, choose Accepted/Rejected, Save review. Refresh/reopen to check source/review persistence. A provider outage must show an error and retain the previous analysis.
3. Admin/Manager: itemize the quotation, scope, future validity and warranty, then Send for approval. Refresh to check version 1/total persists.
4. Customer A: open the same case, accept or reject the quotation. Customer B must remain unable to open it. Technician cannot issue/accept a quote. Refresh/reopen to check the decision/source/time persist.
5. Admin/Manager: Issue revised quotation. Customer A must decide on the new version; earlier versions remain in history. An expired quote cannot be accepted; a stale request must not overwrite the newer record.
6. Optional walk-in case: Manager/Admin must tick actual customer confirmation and supply a communication note before recording a decision.

Publish this commit only to `M1-farah-ulfat-oni-F1`. Do not merge into the member branch or main automatically.
