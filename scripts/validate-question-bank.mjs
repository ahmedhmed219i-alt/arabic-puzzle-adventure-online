import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const categories = [
  "أفلام ومسلسلات مصرية",
  "إفيهات وشخصيات من أفلام ومسلسلات مصرية",
  "أغاني ومطربين",
  "أسئلة دينية",
  "كرة القدم المصرية والعالمية",
  "ذكاء وتفكير",
  "ألغاز وفوازير",
];
const manifest = JSON.parse(await readFile(path.join(root, "data", "question-bank-manifest.json"), "utf8"));
const targetTotal = manifest.targetTotal ?? manifest.total;
const complete = manifest.complete === true || manifest.total === 50000;
const normalize = (value) => String(value).normalize("NFKD").toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
  .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/[−–]/g, "-")
  .replace(/[^\p{L}\p{N}-]+/gu, " ").trim();
const normalizeChoice = (value) => normalize(value).replace(/\s*-\s*(?=\d)/g, "-").replace(/\s+/g, "");
const ids = new Set();
const questions = new Set();
const counts = {};
let total = 0;
const errors = [];

for (let i = 0; i < categories.length; i++) {
  const category = categories[i];
  const filename = path.join(root, "data", "questions", `cat-${String(i + 1).padStart(2, "0")}.json`);
  let rows;
  try { rows = JSON.parse(await readFile(filename, "utf8")); }
  catch (error) { errors.push(`${filename}: ${error.message}`); continue; }
  if (!Array.isArray(rows)) { errors.push(`${filename}: expected a JSON array`); continue; }
  counts[category] = rows.length;
  const expected = manifest.counts?.[category];
  if (!Number.isInteger(expected)) errors.push(`${category}: missing expected count in manifest`);
  else if (rows.length !== expected) errors.push(`${category}: ${rows.length} records; expected ${expected}`);
  for (const q of rows) {
    total++;
    if (q.type !== category) errors.push(`${filename}: wrong category for ID ${q.id}`);
    if (!Number.isInteger(q.id) || ids.has(q.id)) errors.push(`${filename}: missing or duplicate ID ${q.id}`);
    ids.add(q.id);
    if (typeof q.q !== "string" || !q.q.trim()) errors.push(`${filename}: empty question at ID ${q.id}`);
    else {
      const key = normalize(q.q);
      if (!key || questions.has(key)) errors.push(`${filename}: duplicate/empty question at ID ${q.id}`);
      questions.add(key);
    }
    if (!Array.isArray(q.a) || q.a.length !== 4 || q.a.some(a => typeof a !== "string" || !a.trim())) {
      errors.push(`${filename}: invalid choices at ID ${q.id}`);
    } else if (new Set(q.a.map(normalizeChoice)).size !== 4) {
      errors.push(`${filename}: duplicate choices at ID ${q.id}`);
    }
    if (!Number.isInteger(q.c) || q.c < 0 || q.c > 3) errors.push(`${filename}: invalid correct answer index at ID ${q.id}`);
    if (typeof q.why !== "string" || !q.why.trim()) errors.push(`${filename}: missing explanation at ID ${q.id}`);
  }
}
if (total !== manifest.total) errors.push(`Total is ${total}; manifest says ${manifest.total}`);
if (complete && total !== targetTotal) errors.push(`Complete bank total is ${total}; expected ${targetTotal}`);
if (errors.length) {
  console.error(`Question bank validation failed (${errors.length} issue(s)):`);
  for (const error of errors.slice(0, 100)) console.error(`- ${error}`);
  if (errors.length > 100) console.error(`… and ${errors.length - 100} more`);
  process.exit(1);
}
const result = { status: complete ? "ok" : "incomplete", total, targetTotal, remaining: Math.max(0, targetTotal - total), uniqueIds: ids.size, uniqueQuestions: questions.size, counts };
console.log(JSON.stringify(result, null, 2));
if (!complete) process.exitCode = 2;
