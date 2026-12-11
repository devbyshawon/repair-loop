# F4 Resume — 10 December 2026

Branch: M4-amrin-hoque-yeana-F4
Do not merge features or create a pull request yet.

Completed:
- Customer device browsing, requests, request history and agreement view.
- Backend approval, reservation, issuing, returns, inspection and overdue logic.
- Backend device-pool management.
- 47 automated checks passed.
- Staff pool preview displays correctly.
- Adding Nokia G42 in the preview passed.

Next:
1. Test Edit in the staff preview.
2. Test Cancel without saving.
3. Test duplicate device-code rejection.
4. Continue the remaining staff screens.

Integration pending:
- Shawon's manager/staff roles, permissions and staff login.
- Staff API connections and final integration.
- Keep shared authentication code unchanged.

Preview edits are stored in memory and reset on reload.

Project folder:
C:\Users\USER\repair-loop-yeana

Backend: open a terminal in server and run npm run dev.
Frontend: open another terminal in client and run npm run dev.

Customer page:
http://localhost:5173/f4-dev.html

Staff interface preview:
http://localhost:5173/f4-staff-preview.html

Keep server/.env local and private.