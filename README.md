# Travel-Planner Agent (Homework 3, Option A)

A tool-calling AI agent that plans a day-by-day trip within a budget.
It is written in plain Node.js (no frameworks, no npm packages) and uses the **Gemini API** with function calling.

- **Input:** destination, dates, budget, preferences (pace, interests, dietary), origin, travelers.
- **Output:** a day-by-day itinerary (JSON) that stays inside the budget.

## Architecture

```
            trip.json
                │
                ▼
   ┌─────────────────────────┐        conversation + tool list        ┌──────────────┐
   │   Agent loop            │ ─────────────────────────────────────▶ │  Gemini API  │
   │   (src/agent.js)        │ ◀───────────────────────────────────── │   (LLM)      │
   │                         │        text or functionCall(s)         └──────────────┘
   │  for step 1..15:        │
   │   1. ask the model      │
   │   2. run tool calls ────┼──▶  Tools (src/tools.js, mocked data in src/data.js)
   │   3. send results back  │       get_weather        search_flights
   │   4. stop when the      │       search_hotels      search_attractions
   │      itinerary is       │       plan_days (calendar helper)
   │      accepted           │       ask_user           submit_itinerary (final, validated)
   └───────────┬─────────────┘
               │ every step
               ▼
     traces/<run>.jsonl  (+ console)      output/<run>.json (final itinerary)
```

### How the requirements are met

| Requirement | Where |
|---|---|
| Explicit agent loop | `runAgent()` in `src/agent.js`: a visible `for` loop, max 15 steps |
| At least four tools | 5 required tools (weather, flights, hotels, attractions, day planner) + `ask_user` + `submit_itinerary` |
| Structured outputs | Every tool returns JSON. The final answer must be sent through `submit_itinerary`, whose arguments follow a strict JSON schema (days, costs, notes). `validateItinerary()` checks the totals, the budget and the number of days |
| Tool errors (bad input, no results) | Tools return `{ error, hint }` instead of crashing. The model reads the hint and **replans** (e.g. raises the hotel price limit) or calls **`ask_user`** for a clarifying question |
| Terminates cleanly | Ends with one of: `success`, `max_steps`, `no_itinerary` (model stopped, after one nudge), `error` (API failure). Every ending is written to the trace |
| Traces | Every model message, tool call and tool result is written to `traces/*.jsonl` |

## Setup

Requirements: Node.js 20 or newer.

1. Get a free API key at https://aistudio.google.com/apikey
2. Copy `.env.example` to `.env` and paste the key:
   ```
   GEMINI_API_KEY=your-key-here
   GEMINI_MODEL=gemini-3.8-flash
   ```
   (`.env` is in `.gitignore`, so the key never goes to GitHub. If the model name gives a 404, use any Flash model listed in AI Studio.)
3. Run:
   ```
   node src/cli.js examples/barcelona.json
   node src/cli.js examples/rome-low-budget.json --auto
   ```
   `--auto` means the agent cannot ask you questions and must make (and state) assumptions.

Tests (no API key needed, they use a fake model):
```
npm test
```

## Example inputs

| File | What it shows |
|---|---|
| `examples/barcelona.json` | Normal run: 2 travelers, 4 days, 900 EUR, vegetarian |
| `examples/rome-low-budget.json` | Error recovery: the wish "max 30 EUR per night" finds no hotel, the tool's hint makes the agent replan |
| `examples/unknown-city.json` | No data for Lisbon: the agent asks the user to choose another city |

```json
{
  "origin": "Prague",
  "destination": "Barcelona",
  "start_date": "2027-04-10",
  "end_date": "2027-04-13",
  "travelers": 2,
  "budget": 900,
  "preferences": { "pace": "moderate", "interests": ["history", "food", "nature"], "dietary": "vegetarian" }
}
```

## Traces of successful runs

See the `traces/` folder. Each line is one event:

```
{"t_ms":0,"type":"start","trip":{...}}
{"t_ms":812,"type":"tool_call","step":1,"name":"get_weather","args":{...}}
{"t_ms":813,"type":"tool_result","step":1,"name":"get_weather","ok":true,"result":{...}}
...
{"t_ms":9120,"type":"end","status":"success","steps":7,"itinerary":{...}}
```

## Files

```
src/cli.js      command line: reads trip.json, runs the agent, prints and saves the result
src/agent.js    the agent loop and system prompt
src/tools.js    tool declarations (JSON schemas) + implementations + final validator
src/data.js     mocked cities, hotels, attractions and flights
src/gemini.js   small Gemini REST client (fetch, no SDK)
src/trace.js    trace logger (console + JSONL file)
src/env.js      reads .env
test/           tests with a fake model
```

## Limitations

Weather, flights, hotels and attractions are **mocked** (4 cities: Barcelona, Rome, Vienna, Prague; origins Prague and Budapest).
Replacing a mock with a real API only changes that tool's `run()` function; the agent loop stays the same.
