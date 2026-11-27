// The explicit agent loop.
//
//   1. Send the conversation + tool list to the model.
//   2. If the model asks for tools, run them and send the results back.
//   3. Repeat until submit_itinerary is accepted (success),
//      or MAX_STEPS is reached (clean stop), or the model gives up.

import { TOOL_DECLARATIONS, runTool } from "./tools.js";

export const MAX_STEPS = 15;

export const SYSTEM_PROMPT = `You are a travel-planner agent.
Plan a day-by-day itinerary that respects the user's budget, dates and preferences.

Work step by step with the tools:
1. get_weather for the dates.
2. search_flights from the origin.
3. search_hotels (lodging budget = what is left after transport, food and some activities).
4. search_attractions using the interests and dietary needs.
5. plan_days with the attractions you chose.
6. submit_itinerary with all costs in EUR for the whole group.

Rules:
- If a tool returns "error", read the "hint" and replan (change the arguments or choose something cheaper).
- If information is missing and you cannot assume it, call ask_user with one short question.
- costs.total must equal transport + lodging + activities + food and must not exceed the budget.
- Food = food_estimate per day x number of days x travelers.
- Write meals that respect the dietary needs.
- Finish by calling submit_itinerary. If it is rejected, fix the problems and submit again.`;

export async function runAgent({ trip, callModel, tracer, ask = null, maxSteps = MAX_STEPS }) {
  const ctx = { trip, ask, final: null };
  const contents = [{ role: "user", parts: [{ text: `Plan this trip:\n${JSON.stringify(trip, null, 2)}` }] }];
  let nudged = false;

  tracer.log("start", { trip, max_steps: maxSteps });

  for (let step = 1; step <= maxSteps; step++) {
    let content;
    try {
      ({ content } = await callModel({ system: SYSTEM_PROMPT, contents, tools: TOOL_DECLARATIONS }));
    } catch (err) {
      tracer.log("end", { status: "error", steps: step, reason: err.message });
      return { status: "error", reason: err.message, steps: step };
    }

    // Keep the model's turn exactly as returned (it may carry thoughtSignature fields Gemini needs back).
    contents.push({ role: "model", parts: content.parts || [] });

    const parts = content.parts || [];
    const text = parts.filter((p) => p.text).map((p) => p.text).join("\n").trim();
    const calls = parts.filter((p) => p.functionCall).map((p) => p.functionCall);
    if (text) tracer.log("model_text", { step, text });

    // No tool calls: the model thinks it is done. Nudge once to submit properly, then stop cleanly.
    if (calls.length === 0) {
      if (!nudged) {
        nudged = true;
        contents.push({ role: "user", parts: [{ text: "Please finish by calling submit_itinerary with the full plan." }] });
        continue;
      }
      tracer.log("end", { status: "no_itinerary", steps: step, reason: "Model stopped without submitting." });
      return { status: "no_itinerary", text, steps: step };
    }

    // Run every requested tool and send all results back in ONE user turn.
    const responses = [];
    for (const call of calls) {
      tracer.log("tool_call", { step, name: call.name, args: call.args });
      const result = await runTool(call.name, call.args, ctx);
      tracer.log("tool_result", { step, name: call.name, ok: !result.error, result });
      const functionResponse = { name: call.name, response: result };
      if (call.id) functionResponse.id = call.id;
      responses.push({ functionResponse });
    }
    contents.push({ role: "user", parts: responses });

    if (ctx.final) {
      tracer.log("end", { status: "success", steps: step, itinerary: ctx.final });
      return { status: "success", itinerary: ctx.final, steps: step };
    }
  }

  tracer.log("end", { status: "max_steps", steps: maxSteps, reason: `Stopped after ${maxSteps} steps.` });
  return { status: "max_steps", steps: maxSteps };
}
