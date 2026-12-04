import mongoose from "mongoose"; import crypto from "node:crypto";
const { Schema, model } = mongoose;
const Field = new Schema({ label: String, type: { type: String, default: "text" }, required: Boolean, options: [String], save: Boolean, formula: String }, { suppressReservedKeysWarning: true }); // own schema so the option really applies to the nested "save" flag
const Step = new Schema({ no: Number, name: String, doer: String, tatTime: String, tatField: String, tatValue: Number, tatUnit: String,
  startFrom: String, planNext: Boolean, fields: [Field], checklist: [String], jumps: [{ field: String, op: String, value: String, goto: String, startFlow: String }] }, { suppressReservedKeysWarning: true });
const FlowS = new Schema({ org: Schema.Types.ObjectId, name: String, code: String, itemName: { type: String, default: "Item" },
  status: { type: String, default: "live" }, version: { type: Number, default: 1 }, steps: [Step], schedule: Object, countsInScores: { type: Boolean, default: true }, onEndFlow: String, defaults: Object, dedupeField: String, fieldMap: [{ from: String, to: String }], titleFormat: String, business: String, parent: Schema.Types.ObjectId, useGlobalHolidays: { type: Boolean, default: true }, extraHolidays: [String], versions: [{ no: Number, steps: [Step] }], webhookSecret: { type: String, default: () => crypto.randomBytes(12).toString("hex") } }, { timestamps: true });
FlowS.index({ org: 1, code: 1 }, { unique: true }); FlowS.index({ org: 1, name: 1 }, { unique: true });
export const Flow = model("Flow", FlowS);
const ItemS = new Schema({ org: Schema.Types.ObjectId, code: String, flow: { type: Schema.Types.ObjectId, ref: "Flow" }, version: Number,
  title: String, data: Object, status: { type: String, default: "open" }, uniqueKey: String, startedBy: String, deletedAt: Date, prevStatus: String, nextEvent: { type: Number, default: 1 },
  history: [{ code: String, type: { type: String }, who: String, note: String, at: { type: Date, default: Date.now } }] }, { timestamps: true });
ItemS.index({ org: 1, code: 1 }, { unique: true });
ItemS.index({ flow: 1, uniqueKey: 1 }, { unique: true, partialFilterExpression: { uniqueKey: { $type: "string" } } });
export const Item = model("Item", ItemS);
const Task = new Schema({ org: Schema.Types.ObjectId, code: String, item: { type: Schema.Types.ObjectId, ref: "Item" }, flow: { type: Schema.Types.ObjectId, ref: "Flow" },
  stepNo: Number, stepName: String, itemTitle: String, doer: String, plannedAt: Date, actualAt: Date, status: { type: String, default: "open" },
  score: Number, delayMinutes: Number, answers: Object, checklist: [String], step: Object, overdueAt: Date, remindedAt: Date, resolved: Object, notes: String, prevStatus: String, remindAt: Date }, { timestamps: true });
Task.index({ doer: 1, plannedAt: 1 }); Task.index({ status: 1, plannedAt: 1 });
export const TaskM = model("Task", Task);
export const Counter = model("Counter", new Schema({ _id: String, n: { type: Number, default: 0 } }));
export const Org = model("Org", new Schema({ name: String, slug: { type: String, unique: true }, timezone: { type: String, default: "Asia/Kolkata" }, holidays: [{ date: String, name: String }], schedule: Object, defaults: Object, hooks: [{ url: String, events: [String] }], hookSecret: String, businesses: [String], departments: [String] }));
export const Member = model("Member", new Schema({ org: Schema.Types.ObjectId, name: String, email: { type: String, unique: true }, pass: String, twoStep: Boolean, otp: Object, mustChange: Boolean, whatsapp: String, department: String,
  role: { type: String, default: "member" }, permissions: { type: Object, default: {} }, status: { type: String, default: "active" } }, { timestamps: true }));
export const Note = model("Note", new Schema({ org: Schema.Types.ObjectId, member: String, taskCode: String, event: String, text: String,
  read: { type: Boolean, default: false }, status: { type: String, default: "queued" }, attempts: { type: Number, default: 0 } }, { timestamps: true }));
export const Inbox = model("Inbox", new Schema({ org: Schema.Types.ObjectId, flow: Schema.Types.ObjectId, raw: Object, status: { type: String, default: "queued" },
  attempts: { type: Number, default: 0 }, error: String }, { timestamps: true }));
export const FileM = model("File", new Schema({ org: Schema.Types.ObjectId, name: String, type: String, size: Number, by: String }, { timestamps: true }));
export const Audit = model("Audit", new Schema({ org: Schema.Types.ObjectId, who: String, what: String, old: Object, next: Object }, { timestamps: true }));
const DS = new Schema({ org: Schema.Types.ObjectId, date: String, member: String, flow: Schema.Types.ObjectId, due: Number, onTime: Number, late: Number, overdue: Number, delay: Number });
DS.index({ org: 1, date: 1, member: 1, flow: 1 });
export const DailyScore = model("DailyScore", DS);
