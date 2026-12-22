# F16 checkpoint - 22 December 2026

Owner: Amrin Hoque Yeana (M4).
Intended branch: M4-amrin-hoque-yeana-F16, created from completed F15 9cb810d.
The unrelated local F8_RESUME.md edit was to be preserved in a named Git stash before this branch;
confirm the stash before making any change to it. The temporary integration-ui demonstration is separate.

## Implemented

- Evidence-backed warranty claims, source/owner/delivery validation and immutable original snapshots.
- Numeric original warranty duration and documented manual verification of legacy text-only terms.
- Manager/Admin review and transactional creation of real F1 follow-up cases.
- Covered quotation lines at zero charge, normal customer acceptance and real F5 work/quality checks.
- Private evidence, assigned-technician access, withdrawal and customer-visible final outcome/history.
- Labelled development examples and isolated rule/API workflow suites.
- Required teammate F1/F5 dependencies and test-only F7 fixtures credited in F16_DEPENDENCIES.md.

## Verified on the owner's PC

- F4: 118 checks; F8: 40; F15: 46; F16: 49 (19 rules + 30 API/workflow). Total: 253 passed.
- Targeted frontend ESLint and production build passed.
- F16 API fixtures were cleaned from the isolated F16 test database.
- Imported F5 Mongoose update-option deprecation warnings were non-fatal.
- CURRENT browser flow: evidence submission, Covered review, real receipt/assessment, BDT 0 quotation,
  owner acceptance, technician assignment, completed work, failed quality gate, correction/retest,
  Repaired / Ready for return, Admin finalization and customer-visible Resolved/history.
- EXPIRED: reasoned Not covered decision, new BDT 500 labour quote and customer acceptance.
- UNREPAIRED: unavailable with explicit no-warranty reason. Active EXPIRED duplicate also unavailable.
- LEGACY: original 30 days verified from text with basis/confirmation, Covered review and linked follow-up.

All browser work/test results are simulated demonstration records. No real payment, physical repair
or delivery is claimed. F7 zero-balance invoice and F15 eligibility were API-tested; their combined
payment/return-delivery UI was not exercised in this browser session.

## Browser records left for demonstration

| Example | Claim | Linked follow-up | Current state |
| --- | --- | --- | --- |
| CURRENT | WC-2026-8D22262C | RL-2026-7A2A5D9A | Resolved / Repaired, Ready for return, accepted BDT 0 quote |
| EXPIRED | WC-2026-68C0F4AC | RL-2026-B971744C | Not covered, Approved, accepted BDT 500 quote, work pending |
| LEGACY | WC-2026-184FC81C | RL-2026-9D869ED1 | Covered, Submitted follow-up, no receipt or quotation yet |

CURRENT and LEGACY original expiry: 19 January 2027, 18:23:44 Asia/Dhaka.
EXPIRED original expiry: 12 December 2026, 18:23:44 Asia/Dhaka.
The CURRENT follow-up has not yet been delivered back; the options screen correctly prevents a further
claim for that original repair until the received follow-up is delivered back.

## Remaining

1. Apply these documentation updates and inspect git branch/status, diff and unrelated stash.
2. Stage only the reviewed F16 implementation and documented dependencies; exclude .env, credentials,
   uploads, database records and unrelated local changes. Run staged whitespace/diff checks.
3. Commit and push M4-amrin-hoque-yeana-F16, then confirm clean tracking status.
4. Update Jira KAN-20 with the completed feature and verified test results.
5. Later team merge: preserve F16 linkage, quote fields/zero-price guard and canonical RepairCase export.
   Run combined feature/payment screens with the team. No integration-ui source was used here.

No F16 commit or push has been confirmed at this checkpoint. Do not discard the unrelated F8 stash.
No passwords, API keys, private environment values or evidence bytes belong in these notes.
