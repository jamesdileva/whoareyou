import type { Signal, SignalKind } from "../signals";

/**
 * Demo Mode synthetic personas (Sprint 1).
 * Invented pools + a seeded RNG: same persona + seed = identical signals.
 * All texts are fictional — never real user data (AGENTS.md).
 * Output uses the canonical signal schema so Demo flows through the same
 * summarization code as real data; the LLM narrative arrives in Sprint 5.
 */

export interface DemoPersona {
  id: string;
  label: string;
  blurb: string;
  source: string;
  searches: { text: string; domain: string; weight: number }[];
  videos: { text: string; domain: string; weight: number }[];
  topics: { text: string; domain: string; weight: number }[];
  /** pool of hour_buckets (with repeats = weighted toward those hours) */
  hours: number[];
  places: string[];
  monthFrom: [number, number]; // [year, month 1-12]
  monthTo: [number, number];
}

export const DEMO_PERSONAS: DemoPersona[] = [
  {
    id: "indie-game-dev",
    label: "Indie game-dev creator",
    blurb: "Late-night builder: engines, 3D pipelines, local AI tools, workstation parts.",
    source: "demo:indie-game-dev",
    searches: [
      { text: "godot 4 ui anchors tutorial", domain: "technical/code", weight: 5 },
      { text: "blender sculpting brush settings", domain: "technical/code", weight: 4 },
      { text: "best mini itx case gpu clearance", domain: "e-commerce", weight: 3 },
      { text: "ollama model comparison 2026", domain: "technical/code", weight: 4 },
      { text: "modular phone case design", domain: "e-commerce", weight: 1 },
      { text: "stream overlay pack indie game", domain: "e-commerce", weight: 2 },
    ],
    videos: [
      { text: "Procgen cities in 20 minutes — devlog", domain: "media/gaming", weight: 4 },
      { text: "I built a tiny synth from scratch", domain: "media/creator", weight: 3 },
      { text: "Speedrunning the hardest platformer — part 3", domain: "media/gaming", weight: 3 },
      { text: "Why your renders are noisy (lighting)", domain: "media/creator", weight: 2 },
    ],
    topics: [
      { text: "game development", domain: "topic", weight: 5 },
      { text: "3d modeling", domain: "topic", weight: 4 },
      { text: "local llms", domain: "topic", weight: 3 },
      { text: "modular furniture hacks", domain: "topic", weight: 1 },
    ],
    hours: [22, 23, 23, 0, 1, 1, 14, 15, 22],
    places: ["Portland", "Seattle", "Austin"],
    monthFrom: [2024, 3],
    monthTo: [2026, 11],
  },
  {
    id: "bargain-gamer",
    label: "Bargain-hunter gamer",
    blurb: "Deal tracker and hardware upgrader caught in a seasonal-sale blast radius.",
    source: "demo:bargain-gamer",
    searches: [
      { text: "rtx 4070 price history lowest", domain: "e-commerce", weight: 5 },
      { text: "steam seasonal sale dates 2026", domain: "e-commerce", weight: 4 },
      { text: "is this mechanical keyboard hot swappable", domain: "e-commerce", weight: 3 },
      { text: "best co-op games under $10", domain: "media/gaming", weight: 3 },
      { text: "air fryer liners worth it", domain: "e-commerce", weight: 1 },
    ],
    videos: [
      { text: "I waited 6 months to buy this GPU — worth it?", domain: "media/gaming", weight: 4 },
      { text: "$100 battlestation challenge", domain: "media/creator", weight: 3 },
      { text: "Ranking every roguelike of the year", domain: "media/gaming", weight: 3 },
      { text: "Unboxing 9 mystery keyboards", domain: "media/creator", weight: 2 },
    ],
    topics: [
      { text: "pc hardware deals", domain: "topic", weight: 5 },
      { text: "steam sales", domain: "topic", weight: 4 },
      { text: "esports", domain: "topic", weight: 2 },
    ],
    hours: [18, 19, 20, 21, 21, 22, 12, 13],
    places: ["Denver", "Phoenix", "Chicago"],
    monthFrom: [2025, 1],
    monthTo: [2026, 10],
  },
  {
    id: "night-owl-researcher",
    label: "Night-owl researcher",
    blurb: "Slow, deep reading: history essays, language learning, tea rituals at 2 a.m.",
    source: "demo:night-owl-researcher",
    searches: [
      { text: "history of cartography medieval maps", domain: "education", weight: 4 },
      { text: "spaced repetition japanese vocab deck", domain: "education", weight: 4 },
      { text: "gongfu tea brewing times", domain: "lifestyle", weight: 3 },
      { text: "library science archives digitization", domain: "education", weight: 3 },
      { text: "rain sounds no thunder 10 hours", domain: "media/audio", weight: 2 },
    ],
    videos: [
      { text: "The lost libraries of Alexandria — full lecture", domain: "media/education", weight: 4 },
      { text: "Japanese street interviews: how to answer", domain: "media/education", weight: 3 },
      { text: "Slow TV: coastal train journey, no commentary", domain: "media/audio", weight: 3 },
    ],
    topics: [
      { text: "history", domain: "topic", weight: 4 },
      { text: "japanese language", domain: "topic", weight: 4 },
      { text: "tea culture", domain: "topic", weight: 3 },
      { text: "ambient audio", domain: "topic", weight: 2 },
    ],
    hours: [1, 2, 2, 3, 9, 10, 21, 22],
    places: ["Kyoto", "Vancouver", "Boston"],
    monthFrom: [2023, 9],
    monthTo: [2026, 11],
  },
];

