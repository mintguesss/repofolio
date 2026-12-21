import { readFileSync } from "node:fs";

/**
 * LocalDeck (a dashboard for the machine your projects run on) writes `localdeck.json`:
 * which repos run as services there, whether they are up, their uptime, and which AI
 * providers their code uses. No paths, ports or host names. repofolio shows it on the
 * admin page only.
 */
export interface LocalDeckService {
  id: string;
  name: string;
  up: boolean;
  /** Percent of checks that found it up, last 24 hours / 7 days; null before there is data. */
  uptime24h: number | null;
  uptime7d: number | null;
  /** Starts with the machine; null when LocalDeck can't tell. */
  autostart: boolean | null;
  gpu: boolean;
}

export interface LocalDeckRepo {
  repo: string;
  services: LocalDeckService[];
  /** Provider ids found in the code: anthropic, openai, google, ollama, local, ... */
  ai: string[];
}

export interface LocalDeckData {
  machine: string;
  generatedAt: string;
  /** Keyed by lowercase owner/name. */
  repos: Record<string, LocalDeckRepo>;
}

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
const pct = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : null);

/** Check and normalise a parsed localdeck.json. Anything malformed is dropped, never thrown. */
export function parseLocalDeck(raw: unknown): LocalDeckData | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  if (o.tool !== "localdeck" || !Array.isArray(o.repos)) return undefined;
  const repos: Record<string, LocalDeckRepo> = {};
  for (const r of o.repos) {
    if (!r || typeof r !== "object") continue;
    const x = r as Record<string, unknown>;
    const repo = str(x.repo).trim().toLowerCase();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) continue;
    const services = (Array.isArray(x.services) ? x.services : [])
      .filter((s): s is Record<string, unknown> => !!s && typeof s === "object")
      .map((s) => ({
        id: str(s.id, 80),
        name: str(s.name, 120) || str(s.id, 80),
        up: s.up === true,
        uptime24h: pct(s.uptime24h),
        uptime7d: pct(s.uptime7d),
        autostart: typeof s.autostart === "boolean" ? s.autostart : null,
        gpu: s.gpu === true,
      }))
      .filter((s) => s.id);
    const ai = [...new Set((Array.isArray(x.ai) ? x.ai : []).map((a) => str(typeof a === "object" && a ? (a as { id?: unknown }).id : a, 40)).filter(Boolean))];
    if (!services.length && !ai.length) continue;
    const prev = repos[repo];
    repos[repo] = prev ? { repo, services: [...prev.services, ...services], ai: [...new Set([...prev.ai, ...ai])] } : { repo, services, ai };
  }
  return { machine: str(o.machine, 80) || "local machine", generatedAt: str(o.generatedAt, 40), repos };
}

/** Read the file named in `localdeck.file`. Missing or broken files are skipped with a log line. */
export function readLocalDeck(file: string | undefined, log?: (m: string) => void): LocalDeckData | undefined {
  if (!file) return undefined;
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    log?.(`localdeck: ${file} not found; skipping`);
    return undefined;
  }
  try {
    const data = parseLocalDeck(JSON.parse(text.replace(/^\uFEFF/, "")));
    if (!data) log?.(`localdeck: ${file} is not a localdeck.json; skipping`);
    return data;
  } catch {
    log?.(`localdeck: ${file} is not valid JSON; skipping`);
    return undefined;
  }
}

/**
 * The same JSON from an environment variable (REPOFOLIO_LOCALDECK), for hubs that are public repos:
 * keep it in an Actions secret instead of committing the file.
 */
export function readLocalDeckEnv(text: string | undefined, log?: (m: string) => void): LocalDeckData | undefined {
  if (!text?.trim()) return undefined;
  try {
    const data = parseLocalDeck(JSON.parse(text.replace(/^\uFEFF/, "")));
    if (!data) log?.("localdeck: REPOFOLIO_LOCALDECK is not a localdeck.json; skipping");
    return data;
  } catch {
    log?.("localdeck: REPOFOLIO_LOCALDECK is not valid JSON; skipping");
    return undefined;
  }
}

/** Only the repos that are in the inventory, so the admin page never lists strangers. */
export function matchLocalDeck(data: LocalDeckData | undefined, fullNames: string[]): LocalDeckData | undefined {
  if (!data) return undefined;
  const keep = new Set(fullNames.map((n) => n.toLowerCase()));
  const repos = Object.fromEntries(Object.entries(data.repos).filter(([k]) => keep.has(k)));
  return { ...data, repos };
}
