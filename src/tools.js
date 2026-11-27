// The agent's tools. Each tool has:
//   - a declaration (name, description, JSON schema of its arguments) that we send to the model
//   - a run(args, ctx) function that our code executes when the model asks for it
// When a tool fails it returns { error, hint } instead of crashing, so the model can replan.

import { CITIES, FLIGHTS } from "./data.js";

const PACE_TO_ACTIVITIES = { relaxed: 2, moderate: 3, fast: 4 };

// ---------- small helpers ----------

function findCity(name) {
  const key = String(name || "").trim().toLowerCase();
  return CITIES[key] ? { key, city: CITIES[key] } : null;
}

function knownCities() {
  return Object.values(CITIES).map((c) => c.name);
}

function parseDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(text))) return null;
  const date = new Date(`${text}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dateRange(start, end) {
  const days = [];
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    days.push(d.toISOString().slice(0, 10));
  }
  return days;
}

function checkDates(startText, endText) {
  const start = parseDate(startText);
  const end = parseDate(endText);
  if (!start || !end) return { error: "Dates must use the format YYYY-MM-DD.", hint: "Fix the date format and call again." };
  if (end < start) return { error: "end_date is before start_date.", hint: "Swap the dates or ask the user which is correct." };
  const days = dateRange(start, end);
  if (days.length > 14) return { error: "Trips longer than 14 days are not supported.", hint: "Ask the user to shorten the trip." };
  return { days };
}

// Same city + date always gives the same weather (so test runs are repeatable).
function fakeWeather(cityKey, dateText) {
  const { climate } = CITIES[cityKey];
  const month = Number(dateText.slice(5, 7)) - 1;
  let hash = 0;
  for (const ch of cityKey + dateText) hash = (hash * 31 + ch.charCodeAt(0)) % 1000;
  const rainy = hash / 1000 < climate.rainChance;
  return {
    date: dateText,
    temp_c: climate.tempByMonth[month] + ((hash % 5) - 2),
    condition: rainy ? "rain" : hash % 3 === 0 ? "cloudy" : "sunny",
  };
}

const unknownCity = (name) => ({
  error: `No data for destination "${name}".`,
  hint: `Known destinations: ${knownCities().join(", ")}. Ask the user to choose one of them.`,
});

// ---------- the tools ----------

export const TOOLS = [
  {
    name: "get_weather",
    description: "Weather forecast (temperature in C and condition) for each day of the trip.",
    parameters: {
      type: "object",
      properties: {
        destination: { type: "string", description: "City name, e.g. Barcelona" },
        start_date: { type: "string", description: "YYYY-MM-DD" },
        end_date: { type: "string", description: "YYYY-MM-DD" },
      },
      required: ["destination", "start_date", "end_date"],
    },
    run({ destination, start_date, end_date }) {
      const found = findCity(destination);
      if (!found) return unknownCity(destination);
      const checked = checkDates(start_date, end_date);
      if (checked.error) return checked;
      return { destination: found.city.name, forecast: checked.days.map((d) => fakeWeather(found.key, d)) };
    },
  },
  {
    name: "search_flights",
    description: "Round-trip transport options (flight or train) from the origin to the destination, price per person in EUR.",
    parameters: {
      type: "object",
      properties: {
        origin: { type: "string", description: "Home city, e.g. Prague" },
        destination: { type: "string" },
        travelers: { type: "integer", description: "Number of travelers" },
      },
      required: ["origin", "destination", "travelers"],
    },
    run({ origin, destination, travelers = 1 }) {
      const from = String(origin || "").trim().toLowerCase();
      const to = findCity(destination);
      if (!to) return unknownCity(destination);
      if (from === to.key) return { options: [], note: "Origin and destination are the same city, no transport needed." };
      const options = FLIGHTS[`${from}-${to.key}`];
      if (!options) {
        return {
          error: `No transport found from "${origin}" to ${to.city.name}.`,
          hint: "Supported origins: Prague, Budapest. Ask the user for their origin city.",
        };
      }
      return {
        travelers,
        options: [...options]
          .sort((a, b) => a.price - b.price)
          .map((o) => ({ ...o, price_per_person: o.price, total_price: o.price * travelers })),
      };
    },
  },
  {
    name: "search_hotels",
    description: "Hotels and hostels in the destination at or below a maximum price per night (EUR, whole room).",
    parameters: {
      type: "object",
      properties: {
        destination: { type: "string" },
        max_price_per_night: { type: "number", description: "Upper limit in EUR" },
        nights: { type: "integer", description: "Number of nights" },
      },
      required: ["destination", "max_price_per_night", "nights"],
    },
    run({ destination, max_price_per_night, nights }) {
      const found = findCity(destination);
      if (!found) return unknownCity(destination);
      const matches = found.city.hotels
        .filter((h) => h.pricePerNight <= max_price_per_night)
        .sort((a, b) => b.rating - a.rating);
      if (matches.length === 0) {
        const cheapest = Math.min(...found.city.hotels.map((h) => h.pricePerNight));
        return {
          error: `No lodging in ${found.city.name} at or below ${max_price_per_night} EUR per night.`,
          hint: `The cheapest option costs ${cheapest} EUR per night. Raise the limit if the budget allows it.`,
        };
      }
      return { hotels: matches.map((h) => ({ ...h, total_price: h.pricePerNight * nights })) };
    },
  },
  {
    name: "search_attractions",
    description: "Things to do in the destination, filtered by the traveler's interests and dietary needs.",
    parameters: {
      type: "object",
      properties: {
        destination: { type: "string" },
        interests: {
          type: "array",
          items: { type: "string", enum: ["history", "museum", "food", "nature", "nightlife"] },
          description: "Categories the traveler likes",
        },
        dietary: { type: "string", description: "e.g. vegetarian, vegan, halal, or none" },
      },
      required: ["destination", "interests"],
    },
    run({ destination, interests = [], dietary = "none" }) {
      const found = findCity(destination);
      if (!found) return unknownCity(destination);
      const diet = String(dietary).toLowerCase();
      const matches = found.city.attractions.filter((a) => {
        if (interests.length && !interests.includes(a.category)) return false;
        if (a.category === "food" && diet !== "none" && !(a.dietary || []).includes(diet)) return false;
        return true;
      });
      if (matches.length === 0) {
        return {
          error: `No attractions in ${found.city.name} for interests [${interests.join(", ")}].`,
          hint: "Search again with more interests, or ask the user what else they like.",
        };
      }
      return { attractions: matches };
    },
  },
  {
    name: "plan_days",
    description:
      "Calendar helper: spreads chosen attractions over the trip days. Puts indoor activities on rainy days and respects the pace (relaxed = 2, moderate = 3, fast = 4 activities a day).",
    parameters: {
      type: "object",
      properties: {
        destination: { type: "string" },
        start_date: { type: "string" },
        end_date: { type: "string" },
        pace: { type: "string", enum: ["relaxed", "moderate", "fast"] },
        attraction_names: { type: "array", items: { type: "string" }, description: "Names from search_attractions" },
      },
      required: ["destination", "start_date", "end_date", "pace", "attraction_names"],
    },
    run({ destination, start_date, end_date, pace, attraction_names = [] }) {
      const found = findCity(destination);
      if (!found) return unknownCity(destination);
      const checked = checkDates(start_date, end_date);
      if (checked.error) return checked;
      const perDay = PACE_TO_ACTIVITIES[pace];
      if (!perDay) return { error: `Unknown pace "${pace}".`, hint: "Use relaxed, moderate or fast." };

      const byName = new Map(found.city.attractions.map((a) => [a.name.toLowerCase(), a]));
      const unknown = attraction_names.filter((n) => !byName.has(String(n).toLowerCase()));
      if (unknown.length) {
        return { error: `Unknown attractions: ${unknown.join(", ")}.`, hint: "Use exact names returned by search_attractions." };
      }

      const pool = attraction_names.map((n) => byName.get(n.toLowerCase()));
      const days = checked.days.map((date) => {
        const weather = fakeWeather(found.key, date);
        const picked = [];
        for (let i = 0; i < pool.length && picked.length < perDay; ) {
          const item = pool[i];
          if (weather.condition === "rain" && !item.indoor && pool.some((p) => p.indoor)) { i++; continue; }
          picked.push(item);
          pool.splice(i, 1);
        }
        const activityCost = picked.reduce((sum, a) => sum + a.cost, 0);
        return {
          date,
          weather: `${weather.condition}, ${weather.temp_c} C`,
          activities: picked.map((a) => ({ name: a.name, cost: a.cost, indoor: a.indoor })),
          activity_cost: activityCost,
          food_estimate: found.city.foodPerDay,
        };
      });
      return {
        days,
        unplanned: pool.map((a) => a.name),
        totals: {
          activities: days.reduce((s, d) => s + d.activity_cost, 0),
          food_per_person: days.reduce((s, d) => s + d.food_estimate, 0),
        },
      };
    },
  },
  {
    name: "ask_user",
    description: "Ask the traveler ONE short clarifying question when information is missing or a tool keeps failing.",
    parameters: {
      type: "object",
      properties: { question: { type: "string" } },
      required: ["question"],
    },
    async run({ question }, ctx) {
      if (!ctx.ask) {
        return { answer: null, note: "The user is not available. Make a reasonable assumption and state it in the notes." };
      }
      return { answer: await ctx.ask(question) };
    },
  },
  {
    name: "submit_itinerary",
    description:
      "Submit the FINAL day-by-day itinerary. Call this exactly once at the end. If it returns an error, fix the plan and call it again.",
    parameters: {
      type: "object",
      properties: {
        destination: { type: "string" },
        start_date: { type: "string" },
        end_date: { type: "string" },
        travelers: { type: "integer" },
        transport: { type: "string", description: "Chosen flight or train, e.g. 'Ryanair 06:00'" },
        lodging: { type: "string", description: "Chosen hotel name" },
        days: {
          type: "array",
          items: {
            type: "object",
            properties: {
              date: { type: "string" },
              weather: { type: "string" },
              activities: { type: "array", items: { type: "string" } },
              meals: { type: "string", description: "Food suggestion for the day, respecting dietary needs" },
            },
            required: ["date", "weather", "activities", "meals"],
          },
        },
        costs: {
          type: "object",
          description: "Total costs in EUR for the whole group",
          properties: {
            transport: { type: "number" },
            lodging: { type: "number" },
            activities: { type: "number" },
            food: { type: "number" },
            total: { type: "number" },
          },
          required: ["transport", "lodging", "activities", "food", "total"],
        },
        notes: { type: "string", description: "Assumptions and tips" },
      },
      required: ["destination", "start_date", "end_date", "travelers", "transport", "lodging", "days", "costs", "notes"],
    },
    run(plan, ctx) {
      const problems = validateItinerary(plan, ctx.trip);
      if (problems.length) return { error: "Itinerary rejected.", problems, hint: "Fix these problems and submit again." };
      ctx.final = plan;
      return { accepted: true };
    },
  },
];

// Checks the final plan against the trip request. Returns a list of problems (empty = OK).
export function validateItinerary(plan, trip) {
  const problems = [];
  const c = plan.costs || {};
  const sum = (c.transport || 0) + (c.lodging || 0) + (c.activities || 0) + (c.food || 0);
  if (Math.abs(sum - (c.total || 0)) > 1) problems.push(`costs.total is ${c.total} but the parts add up to ${sum}.`);
  if (trip?.budget && c.total > trip.budget) problems.push(`Total ${c.total} EUR is over the budget of ${trip.budget} EUR.`);
  const checked = checkDates(plan.start_date, plan.end_date);
  if (checked.error) problems.push(checked.error);
  else if (!Array.isArray(plan.days) || plan.days.length !== checked.days.length) {
    problems.push(`Expected ${checked.days.length} days, got ${plan.days?.length ?? 0}.`);
  }
  return problems;
}

export const TOOL_DECLARATIONS = TOOLS.map(({ name, description, parameters }) => ({ name, description, parameters }));

export async function runTool(name, args, ctx) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return { error: `Unknown tool "${name}".`, hint: `Available tools: ${TOOLS.map((t) => t.name).join(", ")}.` };
  try {
    return await tool.run(args || {}, ctx);
  } catch (err) {
    return { error: `Tool crashed: ${err.message}`, hint: "Check the arguments and try again." };
  }
}