/** Small deterministic PRNG (mulberry32). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type PoolItem = { text: string; domain: string; weight: number };

function pickWeighted<T extends PoolItem>(rand: () => number, pool: T[]): T {
  const total = pool.reduce((sum, item) => sum + item.weight, 0);
  let roll = rand() * total;
  for (const item of pool) {
    roll -= item.weight;
    if (roll <= 0) return item;
  }
  return pool[pool.length - 1];
}

function monthIndex([year, month]: [number, number]): number {
  return year * 12 + (month - 1);
}

function monthIndexToBucket(idx: number): string {
  const year = Math.floor(idx / 12);
  const month = (idx % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function generateDemoSignals(personaId: string, seed: number, count = 120): Signal[] {
  const persona = DEMO_PERSONAS.find((p) => p.id === personaId);
  if (!persona) throw new Error(`Unknown demo persona: ${personaId}`);
  const rand = mulberry32(seed);

  const kindRoll: { kind: SignalKind; pool: PoolItem[] }[] = [
    { kind: "search_query", pool: persona.searches },
    { kind: "video_view", pool: persona.videos },
    { kind: "topic_view", pool: persona.topics },
    { kind: "interaction", pool: persona.topics },
    { kind: "ad_click", pool: persona.searches },
  ];
  const kindWeights = [0.38, 0.3, 0.13, 0.12, 0.07];

  const from = monthIndex(persona.monthFrom);
  const to = monthIndex(persona.monthTo);
  const signals: Signal[] = [];

  for (let i = 0; i < count; i++) {
    let roll = rand();
    let chosen = kindRoll[0];
    for (let k = 0; k < kindRoll.length; k++) {
      roll -= kindWeights[k];
      if (roll <= 0) {
        chosen = kindRoll[k];
        break;
      }
    }
    const item = pickWeighted(rand, chosen.pool);
    const monthIdx = from + Math.floor(rand() * (to - from + 1));
    signals.push({
      v: 1,
      source: persona.source,
      kind: chosen.kind,
      text: item.text,
      domain: item.domain,
      ts_bucket: monthIndexToBucket(monthIdx),
      hour_bucket: persona.hours[Math.floor(rand() * persona.hours.length)],
      place: persona.places[Math.floor(rand() * persona.places.length)],
      weight: rand() < 0.15 ? 0.5 : 1,
    });
  }

  signals.sort((a, b) => a.ts_bucket.localeCompare(b.ts_bucket));
  return signals;
}
