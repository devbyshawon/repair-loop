# F16 dependency provenance

These are existing teammate workflows included to make F16 follow-ups runnable on the F15 base.
They are credited dependency code, not newly authored F16 repair/assessment features.
No integration-ui or pre-main source was used.

| Reference | Commit | Use |
| --- | --- | --- |
| F1 | d0ce821abe58294c9f7700ac1fbca9a354333ff8 | Intake, media, quotations and existing client workspace |
| F5 | 2ff893c09c5684faa8b1fd717a8802a8d155d054 | Execution, parts/stock integration, quality and client workspace |
| F9 | a946718367d1a616a3ef1a898d8935672091732c | Reference checked for shared execution and outcome compatibility; not mounted/copied |
| F7 | 86de453924e7a05da8500d5ca99b3df843301ae3 | Unchanged invoice controller/model/calculation test fixtures |

## Imported source files

- `server/src/modules/intake/validation.js` (f1-reference)
- `server/src/modules/intake/RepairCase.js` (f1-reference)
- `server/src/modules/intake/routes.js` (f1-reference)
- `server/src/modules/intake/gemini.js` (f1-reference)
- `server/src/modules/intake/geminiTransport.js` (f1-reference)
- `server/src/modules/intake/access.js` (f1-reference)
- `server/src/modules/intake/quotation.js` (f1-reference)
- `server/src/modules/intake/media.js` (f1-reference)
- `client/src/modules/intake/intake.css` (f1-reference)
- `client/src/modules/intake/IntakeWorkspace.jsx` (f1-reference)
- `client/src/modules/intake/repairloop-logo.svg` (f1-reference)
- `client/src/modules/intake/featureApi.js` (f1-reference)
- `client/src/modules/intake/FeatureOnePanels.jsx` (f1-reference)
- `server/src/modules/execution/workflow.js` (f5-reference)
- `server/src/modules/execution/routes.js` (f5-reference)
- `server/src/modules/execution/parts.js` (f5-reference)
- `server/src/modules/execution/CaseRecord.js` (f5-reference)
- `server/src/models/Part.js` (f5-reference)
- `server/src/models/StockMovement.js` (f5-reference)
- `server/src/services/stockService.js` (f5-reference)
- `client/src/modules/execution/PartsPanel.jsx` (f5-reference)
- `client/src/modules/execution/execution.css` (f5-reference)
- `client/src/modules/execution/QualityPanel.jsx` (f5-reference)
- `client/src/modules/execution/ExecutionWorkspace.jsx` (f5-reference)

F16 integration changes to imported F1 code:
- RepairCase: optional numeric quotation warrantyDurationDays and server-owned warrantyFollowup linkage.
- quotation: validates the duration and preserves covered item quantities at zero charge on new/revised quotes.
- access: exposes the scoped follow-up linkage needed for the quotation workspace.
- FeatureOnePanels: duration field, zero-charge covered-item defaults and original-warranty notice.

Other imported F1/F5 files are unchanged. The shared auth service/session and user/role middleware
remain the base versions. server/src/models/RepairCase.js is a canonical re-export for interoperability.

F7 reference fixtures are under server/test/fixtures/f16-f7. The invoice controller, Invoice model
and invoiceUtils are reference copies with only trailing whitespace normalized; the fixture RepairCase export points to the real F1 model.
The reference invoice route is mounted only by the isolated API test, never in the application.

Preserve the F16 linkage/quotation guard and use one canonical RepairCase model during team merging.
The later combined application still requires actual cross-feature verification.
