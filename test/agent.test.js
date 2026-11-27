// Tests run WITHOUT the real AI: a "fake model" replays a script of tool calls.
// This checks the tools, the error handling and the agent loop itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runTool, validateItinerary } from "../src/tools.js";
import { runAgent } from "../src/agent.js";

const quietTracer = { file: null, log: () => {} };

function fakeModel(script) {
  let i = 0;
  const seen = [];
  const callModel = async ({ contents }) => {
    seen.push(contents.at(-1));
    const next = script[i++] ?? { text: "I am done." };
    const parts = next.calls
      ? next.calls.map(([name, args], n) => ({ functionCall: { id: `call-${i}-${n}`, name, args } }))
      : [{ text: next.text }];
    return { content: { role: "model", parts } };
  };
  return { callModel, seen };
}

const trip = { origin: "Prague", destination: "Barcelona", start_date: "2027-04-10", end_date: "2027-04-11", travelers: 1, budget: 400 };

const goodPlan = {
  destination: "Barcelona", start_date: "2027-04-10", end_date: "2027-04-11", travelers: 1,
  transport: "Ryanair 06:00", lodging: "Hostel One Paralelo",
  days: [
    { date: "2027-04-10", weather: "sunny", activities: ["Park Guell"], meals: "Tapas" },
    { date: "2027-04-11", weather: "sunny", activities: ["Sagrada Familia"], meals: "Market" },
  ],
  costs: { transport: 62, lodging: 32, activities: 36, food: 70, total: 200 },
  notes: "test",
};

test("unknown destination returns an error with a hint", async () => {
  const r = await runTool("get_weather", { destination: "Lisbon", start_date: "2027-01-01", end_date: "2027-01-02" }, {});
  assert.match(r.error, /No data/);
  assert.match(r.hint, /Barcelona/);
});

test("bad date format returns an error", async () => {
  const r = await runTool("get_weather", { destination: "Rome", start_date: "10.4.2027", end_date: "2027-04-12" }, {});
  assert.match(r.error, /YYYY-MM-DD/);
});

test("hotel search with too low a price returns the cheapest option as a hint", async () => {
  const r = await runTool("search_hotels", { destination: "Rome", max_price_per_night: 30, nights: 2 }, {});
  assert.match(r.error, /No lodging/);
  assert.match(r.hint, /45/);
});

test("plan_days puts the right number of activities on each day", async () => {
  const r = await runTool("plan_days", {
    destination: "Barcelona", start_date: "2027-04-10", end_date: "2027-04-11", pace: "relaxed",
    attraction_names: ["Sagrada Familia", "Park Guell", "Picasso Museum", "Gothic Quarter walk"],
  }, {});
  assert.equal(r.days.length, 2);
  for (const day of r.days) assert.ok(day.activities.length <= 2);
});

test("validator rejects a plan over budget and a wrong total", () => {
  const over = { ...goodPlan, costs: { transport: 300, lodging: 100, activities: 0, food: 50, total: 400 } };
  const problems = validateItinerary(over, trip);
  assert.ok(problems.some((p) => p.includes("add up")));
  const pricey = { ...goodPlan, costs: { transport: 300, lodging: 100, activities: 0, food: 50, total: 450 } };
  assert.ok(validateItinerary(pricey, trip).some((p) => p.includes("over the budget")));
});

test("agent loop: recovers from a tool error, then finishes with an accepted itinerary", async () => {
  const { callModel, seen } = fakeModel([
    { calls: [["search_hotels", { destination: "Barcelona", max_price_per_night: 10, nights: 1 }]] },
    { calls: [["search_hotels", { destination: "Barcelona", max_price_per_night: 40, nights: 1 }]] },
    { calls: [["submit_itinerary", goodPlan]] },
  ]);
  const result = await runAgent({ trip, callModel, tracer: quietTracer });
  assert.equal(result.status, "success");
  assert.equal(result.steps, 3);
  // The error was sent back to the model as a functionResponse with the same id.
  const errorTurn = seen[1].parts[0].functionResponse;
  assert.equal(errorTurn.id, "call-1-0");
  assert.match(errorTurn.response.error, /No lodging/);
});

test("agent loop: a rejected itinerary is sent back so the model can fix it", async () => {
  const bad = { ...goodPlan, costs: { ...goodPlan.costs, total: 999 } };
  const { callModel } = fakeModel([{ calls: [["submit_itinerary", bad]] }, { calls: [["submit_itinerary", goodPlan]] }]);
  const result = await runAgent({ trip, callModel, tracer: quietTracer });
  assert.equal(result.status, "success");
  assert.equal(result.steps, 2);
});

test("agent loop: ask_user without a user returns a note instead of hanging", async () => {
  const r = await runTool("ask_user", { question: "Which city?" }, { ask: null });
  assert.equal(r.answer, null);
});

test("agent loop: stops cleanly at the step limit", async () => {
  const forever = Array.from({ length: 20 }, () => ({ calls: [["get_weather", { destination: "Rome", start_date: "2027-05-01", end_date: "2027-05-01" }]] }));
  const { callModel } = fakeModel(forever);
  const result = await runAgent({ trip, callModel, tracer: quietTracer, maxSteps: 5 });
  assert.equal(result.status, "max_steps");
});

test("agent loop: model that never submits is nudged once, then stops", async () => {
  const { callModel } = fakeModel([{ text: "Here is your plan..." }, { text: "Done." }]);
  const result = await runAgent({ trip, callModel, tracer: quietTracer });
  assert.equal(result.status, "no_itinerary");
  assert.equal(result.steps, 2);
});

test("agent loop: API failure ends with status error", async () => {
  const callModel = async () => { throw new Error("Gemini API 429: quota"); };
  const result = await runAgent({ trip, callModel, tracer: quietTracer });
  assert.equal(result.status, "error");
  assert.match(result.reason, /429/);
});
