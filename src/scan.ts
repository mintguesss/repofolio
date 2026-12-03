import { parse as parseYaml } from "yaml";
import { detectFromFiles, detectStack, scheduledJobs, inferStatus, mergeDeployments, pickScreenshot, preferStableUrls, providerFromUrl, readmeExcerpt, readmeIntro, readmeImage } from "./detect.js";
import type { GhContentEntry, GhDeployment, GhDeploymentStatus, GhRepo, GhUser } from "./github.js";
import { GitHubClient } from "./github.js";
import { checkHealth, healthScore } from "./health.js";
import { failingRuns } from "./pulse.js";
import { parseProjectMeta, type Config } from "./schema.js";
import type { Summarizer } from "./summarize.js";
import type { DetectedDeployment, Inventory, Profile, RepoRecord } from "./types.js";
import { checkUrl, pool } from "./urlcheck.js";
import { VERSION } from "./version.js";

export interface ScanOptions {
  config: Config;
  client: GitHubClient;
  summarizer?: Summarizer;
  now?: Date;
  log?: (msg: string) => void;
  /** Used to check that `images` overrides still exist. */
  fetch?: typeof fetch;
  /** Called with the repo list before scanning (the Action masks private names in logs here). */
  onList?: (repos: { name: string; full_name: string; private: boolean }[]) => void;
}

const META_FILES = [".project.yml", ".project.yaml"];
const MANIFESTS = ["package.json", "requirements.txt", "pyproject.toml", "environment.yml"];

export async function listRepos(client: GitHubClient, config: Config, log: (m: string) => void = () => {}): Promise<GhRepo[]> {
  const byName = new Map<string, GhRepo>();
  let owners = config.owners;
  const me = await client.get<{ login: string }>("/user").catch(() => null);
  if (owners.length === 0) {
    if (!me) throw new Error("No `owners` configured and the token can't identify a user. Set owners in repofolio.config.yml.");
    owners = [me.login];
  }
  for (const owner of owners) {
    let list: GhRepo[];
    if (me && owner.toLowerCase() === me.login.toLowerCase()) {
      list = await client.paginate<GhRepo>("/user/repos?affiliation=owner&sort=pushed");
    } else {
      const org = await client.get<unknown>(`/orgs/${owner}`);
      list = await client.paginate<GhRepo>(org ? `/orgs/${owner}/repos?type=all&sort=pushed` : `/users/${owner}/repos?type=owner&sort=pushed`);
    }
    for (const r of list) byName.set(r.full_name.toLowerCase(), r);
  }
  // Organisation / team repos you have commits in.
  if (config.contributions.enabled && me) {
    // Status only: the path could name a private repo, and logs of a public repo are public.
    const seen = new Set<string>();
    const why = (e: Error) => {
      const st = String((e as Error & { status?: number }).status ?? "error");
      if (!seen.has(st)) { seen.add(st); log(`contributions: GitHub refused a request (${st}); the token may not reach your organisations`); }
      return [] as GhRepo[];
    };
    const others = await client.paginate<GhRepo>("/user/repos?affiliation=organization_member,collaborator&sort=pushed").catch(why);
    for (const org of config.contributions.orgs) {
      const isOrg = await client.get<unknown>(`/orgs/${org}`).catch(() => null);
      const list = await client.paginate<GhRepo>(isOrg ? `/orgs/${org}/repos?type=all&sort=pushed` : `/users/${org}/repos?type=owner&sort=pushed`).catch(why);
      for (const r of list) if (!others.some((o) => o.full_name === r.full_name)) others.push(r);
    }
    for (const r of others) {
      const key = r.full_name.toLowerCase();
      if (byName.has(key) || r.fork) continue;
      const mine = await client.get<unknown[]>(`/repos/${r.full_name}/commits?author=${encodeURIComponent(me.login)}&per_page=100`).catch((e: Error) => { why(e); return null; });
      const n = Array.isArray(mine) ? mine.length : 0;
      if (n >= config.contributions.minCommits) byName.set(key, Object.assign(r, { contributed: n }));
    }
    log(`contributions: looked at ${others.length} repo(s) in organisations / as collaborator, ${[...byName.values()].filter((r) => (r as GhRepo & { contributed?: number }).contributed).length} with your commits`);
  }
  for (const full of config.repos) {
    const r = await client.get<GhRepo>(`/repos/${full}`);
    if (r) byName.set(r.full_name.toLowerCase(), r);
  }
  return [...byName.values()].filter((r) => {
    if (r.fork && !config.includeForks) return false;
    if (r.archived && !config.includeArchived) return false;
    if (r.private && !config.includePrivate) return false;
    return !isExcluded(r, config.exclude);
  });
}

