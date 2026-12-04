// Creates the MySoul company, a few people, and the New Order flow from PRD section 12 (+ its helper flows).
// Run once:  npm run seed      (set MONGO_URL, SEED_EMAIL, SEED_PASSWORD if you like)
import mongoose from "mongoose"; import crypto from "node:crypto";
import { Org, Member, Flow } from "./models.js"; import { F, S, TEMPLATES } from "./templates.js";
const hash = pw => { const s = crypto.randomBytes(8).toString("hex"); return s + ":" + crypto.scryptSync(pw, s, 32).toString("hex"); };
const ALL = Object.fromEntries(["editItems", "createFlows", "viewDashboards", "seeScores", "reassign", "manageSettings"].map(p => [p, true]));
await mongoose.connect(process.env.MONGO_URL || "mongodb://127.0.0.1:27017/mysoul_fms");
if (await Org.findOne({ slug: "mysoul" })) { console.log("MySoul already exists. Nothing changed."); process.exit(0); }
const pw = process.env.SEED_PASSWORD || crypto.randomBytes(5).toString("hex"), email = process.env.SEED_EMAIL || "nitin@example.com";
const org = await Org.create({ name: "MySoul", slug: "mysoul", businesses: ["MySoulStore", "MySoulSchool", "MySoulSpace", "Common"], departments: ["Sales", "Ops", "Marketing", "Support", "Store", "Accounts"], holidays: [{ date: "2026-11-08", name: "Diwali" }] });
const person = (name, mail, department, permissions = {}, role = "member") => Member.create({ org: org._id, name, email: mail, pass: hash(pw), mustChange: true, department, role, permissions });
await person("Nitin", email, "Ops", ALL, "superadmin");
await person("Store Ops", "ops@example.com", "Store", { createFlows: true, viewDashboards: true, seeScores: true, reassign: true, editItems: true }, "admin");
await person("Packing", "packing@example.com", "Store"); await person("Support", "support@example.com", "Support"); await person("Sales", "sales@example.com", "Sales");
const order = await Flow.create({ org: org._id, business: "MySoulStore", ...TEMPLATES[0] });
const small = (name, code, business, doer, parent) => Flow.create({ org: org._id, name, code, itemName: "Item", business, parent, defaults: { doer, tatValue: 1, tatUnit: "days" },
  steps: [S(1, "Look into it", undefined, undefined, undefined, { fields: [F("What happened", "long")] }), S(2, "Close it", undefined, undefined, undefined, { checklist: ["Customer informed"] })] });
await small("Payment Issue", "PI", "MySoulStore", "Support", order._id); await small("Delivery Issue", "DI", "MySoulStore", "Support", order._id); await small("MySoulSchool Lead", "SL", "MySoulSchool", "Sales");
console.log(`\nDone.\n  Sign in:  ${email}  /  ${pw}   (other people: ops@, packing@, support@, sales@example.com, same password)\n  Start New Order from Shopify with a POST to:\n  /api/v1/hook/mysoul/NO?s=${order.webhookSecret}\n  Test it:  curl -X POST "http://localhost:5000/api/v1/hook/mysoul/NO?s=${order.webhookSecret}" -H "Content-Type: application/json" -d '{"name":"Priya","order_id":"1042","phone":"9999999999","email":"p@x.com","product":"Kit","amount":"1499","address":"Hyderabad"}'\n`);
process.exit(0);
