// Who is looking: traffic (views, referrers), new stars and forks, and workflows whose latest run failed.
// GitHub keeps traffic for 14 days only, so the daily numbers are merged into the state branch run by run.
import { GitHubError, type GitHubClient } from "./github.js";
import type { RepoRecord } from "./types.js";
import { pool } from "./urlcheck.js";

/** A workflow whose latest completed run (in the last 30 days) failed. */
export interface FailingRun { name: string; url: string; at: string; event: string }

interface GhRun { workflow_id: number; name: string; html_url: string; created_at: string; event: string; status: string; conclusion: string | null }
const BAD = new Set(["failure", "timed_out", "startup_failure"]);

export async function failingRuns(client: GitHubClient, full: string, now = Date.now()): Promise<FailingRun[]> {
  const res = await client.get<{ workflow_runs?: GhRun[] }>(`/repos/${full}/actions/runs?per_page=40&exclude_pull_requests=true`).catch(() => null);
  return latestFailures(res?.workflow_runs ?? [], now);
}

/** Newest completed run per workflow; keep the ones that failed within 30 days. */
export function latestFailures(runs: GhRun[], now = Date.now()): FailingRun[] {
  const latest = new Map<number, GhRun>();
  for (const r of [...runs].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))) {
    if (r.status === "completed" && !latest.has(r.workflow_id)) latest.set(r.workflow_id, r);
  }
  return [...latest.values()]
    .filter((r) => BAD.has(r.conclusion ?? "") && now - Date.parse(r.created_at) < 30 * 86_400_000)
    .map((r) => ({ name: r.name, url: r.html_url, at: r.created_at, event: r.event }));
}

/** Daily [views, unique visitors] by date (YYYY-MM-DD), plus the latest 14-day totals and referrers. */
export interface RepoTraffic {
  d: Record<string, [number, number]>;
  /** 14-day totals from the last run: views, unique visitors. */
  t?: [number, number];
  /** Top referrers over the last 14 days: [site, views, unique visitors]. */
  refs?: [string, number, number][];
  /** Stars and forks counted on each run, by date: who starred needs more than read access, the count doesn't. */
  s?: Record<string, [number, number]>;
}
/** `user` is empty and `n` set when the event comes from the daily counts (the token can't list who). */
export interface PulseEvent { at: string; repo: string; user: string; kind: "star" | "fork"; n?: number }
export interface Pulse {
  traffic: Record<string, RepoTraffic>;
  events: PulseEvent[];
  /** The token can't read traffic (fine-grained tokens need Administration: Read-only). */
  denied?: boolean;
  /** Repos whose star or fork list was refused: their activity comes from the daily counts instead. */
  blind?: string[];
}

const KEEP_DAYS = 400;

/** Events from the daily star/fork counts of repos whose lists were refused: one per day and kind that went up. */
export function countEvents(traffic: Record<string, RepoTraffic>, repos: string[]): PulseEvent[] {
  const out: PulseEvent[] = [];
  for (const repo of repos) {
    const days = Object.entries(traffic[repo]?.s ?? {}).sort(([a], [b]) => a.localeCompare(b));
    for (let i = 1; i < days.length; i++) {
      const [day, [st, fk]] = days[i]!, [, [pst, pfk]] = days[i - 1]!;
      const at = `${day}T12:00:00Z`;
      if (st > pst) out.push({ at, repo, user: "", kind: "star", n: st - pst });
      if (fk > pfk) out.push({ at, repo, user: "", kind: "fork", n: fk - pfk });
    }
  }
  return out;
}