export function isExcluded(r: Pick<GhRepo, "name" | "full_name">, patterns: string[]): boolean {
  return patterns.some((p) => {
    const target = p.includes("/") ? r.full_name : r.name;
    if (p.endsWith("*")) return target.toLowerCase().startsWith(p.slice(0, -1).toLowerCase());
    return target.toLowerCase() === p.toLowerCase();
  });
}

async function fetchDeployments(client: GitHubClient, full: string): Promise<DetectedDeployment[]> {
  const deps = (await client.get<GhDeployment[]>(`/repos/${full}/deployments?per_page=30`)) ?? [];
  const latestPerEnv = new Map<string, GhDeployment>();
  for (const d of deps) {
    if (/preview/i.test(d.environment)) continue; // Vercel/Netlify create one per PR
    if (!latestPerEnv.has(d.environment)) latestPerEnv.set(d.environment, d);
  }
  const out: DetectedDeployment[] = [];
  for (const [env, d] of latestPerEnv) {
    const statuses = (await client.get<GhDeploymentStatus[]>(`/repos/${full}/deployments/${d.id}/statuses?per_page=5`)) ?? [];
    const withUrl = statuses.find((s) => s.environment_url);
    const url = withUrl?.environment_url || undefined;
    out.push({
      name: env,
      provider: url ? providerFromUrl(url) : guessProviderFromEnv(env),
      url,
      source: "github-deployments",
      evidence: `environment "${env}"`,
      lastDeployedAt: d.created_at,
    });
  }
  return out;
}

function guessProviderFromEnv(env: string) {
  if (/github-pages/i.test(env)) return "github-pages" as const;
  if (/vercel/i.test(env)) return "vercel" as const;
  if (/netlify/i.test(env)) return "netlify" as const;
  return undefined;
}

/** True only when the server says the file does not exist; network trouble keeps the image. */
async function imageGone(url: string, f: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await f(url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(8000) });
    return res.status === 404 || res.status === 410;
  } catch {
    return false;
  }
}

