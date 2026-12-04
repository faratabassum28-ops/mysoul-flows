# MySoul Flows (MERN)
Needs Node 20+ and MongoDB.

    cd server && npm i && npm test      # the 9 TAT cases from PRD 7.4
    npm run dev                         # API on :5000 (MONGO_URL optional)
    cd client && npm i && npm run dev   # http://localhost:5173

Webhook: POST /api/v1/hook/<COMPANY_SLUG>/<FLOW_CODE> with JSON. Add "__key" (e.g. payment_id) to block duplicates.
Not built yet: login + org_id, versions, jumps, Step Board, WhatsApp, holidays UI, daily_scores, Google triggers.

WhatsApp: set WHATSAPP_URL and WHATSAPP_KEY (provider must accept POST {to,text}; adjust send() in server/src/index.js for Aisensy/Wati's exact format). A worker runs every minute: starts queued triggers, marks late tasks, sends 1-hour reminders and the 9:30 am summary. Webhook JSON may include payment_id/order_id/id or __key to block duplicates.

Set SECRET=<long random text> before running. First visit: choose "Set up a new company". Upgrading from the earlier build? Drop the old database first (indexes changed).

Google Form / Sheet triggers: paste integrations/google-apps-script.gs into the form or sheet's Apps Script, set WEBHOOK to the link on the flow card, add the trigger named in the comments.
Form detail syntax in the builder: Label:type(options)*^  types: text long number amount date datetime yesno dropdown rating phone email url. * = required, ^ = save to item.

Files are stored in ./uploads (set UPLOAD_DIR to change; move to S3/Supabase storage for production). Detail types file, image and pdf accept one file up to 10 MB; people can drop, paste a screenshot or choose a file. Files open through links that expire after 5 minutes.

Google sign-in (optional): create an OAuth Web client in Google Cloud, add your site address as an authorised origin, set GOOGLE_CLIENT_ID on the server. People must already be added under Team; Google only proves who they are.
New and reset passwords are starting passwords: the person must choose their own at first sign-in.

First run: ./scripts/check-all.sh   (then GO-LIVE.md)
