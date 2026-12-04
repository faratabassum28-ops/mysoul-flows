// Ready-made flows people can copy in one click. Doers are placeholder names: edit them after copying.
export const F = (label, type = "text", required = true, x = {}) => ({ label, type, required, options: [], save: false, ...x });
export const S = (no, name, doer, tatValue, tatUnit, x = {}) => ({ no, name, doer, tatValue, tatUnit, startFrom: "actual", fields: [], checklist: [], jumps: [], ...x });
export const TEMPLATES = [
  { id: "new-order", name: "New Order", code: "NO", itemName: "Order", description: "Verify payment, pack, dispatch, send tracking, confirm delivery, ask for feedback.",
    dedupeField: "order_id", titleFormat: "{Customer Name} - {Order ID}",
    fieldMap: [["name", "Customer Name"], ["phone", "Phone"], ["email", "Email"], ["order_id", "Order ID"], ["product", "Product"], ["amount", "Amount"], ["address", "Address"]].map(([from, to]) => ({ from, to })),
    steps: [
      S(1, "Verify order and payment", "Store Ops", 2, "hours", { startFrom: "trigger", checklist: ["Amount matches", "Customer details complete"], fields: [F("Payment verified", "yesno"), F("Payment proof", "image"), F("Amount received", "amount")],
        jumps: [{ field: "Payment verified", op: "equals", value: "No", goto: "end", startFlow: "PI" }] }),
      S(2, "Pack the order", "Packing", 1, "days", { fields: [F("Photo of packed order", "image")] }),
      S(3, "Dispatch and add tracking", "Packing", 4, "hours", { fields: [F("Courier", "dropdown", true, { options: ["DTDC", "Delhivery", "Blue Dart"] }), F("AWB number"), F("Dispatch date", "date"), F("Expected delivery date", "date", true, { save: true }), F("Invoice", "pdf")] }),
      S(4, "Send tracking to customer", "Support", 1, "hours"),
      S(5, "Confirm delivery", "Support", 1, "date", { tatField: "Expected delivery date", fields: [F("Delivered", "yesno")], jumps: [{ field: "Delivered", op: "equals", value: "No", goto: "6", startFlow: "DI" }] }),
      S(6, "Feedback and workshop invite call", "Sales", 2, "days", { fields: [F("Rating", "rating"), F("Interested in workshop", "yesno")], jumps: [{ field: "Interested in workshop", op: "equals", value: "Yes", goto: "end", startFlow: "SL" }] }),
    ] },
  { id: "student-onboarding", name: "Student Onboarding", code: "ST", itemName: "Student", description: "Welcome call, course access, first-class reminder, check-in after the first week.",
    titleFormat: "{Student Name}", steps: [
      S(1, "Welcome call", "Support", 4, "hours", { fields: [F("Call outcome", "dropdown", true, { options: ["Connected", "No answer"] }), F("Notes", "long", false)] }),
      S(2, "Send course access", "Support", 1, "days", { checklist: ["Account created", "Welcome message sent"] }),
      S(3, "First class reminder", "Support", 2, "days"),
      S(4, "Check-in after the first week", "Sales", 5, "days", { fields: [F("Rating", "rating"), F("Any problems", "yesno")] }),
    ] },
  { id: "lead-followup", name: "Lead Follow-up", code: "LF", itemName: "Lead", description: "Call the lead, send details, follow up until they decide.",
    titleFormat: "{Name}", steps: [
      S(1, "Call the lead", "Sales", 2, "hours", { fields: [F("Reached", "yesno"), F("Interested", "dropdown", true, { options: ["Yes", "Maybe", "No"] }), F("Next call date", "date", false)],
        jumps: [{ field: "Interested", op: "equals", value: "No", goto: "end" }] }),
      S(2, "Send details", "Sales", 1, "hours"),
      S(3, "Follow-up call", "Sales", 2, "days", { fields: [F("Decision", "dropdown", true, { options: ["Joined", "Not now", "Not interested"] })] }),
    ] },
];