/** Merge freshly fetched days into the stored history (newer numbers win) and drop days older than ~13 months. */
export function mergeTraffic(old: Record<string, RepoTraffic> | undefined, fresh: Record<string, RepoTraffic>, now = new Date()): Record<string, RepoTraffic> {
  const out: Record<string, RepoTraffic> = {};
  const cut = new Date(now.getTime() - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
  for (const k of new Set([...Object.keys(old ?? {}), ...Object.keys(fresh)])) {
    const o = old?.[k], f = fresh[k];
    const d = Object.fromEntries(Object.entries({ ...(o?.d ?? {}), ...(f?.d ?? {}) }).filter(([day]) => day >= cut).sort(([a], [b]) => a.localeCompare(b)));
    const t = f?.t ?? o?.t, refs = f?.refs ?? o?.refs;
    const s = Object.fromEntries(Object.entries({ ...(o?.s ?? {}), ...(f?.s ?? {}) }).filter(([day]) => day >= cut).sort(([a], [b]) => a.localeCompare(b)));
    const hasS = Object.keys(s).length > 0;
    if (Object.keys(d).length || t || hasS) out[k] = { d, ...(t ? { t } : {}), ...(refs?.length ? { refs } : {}), ...(hasS ? { s } : {}) };
  }
  return out;
}

interface GhViews { count: number; uniques: number; views: { timestamp: string; count: number; uniques: number }[] }
interface GhRef { referrer: string; count: number; uniques: number }
interface GhStar { starred_at: string; user: { login: string } | null }
interface GhFork { created_at: string; owner: { login: string } }
interface GqlRes {
  data?: { repository: { stargazers: { edges: { starredAt: string; node: { login: string } | null }[] }; forks: { nodes: { createdAt: string; owner: { login: string } | null }[] } } | null };
  errors?: { message?: string }[];
}

/** Repos you own (not forks, archived or team repos you only contribute to): traffic needs push access. */
export async function collectPulse(client: GitHubClient, repos: RepoRecord[], opts: { now?: Date; log?: (m: string) => void; self?: string[] } = {}): Promise<Pulse> {
  const now = opts.now ?? new Date();
  const since = now.getTime() - 90 * 86_400_000;
  const mine = repos.filter((r) => !r.fork && !r.archived && r.role !== "contributor");
  const traffic: Record<string, RepoTraffic> = {};
  const events: PulseEvent[] = [];
  let refused = 0;
  let why = "";
  // Star and fork lists that failed, by HTTP status, so a token problem shows up in the log.
  const failed: Record<string, number> = {};
  let failMsg = "";
  const miss = (e: unknown) => {
    const k = e instanceof GitHubError ? String(e.status) : "network";
    failed[k] = (failed[k] ?? 0) + 1;
    if (!failMsg && e instanceof GitHubError) {
      const need = e.headers?.get("x-accepted-github-permissions");
      failMsg = [/"message"s*:s*"([^"]{1,120})"/.exec(e.message)?.[1], need && `needs ${need}`].filter(Boolean).join("; ");
    }
    return null;
  };
  const list = async <T>(r: RepoRecord, path: string, accept?: string): Promise<T | null> => {
    try { return await client.get<T>(path, accept); } catch (e) { blind.add(r.fullName); return miss(e); }
  };
  // REST lists stargazers only to tokens with write access; GraphQL is the second try.
  const gql = { ok: 0, err: "" };
  const viaGraphql = async (r: RepoRecord): Promise<boolean> => {
    const [owner, name] = r.fullName.split("/");
    const query = "query($o:String!,$n:String!){repository(owner:$o,name:$n){stargazers(last:50,orderBy:{field:STARRED_AT,direction:ASC}){edges{starredAt node{login}}} forks(last:30,orderBy:{field:CREATED_AT,direction:ASC}){nodes{createdAt owner{login}}}}}";
    try {
      const res = await client.post<GqlRes>("/graphql", { query, variables: { o: owner, n: name } });
      const repo = res.data?.repository;
      if (!repo) { gql.err ||= res.errors?.[0]?.message?.slice(0, 120) ?? "no data"; return false; }
      for (const e of repo.stargazers.edges) if (e.node && Date.parse(e.starredAt) >= since) events.push({ at: e.starredAt, repo: r.fullName, user: e.node.login, kind: "star" });
      for (const f of repo.forks.nodes) if (f.owner && Date.parse(f.createdAt) >= since) events.push({ at: f.createdAt, repo: r.fullName, user: f.owner.login, kind: "fork" });
      gql.ok++;
      return true;
    } catch (e) { gql.err ||= (e as Error).message.slice(0, 120); return false; }
  };
  const today = now.toISOString().slice(0, 10);
  const blind = new Set<string>();
  await pool(mine, 4, async (r) => {
    const full = r.fullName;
    {
      try {
        const v = await client.get<GhViews>(`/repos/${full}/traffic/views`);
        const refs = await client.get<GhRef[]>(`/repos/${full}/traffic/popular/referrers`);
        if (v) traffic[full] = {
          d: Object.fromEntries(v.views.map((x) => [x.timestamp.slice(0, 10), [x.count, x.uniques] as [number, number]])),
          t: [v.count, v.uniques],
          ...(refs?.length ? { refs: refs.slice(0, 10).map((x) => [x.referrer, x.count, x.uniques] as [string, number, number]) } : {}),
        };
      } catch (e) {
        if (e instanceof GitHubError && e.status === 403) {
          refused++;
          // Which token and which permission: lets the owner find the right token in their settings.
          if (!why) {
            const msg = /"message"s*:s*"([^"]{1,120})"/.exec(e.message)?.[1];
            const need = e.headers?.get("x-accepted-github-permissions");
            const exp = e.headers?.get("github-authentication-token-expiration");
            why = [msg && `GitHub: ${msg}`, need && `needs ${need}`, exp && `this token expires ${exp}`].filter(Boolean).join("; ");
          }
        }
      }
    }
    if (r.stars > 0) {
      // Newest stars are on the last page; take the one before too when the last page is short.
      const last = Math.ceil(r.stars / 100);
      const pages = last > 1 ? [last - 1, last] : [1];
      for (const page of pages) {
        const got = await list<GhStar[]>(r, `/repos/${full}/stargazers?per_page=100&page=${page}`, "application/vnd.github.star+json");
        for (const s of got ?? []) if (s.user && Date.parse(s.starred_at) >= since) events.push({ at: s.starred_at, repo: full, user: s.user.login, kind: "star" });
      }
    }
    if (r.forks > 0) {
      const got = await list<GhFork[]>(r, `/repos/${full}/forks?sort=newest&per_page=30`);
      for (const f of got ?? []) if (Date.parse(f.created_at) >= since) events.push({ at: f.created_at, repo: full, user: f.owner.login, kind: "fork" });
    }
    if (blind.has(full) && await viaGraphql(r)) blind.delete(full);
  });
  // Some repos refused (a token limited to a few repos) is fine; none readable means the permission is missing.
  const denied = refused > 0 && !Object.keys(traffic).length;
  if (denied) opts.log?.(`::notice::traffic: the token can't read traffic${why ? ` (${why})` : ""}; give it Administration: Read-only (fine-grained) to see views and referrers in the admin page`);
  const seen = new Set<string>();
  // Your own stars and forks (on your repos or your organisations') don't count.
  const self = new Set((opts.self ?? []).map((x) => x.toLowerCase()));
  const uniq = events.filter((e) => !self.has(e.user.toLowerCase()) && e.user.toLowerCase() !== e.repo.split("/")[0]!.toLowerCase()).filter((e) => { const k = `${e.kind}:${e.repo}:${e.user}`; return !seen.has(k) && !!seen.add(k); });
  uniq.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const fails = Object.entries(failed).map(([k, n]) => `${k}×${n}`).join(", ");
  opts.log?.(`pulse: traffic for ${Object.keys(traffic).length} repo(s), ${uniq.length} star/fork event(s) in 90 days${fails ? `; REST star/fork lists refused: ${fails}${failMsg ? ` (GitHub: ${failMsg})` : ""}; GraphQL read ${gql.ok}${gql.err ? `, GraphQL error: ${gql.err}` : ""}` : ""}${blind.size ? `; ${blind.size} repo(s) fall back to daily counts` : ""}`);
  // Today's counts for every repo: new stars show up as day-to-day differences even when the lists are refused.
  for (const r of mine) traffic[r.fullName] = { ...(traffic[r.fullName] ?? { d: {} }), s: { [today]: [r.stars, r.forks] } };
  return { traffic, events: uniq.slice(0, 80), ...(denied ? { denied } : {}), ...(blind.size ? { blind: [...blind] } : {}) };
}
