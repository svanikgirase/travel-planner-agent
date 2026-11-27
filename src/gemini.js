// Minimal Gemini REST client (no SDK). One function: send the conversation, get the model's next turn.
// Docs: https://ai.google.dev/gemini-api/docs/generate-content/function-calling
//
// Robustness:
//   - busy / rate limit (429, 500, 503): wait and retry (2s, 4s, 8s)
//   - model not found (404) or still busy: ask Google which Flash models exist and switch to the next one

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const RETRY_STATUSES = [429, 500, 503];
const ATTEMPTS_PER_MODEL = 4;
const TIMEOUT_MS = 60_000; // if Google does not answer in 60 s, retry

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Asks the API for models that support generateContent, Flash models first.
async function listUsableModels(apiKey) {
  const res = await fetch(`${BASE}?pageSize=200`, { headers: { "x-goog-api-key": apiKey } });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""))
    .filter((name) => /gemini/.test(name) && !/(image|tts|audio|live|embedding|vision)/.test(name))
    .sort((a, b) => Number(/flash/.test(b)) - Number(/flash/.test(a)));
}

export function createGeminiModel({ apiKey, model }) {
  if (!apiKey) throw new Error("GEMINI_API_KEY is missing. Copy .env.example to .env and add your key.");

  let current = model;
  const tried = new Set();
  let candidates = null;

  async function switchModel(reason) {
    tried.add(current);
    candidates ??= await listUsableModels(apiKey);
    const next = candidates.find((m) => !tried.has(m));
    if (!next) return false;
    console.log(`  (${reason} with "${current}". Switching to "${next}".)`);
    current = next;
    return true;
  }

  return async function callModel({ system, contents, tools }) {
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents,
      tools: [{ functionDeclarations: tools }],
      generationConfig: { temperature: 0.2 },
    });

    for (;;) {
      let lastError = "";
      for (let attempt = 1; attempt <= ATTEMPTS_PER_MODEL; attempt++) {
        let res;
        try {
          res = await fetch(`${BASE}/${current}:generateContent`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body,
            signal: AbortSignal.timeout(TIMEOUT_MS),
          });
        } catch (err) {
          // timeout or network problem: treat like "busy"
          res = { ok: false, status: 503, text: async () => `request failed: ${err.name}` };
        }

        if (res.ok) {
          const data = await res.json();
          const content = data.candidates?.[0]?.content;
          if (!content) throw new Error(`Gemini returned no content: ${JSON.stringify(data).slice(0, 400)}`);
          return { content, usage: data.usageMetadata, model: current };
        }

        lastError = `Gemini API ${res.status}: ${(await res.text()).slice(0, 300)}`;
        if (res.status === 404) break; // model does not exist: switch right away
        if (!RETRY_STATUSES.includes(res.status)) throw new Error(lastError); // e.g. bad key: stop
        if (attempt < ATTEMPTS_PER_MODEL) {
          const wait = 2000 * 2 ** (attempt - 1);
          console.log(`  (Gemini busy, status ${res.status}. Retry in ${wait / 1000}s...)`);
          await sleep(wait);
        }
      }
      // This model failed: try the next available model.
      const reason = lastError.includes(" 404") ? "Model not found" : "Still busy";
      if (!(await switchModel(reason))) throw new Error(lastError);
    }
  };
}
