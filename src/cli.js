// Command line entry point.
//   node src/cli.js examples/barcelona.json          (asks you questions if needed)
//   node src/cli.js examples/rome.json --auto        (no questions, the agent assumes)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { basename } from "node:path";
import readline from "node:readline/promises";
import { loadEnv } from "./env.js";
import { createGeminiModel } from "./gemini.js";
import { createTracer } from "./trace.js";
import { runAgent } from "./agent.js";

loadEnv();

const file = process.argv[2];
const auto = process.argv.includes("--auto");
if (!file) {
  console.log("Usage: node src/cli.js <trip.json> [--auto]");
  process.exit(1);
}

const trip = JSON.parse(readFileSync(file, "utf8"));
let callModel;
try {
  callModel = createGeminiModel({
    apiKey: process.env.GEMINI_API_KEY,
    model: process.env.GEMINI_MODEL || "gemini-3.8-flash",
  });
} catch (err) {
  console.log(err.message);
  process.exit(1);
}
const name = `${basename(file, ".json")}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
const tracer = createTracer({ name });

let ask = null;
let rl = null;
if (!auto && process.stdin.isTTY) {
  rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  ask = (question) => rl.question(`\nAgent asks: ${question}\nYou: `);
}

const result = await runAgent({ trip, callModel, tracer, ask });
rl?.close();

if (result.status === "success") {
  mkdirSync("output", { recursive: true });
  const out = `output/${name}.json`;
  writeFileSync(out, JSON.stringify(result.itinerary, null, 2));
  printItinerary(result.itinerary, trip);
  console.log(`\nItinerary saved to ${out}`);
} else {
  console.log(`Agent stopped: ${result.status}. ${result.reason || result.text || ""}`);
}
console.log(`Trace saved to ${tracer.file}`);
process.exitCode = result.status === "success" ? 0 : 1;

function printItinerary(plan, trip) {
  console.log(`\n${plan.destination}  ${plan.start_date} -> ${plan.end_date}  (${plan.travelers} traveler(s))`);
  console.log(`Transport: ${plan.transport}`);
  console.log(`Stay: ${plan.lodging}\n`);
  for (const day of plan.days) {
    console.log(`${day.date}  [${day.weather}]`);
    for (const a of day.activities) console.log(`   - ${a}`);
    console.log(`   Meals: ${day.meals}`);
  }
  const c = plan.costs;
  console.log(`\nCosts (EUR): transport ${c.transport} + lodging ${c.lodging} + activities ${c.activities} + food ${c.food} = ${c.total}  (budget ${trip.budget})`);
  console.log(`Notes: ${plan.notes}`);
}
