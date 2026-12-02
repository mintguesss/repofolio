import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { CONFIG_FILES, loadConfig } from "./config.js";
import { saveSettings } from "./settings.js";
import { GitHubClient } from "./github.js";
import { openStaleIssues } from "./issues.js";
import { publishSite } from "./publish.js";
import { profileTitle, renderProfileSection, spliceProfile } from "./render/card.js";
import { redact, writeOutputs, summaryLine } from "./run.js";
import { AI_FEATURES, AiMeter, type AiFeature } from "./ai.js";
import { analyzeCompetitors } from "./competitors.js";
import { attachBriefs, writeIntros } from "./intro.js";
import { parseRequests, runPromote } from "./promote/index.js";
import { personalSite } from "./personal.js";
import type { AdminExtras } from "./render/site/promo.js";
import { scan } from "./scan.js";
import { GitHubStateStore, emptyState, type State } from "./state.js";
import { collectPulse, mergeTraffic } from "./pulse.js";
import { Summarizer } from "./summarize.js";
import { VERSION } from "./version.js";

const input = (name: string, def = ""): string => process.env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`]?.trim() || def;
const bool = (name: string, def: boolean): boolean => {
  const v = input(name);
  return v ? /^(true|1|yes)$/i.test(v) : def;
};

function setOutput(name: string, value: string) {
  const f = process.env.GITHUB_OUTPUT;
  if (f) appendFileSync(f, `${name}<<__RF__\n${value}\n__RF__\n`);
}

async function run() {
  const token = input("token") || process.env.GITHUB_TOKEN;
  const hub = process.env.GITHUB_REPOSITORY;
  const requests = parseRequests(input("posts"), (m) => console.log(m));
  // Settings saved in the admin page: patch the config file (committed back to the repo) before loading it.
  const configPath = input("config") || CONFIG_FILES.find((f) => existsSync(f)) || ".github/repofolio.config.yml";
  for (const req of requests) {
    if (req.op !== "config" || !hub) continue;
    const writer = new GitHubClient({ token: input("state-token") || process.env.GITHUB_TOKEN || token, userAgent: `repofolio-action/${VERSION}` });
    await saveSettings({ client: writer, repo: hub, branch: process.env.GITHUB_REF_NAME || "main", path: configPath, patch: req.set, log: (m) => console.log(m) })
      .catch((e) => console.log(`::warning::${(e as Error).message.slice(0, 300)}`));
  }
  const { config } = loadConfig(existsSync(configPath) ? configPath : undefined);
  const outDir = input("out", config.output.dir);
  if (input("language") === "en" || input("language") === "zh-TW") config.language = input("language") as "en" | "zh-TW";
  if (bool("llm", config.llm.enabled)) config.llm.enabled = true;

  // The workflow's own token can still read public repos when an organisation refuses the personal one.
  const client = new GitHubClient({ token, fallbackToken: input("state-token") || process.env.GITHUB_TOKEN, userAgent: `repofolio-action/${VERSION}` });
  const password = process.env.REPOFOLIO_ADMIN_PASSWORD;
  const env = process.env as Record<string, string | undefined>;
  const wantCompetitors = config.competitors.enabled && config.admin.enabled;
  const hasClaude = !!env.ANTHROPIC_API_KEY;

  // State (post queue, competitor cache, intros, Claude usage) lives on a branch of the hub repo.
  // Loaded before the scan so README summaries count towards the monthly Claude budget too.
  const useState = !!hub && (config.promote.enabled || requests.length > 0 || wantCompetitors || hasClaude || !!config.personalSite.repo);
  const store = useState
    ? new GitHubStateStore(new GitHubClient({ token: input("state-token") || process.env.GITHUB_TOKEN || token, userAgent: `repofolio-action/${VERSION}` }), hub!, config.state.branch, password)
    : undefined;
  let state: State = emptyState();
  if (store) {
    try {
      state = await store.load();
    } catch (e) {
      console.log(`::warning::state: can't read the ${config.state.branch} branch (${(e as Error).message.slice(0, 160)}); starting fresh`);
    }
  }
  const meter = new AiMeter(config, state.usage, env, (m) => console.log(m));
  const summarizer = meter.configured("summaries") && hasClaude
    ? new Summarizer({ model: meter.model("summaries"), lang: config.language, cachePath: join(outDir, ".cache", "summaries.json"), meter })
    : undefined;

  // Logs of a public repo are public: mask every private repo name before anything can print it.
  const onList = (repos: { name: string; full_name: string; private: boolean }[]) => {
    for (const r of repos) if (r.private) console.log(`::add-mask::${r.full_name}\n::add-mask::${r.name}`);
  };
  let inv = await scan({ config, client, summarizer, log: (m) => console.log(m), onList });
  const full = inv;
  summarizer?.save();

  // Safety: if the hub repo itself is public, never write private details into it.
  const hubRepo = hub ? await client.get<{ private: boolean }>(`/repos/${hub}`).catch(() => null) : null;
  if (hubRepo && !hubRepo.private && inv.repos.some((r) => r.private)) {
    // Public repo: plaintext outputs never get private repos; only the encrypted admin page sees them.
    if (!password) console.log(`::notice::${hub} is public, so private repos are left out of CATALOG.md and inventory.json. Set REPOFOLIO_ADMIN_PASSWORD to get them in the encrypted admin page.`);
    inv = redact(inv);
  }
  const encrypted = !!password && config.admin.mode !== "repo";

  const extras: AdminExtras = {};
  const wf = /\/\.github\/workflows\/([^@]+)@/.exec(process.env.GITHUB_WORKFLOW_REF ?? "")?.[1];
  if (hub && wf) extras.dispatch = { repo: hub, workflow: wf, ref: process.env.GITHUB_REF_NAME || "main" };
  // "Don't add this to my site": remembered on the state branch. "Have Claude write it": queued until Claude has.
  for (const req of requests) {
    if (req.op !== "site") continue;
    if (req.act === "claude") { state.site = { dismissed: [], ...state.site, redo: [...new Set([...(state.site?.redo ?? []), req.repo])] }; continue; }
    const list = new Set(state.site?.dismissed ?? []);
    if (req.act === "dismiss") list.add(req.repo); else list.delete(req.repo);
    state.site = { ...state.site, dismissed: [...list] };
  }
  // Traffic, new stars and forks for the admin overview; daily traffic accumulates on the state branch.
  if (config.admin.enabled) {
    const pulse = await collectPulse(client, full.repos, { log: (m) => console.log(m), self: [...full.owners, ...config.owners, ...(full.profile ? [full.profile.login] : [])] }).catch((e) => { console.log(`::warning::traffic: ${(e as Error).message.slice(0, 200)}`); return undefined; });
    if (pulse) {
      // Traffic is the owner's private data: keep history only where nobody else can read it.
      if (store && (!!password || hubRepo?.private === true)) { state.traffic = mergeTraffic(state.traffic, pulse.traffic); pulse.traffic = state.traffic; }
      extras.pulse = pulse;
    }
  }
  if (config.personalSite.repo && config.admin.enabled) {
    extras.site = await personalSite({ config, client, repos: full.repos, state, meter, log: (m) => console.log(m) })
      .catch((e) => { console.log(`::warning::personal site: ${(e as Error).message.slice(0, 200)}`); return undefined; });
  }
  if (store) {
    // Private repos may only enter the state when nobody else can read it: encrypted, or a private hub.
    const allowPrivate = !!password || hubRepo?.private === true;
    // Short bilingual intros (Claude), before drafting so posts can use the feature list.
    if (meter.allowed("intros")) await writeIntros(full.repos, { state, meter, allowPrivate, log: (m) => console.log(m) }).catch((e) => console.log(`::warning::intros: ${(e as Error).message.slice(0, 200)}`));
    attachBriefs(full.repos, state, config.language);
    attachBriefs(inv.repos, state, config.language);
    if (config.promote.enabled || requests.length) {
      const res = await runPromote({ inv: full, config, state, requests, env, meter, log: (m) => console.log(m) });
      extras.promote = {
        enabled: config.promote.enabled,
        platforms: config.promote.platforms,
        posts: state.posts,
        connections: res.connections,
      };
    }
    if (wantCompetitors) {
      await analyzeCompetitors(full.repos, { config, client, state, allowPrivate, llm: config.competitors.llm !== false && meter.configured("competitors") && hasClaude, meter, log: (m) => console.log(m) })
        .catch((e) => console.log(`::warning::competitors: ${(e as Error).message.slice(0, 200)}`));
      extras.competitors = { enabled: true, reports: state.competitors };
    }
    if (!allowPrivate) {
      // Plain JSON on a public branch: keep it to public repos.
      const pub = new Set(full.repos.filter((r) => !r.private).map((r) => r.fullName));
      for (const k of Object.keys(state.competitors)) if (!pub.has(k)) delete state.competitors[k];
      for (const k of Object.keys(state.intros)) if (!pub.has(k)) delete state.intros[k];
    }
    const m = meter.month();
    if (m.calls) console.log(`claude: ${m.calls} call(s) this month, $${m.usd.toFixed(3)}${meter.budget ? ` of $${meter.budget}` : ""}`);
    try {
      await store.save(state);
    } catch (e) {
      console.log(`::warning::state: can't write the ${config.state.branch} branch; give the workflow "permissions: contents: write" (${(e as Error).message.slice(0, 160)})`);
    }
  }
  extras.ai = { hasKey: hasClaude, model: config.llm.model, budget: meter.budget, features: Object.fromEntries(AI_FEATURES.map((f) => [f, meter.configured(f)])) as Record<AiFeature, boolean>, usage: state.usage };

  const out = writeOutputs(inv, config, outDir, { adminInv: encrypted ? full : inv, extras, log: (m) => console.log(m) });
  const line = summaryLine(inv);
  console.log(line);

  if (bool("stale-issues", config.issues.stale) && hub) {
    const created = await openStaleIssues(client, config.issues.repo ?? hub, inv.repos, config.language);
    if (created.length) console.log(`Opened ${created.length} stale issue(s)`);
  }

  // One README per line, optionally "path:lang" (e.g. README.md:zh-TW and README.en.md:en).
  for (const line of input("profile-readme").split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const m = /^(.*?)(?::(en|zh-TW))?$/.exec(line)!;
    const path = m[1]!, lang = (m[2] as "en" | "zh-TW" | undefined) ?? config.language;
    // A checkout that failed (no access) should not fail the whole run.
    if (!existsSync(dirname(path) || ".")) { console.log(`::warning::profile-readme: ${dirname(path)} not found, skipped`); continue; }
    const before = existsSync(path) ? readFileSync(path, "utf8") : "";
    writeFileSync(path, spliceProfile(before, renderProfileSection(inv, lang, { siteUrl: input("site-url") || config.site.url, sort: config.profile.sort, limit: config.profile.limit, title: profileTitle(config.profile, lang, config.language) })));
  }

  if (config.publish && bool("publish", true)) {
    const publishToken = input("publish-token");
    const pubClient = publishToken ? new GitHubClient({ token: publishToken, userAgent: `repofolio-action/${VERSION}` }) : client;
    const res = await publishSite(pubClient, config.publish, join(outDir, "site"), { log: (m) => console.log(m), extra: config.admin.enabled ? [config.admin.page] : [] });
    setOutput("published", res.commit ?? "");
  }

  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (summaryFile) {
    const attention = inv.repos.flatMap((r) => (r.private ? [] : r.health.filter((i) => i.level === "error")).map((i) => `- **${r.name}**: ${i.message}`));
    appendFileSync(summaryFile, `## repofolio\n\n${line}\n\n${attention.length ? attention.join("\n") : "No errors 🎉"}\n`);
  }
  setOutput("summary", line);
  setOutput("site-dir", join(outDir, "site"));
  setOutput("catalog", join(outDir, "CATALOG.md"));
  setOutput("files", out.files.join("\n"));
}

run().catch((e) => {
  console.log(`::error::${(e as Error).message}`);
  process.exit(1);
});
