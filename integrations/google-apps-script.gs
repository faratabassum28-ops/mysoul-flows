// Paste into the Apps Script of a Google Form or Sheet. It only forwards data; all rules live in the app.
const WEBHOOK = "PASTE_THE_LINK_FROM_THE_FLOW_CARD";
function post(d) { UrlFetchApp.fetch(WEBHOOK, { method: "post", contentType: "application/json", payload: JSON.stringify(d), muteHttpExceptions: true }); }
// FORM: Triggers > Add trigger > onFormSubmit > From form > On form submit
function onFormSubmit(e) { const d = {}; for (const k in e.namedValues) d[k] = e.namedValues[k][0]; d.response_id = Utilities.getUuid(); post(d); }
// SHEET: Triggers > Add trigger > onSheetChange > From spreadsheet > On change. Each new row is sent once.
function onSheetChange() {
  const s = SpreadsheetApp.getActiveSheet(), h = s.getRange(1, 1, 1, s.getLastColumn()).getValues()[0], p = PropertiesService.getScriptProperties();
  let last = Number(p.getProperty("last") || 1); const end = s.getLastRow();
  for (let r = last + 1; r <= end; r++) { const v = s.getRange(r, 1, 1, h.length).getValues()[0], d = {}; h.forEach((k, i) => d[k] = v[i]); d.row_id = s.getName() + "-" + r; post(d); last = r; }
  p.setProperty("last", String(last));
}