export async function scanRepo(gh: GhRepo, opts: ScanOptions): Promise<RepoRecord> {
  const { client, config } = opts;
  const full = gh.full_name;
  const now = opts.now ?? new Date();

  const [languages, root, readmeJson, release, participation] = await Promise.all([
    client.get<Record<string, number>>(`/repos/${full}/languages`),
    client.get<GhContentEntry[]>(`/repos/${full}/contents/`),
    client.get<{ sha: string; content: string; encoding: string }>(`/repos/${full}/readme`),
    client.get<{ tag_name: string; published_at: string; html_url: string }>(`/repos/${full}/releases/latest`),
    config.activity ? client.getStats<{ owner?: number[] }>(`/repos/${full}/stats/participation`).catch(() => null) : Promise.resolve(null),
  ]);
  const rootNames = (root ?? []).map((e) => e.name);

  // .project.yml
  const metaName = META_FILES.find((f) => rootNames.includes(f));
  let metaRaw: unknown = {};
  let yamlProblem: string | undefined;
  if (metaName) {
    const text = await client.getText(`/repos/${full}/contents/${metaName}`);
    try {
      metaRaw = parseYaml(text ?? "") ?? {};
    } catch (e) {
      yamlProblem = `YAML: ${(e as Error).message.split("\n")[0]}`;
    }
  }
  const { meta, problems } = parseProjectMeta(metaRaw);
  if (yamlProblem) problems.unshift(yamlProblem);

  // Manifests → stack
  const manifests = await Promise.all(
    MANIFESTS.filter((m) => rootNames.includes(m)).map((m) => client.getText(`/repos/${full}/contents/${m}`)),
  );
  const stack = detectStack(manifests.filter((m): m is string => !!m));

  // Workflows → deploy hints
  let workflowFiles: { path: string; text: string }[] = [];
  if (rootNames.includes(".github")) {
    const wf = (await client.get<GhContentEntry[]>(`/repos/${full}/contents/.github/workflows`)) ?? [];
    const files = wf.filter((e) => e.type === "file" && /\.ya?ml$/.test(e.name)).slice(0, 10);
    workflowFiles = (await Promise.all(files.map(async (f) => ({ path: f.path, text: (await client.getText(`/repos/${full}/contents/${f.path}`)) ?? "" })))).filter((f) => !!f.text);
  }
  const workflowTexts = workflowFiles.map((f) => f.text);
  const jobs = scheduledJobs(workflowFiles);
  // Workflows whose latest run failed (your own, live repos only).
  const ci = workflowFiles.length && !gh.archived && !(gh as GhRepo & { contributed?: number }).contributed ? await failingRuns(client, full) : [];

  // Deployments from every source we have, most authoritative first.
  const fromMeta: DetectedDeployment[] = meta.deployments.map((d) => ({
    name: d.name,
    provider: d.provider ?? (d.url ? providerFromUrl(d.url) : undefined),
    url: d.url,
    source: "meta",
    evidence: ".project.yml",
  }));
  const fromGhDeploy = await fetchDeployments(client, full).catch(() => []);
  const fromPages: DetectedDeployment[] = [];
  if (gh.has_pages) {
    const pages = await client.get<{ html_url?: string }>(`/repos/${full}/pages`).catch(() => null);
    if (pages?.html_url) fromPages.push({ name: "github-pages", provider: "github-pages", url: pages.html_url, source: "github-pages" });
  }
  // A link back to the repo itself (e.g. github.com/me/app#readme) is not a deployment.
  const selfLink = (u: string) => {
    const m = /^https?:\/\/(?:www\.)?github\.com\/([^/#?]+)\/([^/#?]+)/i.exec(u);
    return !!m && `${m[1]}/${m[2]}`.toLowerCase() === full.toLowerCase();
  };
  const homepageUrls = [gh.homepage, meta.links.homepage].filter((u): u is string => !!u && /^https?:\/\//.test(u) && !selfLink(u));
  const fromHomepage: DetectedDeployment[] = homepageUrls.map((u) => ({ name: "production", provider: providerFromUrl(u), url: u, source: "homepage" }));
  const fromFiles = detectFromFiles(rootNames, workflowTexts);
  // Metadata/homepage first so stable aliases win over per-deploy URLs.
  const deployments = preferStableUrls(mergeDeployments([fromMeta, fromHomepage, fromPages, fromGhDeploy, fromFiles]));

  // README
  let readme: RepoRecord["readme"];
  let readmeText = "";
  if (readmeJson?.content) {
    readmeText = Buffer.from(readmeJson.content, (readmeJson.encoding as BufferEncoding) || "base64").toString("utf8");
    readme = {
      length: readmeText.length,
      sha: readmeJson.sha,
      excerpt: readmeExcerpt(readmeText),
      intro: readmeIntro(readmeText),
      image: gh.private ? undefined : readmeImage(readmeText, full, gh.default_branch),
    };
  }

  // Cover: config override > README image > a screenshot somewhere in the repo. Never for private repos.
  let cover: string | undefined;
  if (!gh.private) {
    const pinned = config.images[gh.name] ?? config.images[full];
    // A pinned cover that is gone (renamed, converted to WebP) would show an empty card: fall back and say so.
    if (pinned && (await imageGone(pinned, opts.fetch))) opts.log?.(`::warning::images.${gh.name}: ${pinned} is gone (404); using the README image instead. Update the config.`);
    else cover = pinned;
    cover ??= readme?.image;
    if (!cover && !meta.image) {
      const tree = await client.get<{ tree: { path: string; type: string }[] }>(`/repos/${full}/git/trees/${encodeURIComponent(gh.default_branch)}?recursive=1`).catch(() => null);
      cover = pickScreenshot((tree?.tree ?? []).filter((e) => e.type === "blob").map((e) => e.path), full, gh.default_branch);
    }
  }

  // Private repos: their images need the token, so embed one (small enough) in the encrypted admin page.
  let privateCover: string | undefined;
  if (gh.private && !meta.image) {
    let src = readmeText ? readmeImage(readmeText, full, gh.default_branch) : undefined;
    if (!src || !src.startsWith(`https://raw.githubusercontent.com/${full}/`)) {
      const tree = await client.get<{ tree: { path: string; type: string }[] }>(`/repos/${full}/git/trees/${encodeURIComponent(gh.default_branch)}?recursive=1`).catch(() => null);
      src = pickScreenshot((tree?.tree ?? []).filter((e) => e.type === "blob").map((e) => e.path), full, gh.default_branch);
    }
    const prefix = `https://raw.githubusercontent.com/${full}/`;
    const m = src?.startsWith(prefix) ? /^([^/]+)\/(.+)$/.exec(src.slice(prefix.length)) : null;
    if (m) {
      const bytes = await client.getBytes(`/repos/${full}/contents/${m[2]}?ref=${encodeURIComponent(decodeURIComponent(m[1]!))}`).catch(() => null);
      const ext = (m[2]!.split(".").pop() ?? "").toLowerCase();
      const type = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "webp" ? "image/webp" : ext === "gif" ? "image/gif" : "image/png";
      if (bytes && bytes.length <= 400_000) privateCover = `data:${type};base64,${bytes.toString("base64")}`;
    }
  }

  // Summary: explicit > LLM > GitHub description > README excerpt
  let summary = "";
  let summarySource: RepoRecord["summarySource"] = "none";
  let llmTags: string[] = [];
  if (meta.summary) {
    summary = meta.summary;
    summarySource = "meta";
  } else if (opts.summarizer && readme && readme.length >= 200) {
    const s = await opts.summarizer.summarize(full, readme.sha, readmeText, gh.description);
    if (s) {
      summary = s.summary;
      summarySource = "llm";
      llmTags = s.tags;
    }
  }
  if (!summary && gh.description) {
    summary = gh.description;
    summarySource = "description";
  }
  if (!summary && readme?.excerpt) {
    summary = readme.excerpt;
    summarySource = "readme";
  }

  const daysSincePush = Math.max(0, Math.floor((now.getTime() - Date.parse(gh.pushed_at)) / 86_400_000));
  const override = config.projects[gh.name] ?? config.projects[full];
  // Featured: the admin page's ordered pick wins over .project.yml.
  const pick = config.site.featured.map((k) => k.toLowerCase());
  const rank = pick.length ? pick.findIndex((k) => k === gh.name.toLowerCase() || k === full.toLowerCase()) : -1;
  const chosen = override?.status ?? meta.status;
  const statusInferred = !chosen;
  const status = chosen ?? inferStatus({ archived: gh.archived, daysSincePush, staleDays: config.staleDays });
  const stale = !gh.archived && daysSincePush > config.staleDays && !["done", "archived", "paused", "idea"].includes(chosen ?? "");
  // The profile README repo (me/me) and backups aren't projects to show off.
  const isProfileRepo = gh.name.toLowerCase() === gh.owner.login.toLowerCase();
  const showcase = override?.showcase ?? meta.showcase ?? (!gh.fork && !isProfileRepo && !/[-_](backup|old|bak)$/i.test(gh.name) && (!gh.private || config.site.includePrivate));

  const base: Omit<RepoRecord, "health" | "healthScore"> = {
    owner: gh.owner.login,
    name: gh.name,
    fullName: full,
    url: gh.html_url,
    private: gh.private,
    fork: gh.fork,
    archived: gh.archived,
    description: gh.description,
    homepage: gh.homepage || null,
    topics: gh.topics ?? [],
    license: gh.license?.spdx_id && gh.license.spdx_id !== "NOASSERTION" ? gh.license.spdx_id : null,
    defaultBranch: gh.default_branch,
    stars: gh.stargazers_count,
    forks: gh.forks_count,
    openIssues: gh.open_issues_count,
    createdAt: gh.created_at,
    pushedAt: gh.pushed_at,
    languages: languages ?? {},
    stack,
    latestRelease: release ? { tag: release.tag_name, publishedAt: release.published_at, url: release.html_url } : undefined,
    readme,
    hasMetaFile: !!metaName,
    meta: { ...meta, tags: meta.tags.length ? meta.tags : llmTags, featured: pick.length ? rank >= 0 : meta.featured },
    ...(rank >= 0 ? { featuredRank: rank } : {}),
    metaProblems: problems,
    status,
    statusInferred,
    summary,
    summarySource,
    deployments,
    ...(jobs.length ? { jobs } : {}),
    ...(ci.length ? { ci } : {}),
    daysSincePush,
    stale,
    showcase,
    cover,
    privateCover,
    ...((gh as GhRepo & { contributed?: number }).contributed ? { role: "contributor" as const, myCommits: (gh as GhRepo & { contributed?: number }).contributed } : {}),
    activity: Array.isArray(participation?.owner) && participation.owner.length ? participation.owner : undefined,
  };
  return { ...base, health: [], healthScore: 100 };
}

/** Check every deployment URL once (deduped), then compute health. */
export async function finalize(records: RepoRecord[], config: Config): Promise<void> {
  if (config.urlCheck.enabled) {
    const urls = [...new Set(records.flatMap((r) => r.deployments.map((d) => d.url).filter((u): u is string => !!u)))];
    const results = new Map(await pool(urls, 8, async (u) => [u, await checkUrl(u, config.urlCheck.timeoutMs)] as const));
    for (const r of records) for (const d of r.deployments) if (d.url) d.check = results.get(d.url);
  }
  const today = new Date().toISOString().slice(0, 10);
  for (const r of records) {
    const o = config.projects[r.name] ?? config.projects[r.fullName];
    r.health = checkHealth(r, config.language).filter((i) => !o || (!o.ignore.includes(i.id) && !(o.snooze[i.id] && o.snooze[i.id]! >= today)));
    r.healthScore = healthScore(r.health);
  }
}

export async function fetchProfile(client: GitHubClient, login: string): Promise<Profile | undefined> {
  const u = await client.get<GhUser>(`/users/${login}`).catch(() => null);
  if (!u) return undefined;
  return {
    login: u.login,
    name: u.name ?? undefined,
    avatarUrl: u.avatar_url,
    url: u.html_url,
    bio: u.bio ?? undefined,
    location: u.location ?? undefined,
    blog: u.blog || undefined,
    company: u.company ?? undefined,
    twitter: u.twitter_username ?? undefined,
    followers: u.followers,
    publicRepos: u.public_repos,
    createdAt: u.created_at,
  };
}

export async function scan(opts: ScanOptions): Promise<Inventory> {
  const log = opts.log ?? (() => {});
  const repos = await listRepos(opts.client, opts.config, opts.log);
  opts.onList?.(repos);
  log(`Found ${repos.length} repos. Scanning…`);
  const records = await pool(repos, 4, async (gh) => {
    const rec = await scanRepo(gh, opts);
    log(gh.private ? "  ✓ (private repo)" : `  ✓ ${gh.full_name}`);
    return rec;
  });
  log("Checking deployment URLs…");
  await finalize(records, opts.config);
  records.sort((a, b) => Date.parse(b.pushedAt) - Date.parse(a.pushedAt));
  const owners = [...new Set(records.map((r) => r.owner))];
  const primary = opts.config.owners[0] ?? owners[0];
  return {
    generatedAt: (opts.now ?? new Date()).toISOString(),
    tool: { name: "repofolio", version: VERSION },
    owners,
    profile: primary ? await fetchProfile(opts.client, primary) : undefined,
    repos: records,
  };
}
