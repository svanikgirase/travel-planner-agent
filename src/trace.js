// Trace logger: every step of the agent goes to the console AND to a JSONL file in traces/.
// One JSON object per line, so the run can be replayed and checked later.
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export function createTracer({ dir = "traces", name, quiet = false } = {}) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${name || new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`);
  const started = Date.now();

  function log(type, data) {
    const entry = { t_ms: Date.now() - started, type, ...data };
    appendFileSync(file, JSON.stringify(entry) + "\n");
    if (!quiet) console.log(format(entry));
  }
  return { file, log };
}

function short(value, max = 160) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > max ? text.slice(0, max) + "..." : text;
}

function format(e) {
  switch (e.type) {
    case "start": return `\n=== START  ${short(e.trip, 300)}`;
    case "model_text": return `[step ${e.step}] model says: ${short(e.text, 300)}`;
    case "tool_call": return `[step ${e.step}] -> ${e.name}(${short(e.args)})`;
    case "tool_result": return `[step ${e.step}] <- ${e.name}: ${e.ok ? "ok" : "ERROR"} ${short(e.result)}`;
    case "end": return `=== END    status=${e.status} steps=${e.steps} ${e.reason || ""}\n`;
    default: return `[${e.type}] ${short(e)}`;
  }
}
