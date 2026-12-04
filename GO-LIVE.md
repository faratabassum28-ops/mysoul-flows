# Go-live: New Order flow, one week in parallel with the Google Sheet (PRD phase 4)

## Day 0 – set up (about 30 minutes)
1. `cd server && npm i && npm run seed`. Note the sign-in and the Shopify link it prints.
2. Sign in as the owner. Check **Settings**: working days and hours, and all company holidays for the year.
3. **Team**: add everyone who does tasks. Names must match the doer names in the flow. Give each person a WhatsApp number.
4. **Flows > New Order > Edit**: change the doers and times to match the real process. Save. (New orders use the new version.)
5. Shopify: add the printed link as a "new paid order" webhook. Keys it should send: `name, phone, email, order_id, product, amount, address` (change the matching under "Start from another app").
6. Send one test order. Check it appears as a task for **Store Ops**, and that sending it twice creates only one order.
7. Turn off "Count this flow in scores" while testing, then back on before day 1.

## Days 1–7 – run both side by side
- Orders keep going into the Google Sheet as today. The app gets the same orders from Shopify.
- Every morning: people finish tasks in the app first, then tick the sheet.
- Every evening, **Team scores > Download list (CSV)** for yesterday. Compare with the sheet:
  | Check | Pass when |
  |---|---|
  | Orders in app = orders in sheet | same count and IDs |
  | Due time of each task | same as sheet (±0 minutes), or the difference is explained (holiday, working hours) |
  | On time / late per person | same totals |
  | Late alerts and reminders arrived on WhatsApp | yes |
- Write each difference in a list. Fix the setting or the app. Do not fix by editing scores by hand.

## Day 8 – decide
Switch the sheet off only when all are true: a week of matching results, no open "Problems starting items", every person finished tasks without help, WhatsApp alerts worked (assigned, 1 hour before, late).

## Before real use (once)
- Set `SECRET`, `MONGO_URL`, `WHATSAPP_URL`, `WHATSAPP_KEY`. Use HTTPS. Back up the database daily and test one restore.
- Move `uploads/` to cloud storage. Create a staging copy and try changes there first.
