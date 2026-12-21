import { z } from "zod";

/**
 * `.project.yml` — optional per-repo metadata. Everything is optional:
 * repofolio infers what it can and only needs you to fill in what it can't
 * know (purpose, where secrets live, what a project costs, what's next).
 *
 * Privacy model: fields under `private`, plus `env`, `services`, `domains`
 * and `cost`, are NEVER rendered on the public showcase site. They only
 * appear in the private CATALOG.md / inventory.json kept in your hub repo.
 */

export const STATUSES = ["idea", "active", "maintenance", "paused", "done", "archived"] as const;
export type Status = (typeof STATUSES)[number];

export const PROVIDERS = [
  "vercel", "netlify", "cloudflare", "github-pages", "render", "fly", "railway",
  "heroku", "firebase", "huggingface", "streamlit", "aws", "gcp", "azure",
  "docker", "npm", "pypi", "app-store", "play-store", "chrome-web-store",
  "self-hosted", "other",
] as const;
export type Provider = (typeof PROVIDERS)[number];

/** Where promotion can post. "auto" ones publish through their API when credentials are set; the rest are copy / share links. */
export const PLATFORMS = ["linkedin", "bluesky", "mastodon", "threads", "x", "devto", "discord", "telegram", "hn", "reddit", "facebook", "ptt"] as const;
export type Platform = (typeof PLATFORMS)[number];

/** Post styles (see docs/PROMOTE.md). auto = picked per event. */
export const POST_STYLES = ["auto", "launch", "story", "deepdive", "showcase", "short"] as const;
export type PostStyle = (typeof POST_STYLES)[number];
/** A post style; the old name "recruiter" still reads as "showcase". */
export const postStyle = z.preprocess((v) => (v === "recruiter" ? "showcase" : v), z.enum(POST_STYLES));

const url = z.string().url();

export const LinkSchema = z.object({ label: z.string(), url });

export const DeploymentSchema = z.object({
  name: z.string().default("production"),
  provider: z.enum(PROVIDERS).optional(),
  url: url.optional(),
  branch: z.string().optional(),
  /** Provider console link, e.g. the Vercel project page. */
  dashboard: url.optional(),
  notes: z.string().optional(),
});

export const ServiceSchema = z.object({
  name: z.string(),
  kind: z.enum(["database", "auth", "storage", "api", "llm", "payment", "email", "analytics", "monitoring", "cron", "other"]).optional(),
  dashboard: url.optional(),
  plan: z.string().optional(),
  notes: z.string().optional(),
});

export const DomainSchema = z.object({
  name: z.string(),
  registrar: z.string().optional(),
  /** ISO date, e.g. 2027-03-01 */
  expires: z.string().optional(),
  autoRenew: z.boolean().optional(),
});

export const ProjectMetaSchema = z.object({
  name: z.string().optional(),
  status: z.enum(STATUSES).optional(),
  /** One-liner. Overrides the auto/LLM summary. */
  summary: z.string().optional(),
  purpose: z.string().optional(),
  /** Screenshot / cover image for the showcase. Defaults to the first README image, then GitHub's social preview. */
  image: url.optional(),
  tags: z.array(z.string()).default([]),
  started: z.string().optional(),
  links: z.object({
    homepage: url.optional(),
    docs: url.optional(),
    demo: url.optional(),
    video: url.optional(),
    slides: url.optional(),
    paper: url.optional(),
    design: url.optional(),
    other: z.array(LinkSchema).default([]),
  }).default({ other: [] }),
  deployments: z.array(DeploymentSchema).default([]),
  services: z.array(ServiceSchema).default([]),
  domains: z.array(DomainSchema).default([]),
  /** Names of env vars and WHERE their values live. Never the values. */
  env: z.object({
    location: z.string().optional(),
    vars: z.array(z.string()).default([]),
  }).optional(),
  cost: z.object({
    monthly: z.number().optional(),
    currency: z.string().default("USD"),
    notes: z.string().optional(),
  }).optional(),
  next: z.array(z.string()).default([]),
  related: z.array(z.string()).default([]),
  /** true = always show on public site (even if private repo), false = never. */
  showcase: z.boolean().optional(),
  /** Pin to the top of the showcase. */
  featured: z.boolean().default(false),
  private: z.record(z.string(), z.unknown()).optional(),
});
export type ProjectMeta = z.infer<typeof ProjectMetaSchema>;

export const THEME_PRESETS = ["cyber", "midnight", "matrix", "synthwave", "ocean", "ember", "aurora", "mono", "paper", "daylight"] as const;
export const BACKGROUNDS = ["particles", "grid", "matrix", "aurora", "stars", "circuit", "none"] as const;
export const LAYOUTS = ["grid", "list"] as const;
export const FONTS = ["sans", "mono", "display", "system"] as const;
export const ANIMATIONS = ["full", "subtle", "off"] as const;
export const GLOWS = ["none", "soft", "strong"] as const;
export const MODES = ["simple", "tech"] as const;
export const SCHEMES = ["auto", "light", "dark"] as const;
/** "stack" and "activity" are accepted for older configs and render as "stats". */
export const SECTIONS = ["hero", "featured", "projects", "stats", "status", "timeline", "stack", "activity"] as const;
/** status (the deployment table) is left out by default; the admin page has its own live status page. */
export const DEFAULT_SECTIONS = ["hero", "featured", "projects", "stats", "timeline"] as const;

export const ThemeSchema = z.object({
  /** simple = clean, quiet design (light/dark follows the system). tech = presets, canvas effects, glow, motion. */
  mode: z.enum(MODES).default("simple"),
  /** Light / dark for simple mode. */
  scheme: z.enum(SCHEMES).default("auto"),
  /** Tech mode only. */
  preset: z.enum(THEME_PRESETS).default("cyber"),
  /** Override the preset's accent, e.g. "#22d3ee". */
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  /** Override the page background colour, e.g. "#101418". Text colour adapts automatically. */
  bgColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  background: z.enum(BACKGROUNDS).default("particles"),
  /** grid = cards, list = compact rows. Older values (bento, compact) fall back to grid. */
  layout: z.enum(LAYOUTS).catch("grid").default("grid"),
  font: z.enum(FONTS).default("sans"),
  animation: z.enum(ANIMATIONS).default("full"),
  /** Glow / neon intensity on buttons, cards, avatar and text. */
  glow: z.enum(GLOWS).default("soft"),
  /** Corner radius in px. */
  radius: z.number().int().min(0).max(32).default(16),
  /** Cover images on project cards (tech mode). */
  covers: z.boolean().default(true),
  cursorGlow: z.boolean().default(true),
  /** 3D tilt on hover (tech mode). */
  tilt: z.boolean().default(true),
  /** Load Inter / JetBrains Mono / Space Grotesk / Noto Sans TC from Google Fonts. */
  webFonts: z.boolean().default(true),
});

export const SiteSchema = z.object({
  title: z.string().optional(),
  tagline: z.string().optional(),
  /** Include private repos that don't set showcase: true. Default false. */
  includePrivate: z.boolean().default(false),
  links: z.array(LinkSchema).default([]),
  theme: ThemeSchema.default(ThemeSchema.parse({})),
  hero: z.object({
    /** Lines cycled by the typing animation, e.g. ["Full-stack developer", "ML tinkerer"]. */
    roles: z.array(z.string()).default([]),
    /** Overrides the GitHub bio. */
    intro: z.string().optional(),
    /** Show the animated terminal next to the hero. */
    terminal: z.boolean().default(true),
    avatar: z.boolean().default(true),
  }).default({ roles: [], terminal: true, avatar: true }),
  /** Which sections to show, in order. */
  sections: z.array(z.enum(SECTIONS)).default([...DEFAULT_SECTIONS]),
  /** Put every section on one long page instead of separate pages (home, projects, stack, …). */
  singlePage: z.boolean().default(false),
  /** Let visitors open the ⚙ panel and play with the theme (their choice is saved in their browser). */
  customizer: z.boolean().default(true),
  /** Canonical URL of the published site (for og:url and the profile "All projects" link). */
  url: z.string().url().optional(),
  /** Share preview image (og:image) for LinkedIn, Threads, Slack…: a 1200x630 PNG or JPEG. Defaults to your avatar. */
  ogImage: z.string().url().optional(),
  /** Featured projects in order (name or owner/name), picked in the admin page. Empty = `featured: true` in .project.yml, else the most starred. */
  featured: z.array(z.string()).max(12).default([]),
});

export const PublishSchema = z.object({
  /** owner/name of the target repo, e.g. you/you.github.io */
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  /** Branch to commit to. Defaults to the repo's default branch. */
  branch: z.string().optional(),
  /** Folder inside the target repo, e.g. "public/projects". */
  path: z.string().default("repofolio"),
  message: z.string().default("chore: update project showcase (repofolio)"),
});

export const ConfigSchema = z.object({
  /** GitHub users/orgs whose repos to scan. Defaults to the token's user. */
  owners: z.array(z.string()).default([]),
  /** Extra repos as owner/name (e.g. ones in an org you don't fully scan). */
  repos: z.array(z.string()).default([]),
  /** Repo names or owner/name to skip. Supports trailing * wildcard. */
  exclude: z.array(z.string()).default([]),
  /** Repos in organisations (or someone else's repos) that you have commits in, e.g. team or research projects. */
  contributions: z.object({
    enabled: z.boolean().default(false),
    /** Your commits a repo needs before it counts as yours to show. */
    minCommits: z.number().int().min(1).max(100).default(3),
    /** Organisations (or users) to look through as well, for tokens that can't list your memberships (fine-grained tokens). */
    orgs: z.array(z.string()).default([]),
  }).prefault({}),
  /** A personal website repo the admin page can add entries to (projects, side projects, awards, certificates, experience). */
  /** The block repofolio keeps in a profile README (`profile-readme` input). */
  profile: z.object({
    /** featured: the showcase order. recent: the latest pushed projects, with the date (shows you keep building). */
    sort: z.enum(["featured", "recent"]).default("featured"),
    limit: z.number().int().min(1).max(20).default(6),
    /** A heading above the list, e.g. "### 最近在做". */
    title: z.string().optional(),
  }).prefault({}),
  personalSite: z.object({
    repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/).optional(),
    branch: z.string().default("main"),
    /** The TypeScript file that holds the site's data arrays (projects, builds, awards, certifications, experience). */
    data: z.string().default("src/data/portfolio.ts"),
    /** Detail pages for builds, keyed by id. */
    details: z.string().default("src/data/buildsDetail.ts"),
    /** Folder whose files are served at the site root (images go here). */
    publicDir: z.string().default("public"),
    /** Path prefix the site is served under, e.g. "/personal_web". */
    base: z.string().default(""),
    url: z.string().url().optional(),
    /** Repos that are already on the site under another name, or that shouldn't be suggested. */
    skip: z.array(z.string()).default([]),
  }).prefault({}),
  includeForks: z.boolean().default(false),
  includeArchived: z.boolean().default(true),
  includePrivate: z.boolean().default(true),
  staleDays: z.number().int().positive().default(90),
  urlCheck: z.object({
    enabled: z.boolean().default(true),
    timeoutMs: z.number().int().positive().default(10000),
  }).default({ enabled: true, timeoutMs: 10000 }),
  /** Language for reports, health messages and LLM summaries. */
  language: z.enum(["en", "zh-TW"]).default("en"),
  /**
   * Claude (optional). Nothing is ever sent unless the ANTHROPIC_API_KEY secret is set; without it every
   * feature falls back to templates and rules. Usage and cost are recorded per month on the state branch.
   */
  llm: z.object({
    /** Model for every feature. Sonnet 5.5 ≈ $2 / $10 per million tokens in / out. */
    model: z.string().default("claude-sonnet-5-5"),
    /** Per-feature model override, e.g. { competitors: claude-opus-5-5 }. */
    models: z.object({
      summaries: z.string().optional(),
      intros: z.string().optional(),
      drafts: z.string().optional(),
      competitors: z.string().optional(),
      site: z.string().optional(),
    }).prefault({}),
    /** Which features may use Claude. */
    features: z.object({
      /** One-line README summaries for the catalog (off by default: the GitHub description usually does). */
      summaries: z.boolean().default(false),
      /** Short bilingual project intros from each README. */
      intros: z.boolean().default(true),
      /** Post drafts in your chosen style. */
      drafts: z.boolean().default(true),
      /** Picking real competitors, the feature table and next steps. */
      competitors: z.boolean().default(true),
      /** Personal-site entries for new repos, written after the site's own entries (a few per run, cached). */
      site: z.boolean().default(true),
    }).prefault({}),
    /** Stop calling Claude once this month's spend reaches this many USD (0 = no cap). */
    monthlyBudget: z.number().min(0).default(5),
    /** Older configs: same as features.summaries. */
    enabled: z.boolean().default(false),
  }).prefault({}),
  /** Fetch 52-week commit activity per repo (one extra request each). */
  activity: z.boolean().default(true),
  /** Cover image per repo (name or owner/name → image URL). Wins over README screenshots; private repos never get one. */
  images: z.record(z.string(), z.string().url()).default({}),
  site: SiteSchema.default(SiteSchema.parse({})),
  /** Push the public site into another repo (e.g. your existing GitHub Pages site). */
  publish: PublishSchema.optional(),
  /**
   * Private admin view: the same site with every repo + health/env info, written to out/admin.html.
   * Commit it to your (private) hub repo; the public site gets an admin.html login page that loads it
   * with a GitHub token that can read the hub repo, so the data never leaves GitHub's access control.
   */
  admin: z.object({
    enabled: z.boolean().default(true),
    /**
     * encrypted: publish the admin page encrypted with the REPOFOLIO_ADMIN_PASSWORD env var (works from one public repo).
     * repo: keep it in a private repo and open it with a GitHub token.
     * auto: encrypted when the password is set, otherwise repo.
     */
    mode: z.enum(["auto", "encrypted", "repo"]).default("auto"),
    /** File name of the admin page on the public site. Pick something only you know. */
    page: z.string().regex(/^[\w.-]+\.html$/, "must be a plain file name ending in .html").default("admin.html"),
    /** Show a 🔒 link to the admin page in the public site's footer. */
    link: z.boolean().default(false),
    /** repo mode: owner/name of the private repo holding admin.html. Defaults to GITHUB_REPOSITORY in Actions. */
    repo: z.string().optional(),
    /** repo mode: path of admin.html inside that repo. */
    path: z.string().default("admin.html"),
  }).default({ enabled: true, mode: "auto", page: "admin.html", link: false, path: "admin.html" }),
  /**
   * LocalDeck: a localdeck.json written by LocalDeck (`localdeck export --out localdeck.json`).
   * The admin page then shows which repos run on your machine, whether they're up, their uptime
   * and which AI providers their code uses. Never on the public site. Relative to where repofolio runs.
   * Public hub repo: leave this out and put the JSON in the REPOFOLIO_LOCALDECK secret instead.
   */
  localdeck: z.object({ file: z.string().optional() }).default({}),
  /**
   * Promotion: turn what happens across your repos (new project, release, star milestone, site going live,
   * weekly digest) into per-platform post drafts. You review, edit and approve them in the admin page;
   * approved posts go out from the Action with your own platform tokens. Needs a GitHub Action run.
   */
  promote: z.object({
    enabled: z.boolean().default(false),
    /** Platforms to draft for. Ones without credentials get a copy button / prefilled share link instead. */
    platforms: z.array(z.enum(PLATFORMS)).default(["linkedin", "bluesky", "threads", "x", "devto", "hn"]),
    /** Language of the drafts. Defaults to `language`. */
    language: z.enum(["en", "zh-TW"]).optional(),
    events: z.object({
      newProject: z.boolean().default(true),
      release: z.boolean().default(true),
      live: z.boolean().default(true),
      /** Star counts that trigger a milestone post. */
      stars: z.array(z.number().int().positive()).default([10, 25, 50, 100, 250, 500, 1000, 2500, 5000]),
      /** Day for the weekly "what I shipped" digest, or false. */
      weekly: z.union([z.enum(["sun", "mon", "tue", "wed", "thu", "fri", "sat"]), z.literal(false)]).default("mon"),
      /** On the very first run, draft one post that introduces the whole portfolio. */
      intro: z.boolean().default(true),
    }).prefault({}),
    /** Weekly digest may say "plus N private projects" (numbers only, never names). */
    mentionPrivate: z.boolean().default(false),
    /** Write drafts with Claude (needs ANTHROPIC_API_KEY). auto = when the key is set. Falls back to templates. */
    llm: z.union([z.boolean(), z.literal("auto")]).default("auto"),
    /** Default writing style: showcase (the default: what it is, one or two facts, the link), launch, story, deepdive, short, or auto (per event). Changeable per draft in the admin page. */
    style: postStyle.default("showcase"),
    /** Extra hashtags for every post (without #). */
    hashtags: z.array(z.string()).default([]),
    /** Pending drafts older than this are dropped. */
    expireDays: z.number().int().positive().default(30),
  }).prefault({}),
  /**
   * Competitor analysis per project (admin page only): similar GitHub repos by topic / keywords,
   * how you compare (stars, activity, demo, license), and with Claude a short positioning + ideas.
   */
  competitors: z.object({
    enabled: z.boolean().default(true),
    /** How many competitors to keep per project. */
    count: z.number().int().min(1).max(10).default(5),
    /** Re-analyse a project after this many days. */
    refreshDays: z.number().int().positive().default(14),
    /** Projects analysed per run (GitHub search allows 30 requests a minute). */
    perRun: z.number().int().min(1).max(50).default(8),
    /** Include private projects (results only ever appear in the encrypted / private admin page). */
    includePrivate: z.boolean().default(true),
    llm: z.union([z.boolean(), z.literal("auto")]).default("auto"),
  }).prefault({}),
  /**
   * Per-project decisions made in the admin page (or by hand), keyed by repo name or owner/name:
   * a status that wins over .project.yml, whether it goes on the public site, health checks to ignore, and checks
   * snoozed until a date.
   */
  projects: z.record(z.string(), z.object({
    status: z.enum(STATUSES).optional(),
    /** false keeps it off the public site (the admin page's eye toggle); wins over .project.yml. */
    showcase: z.boolean().optional(),
    ignore: z.array(z.string()).default([]),
    snooze: z.record(z.string(), z.string()).default({}),
  })).default({}),
  /** Where repofolio keeps state between runs (seen events, drafts, competitor cache): a branch of the hub repo. */
  state: z.object({
    branch: z.string().default("repofolio-data"),
  }).prefault({}),
  output: z.object({
    dir: z.string().default("out"),
  }).default({ dir: "out" }),
  issues: z.object({
    /** Open an issue in the hub repo for each stale project. */
    stale: z.boolean().default(false),
    /** owner/name of the hub repo. Defaults to GITHUB_REPOSITORY in Actions. */
    repo: z.string().optional(),
  }).default({ stale: false }),
});
export type Config = z.infer<typeof ConfigSchema>;

/** Parse .project.yml content leniently: collect problems instead of throwing. */
export function parseProjectMeta(raw: unknown): { meta: ProjectMeta; problems: string[] } {
  // YAML keys left with only comments under them parse as null; treat as absent.
  let data: unknown = raw && typeof raw === "object" && !Array.isArray(raw) ? stripNulls(structuredClone(raw)) : {};
  const problems: string[] = [];
  // Drop only the offending fields so one typo doesn't discard the whole file.
  for (let attempt = 0; attempt < 20; attempt++) {
    const result = ProjectMetaSchema.safeParse(data);
    if (result.success) return { meta: result.data, problems };
    for (const issue of result.error.issues) {
      problems.push(`${issue.path.join(".") || "(root)"}: ${issue.message}`);
      if (issue.path.length === 0) data = {};
      else deletePath(data, issue.path);
    }
  }
  return { meta: ProjectMetaSchema.parse({}), problems };
}

function stripNulls<T>(v: T): T {
  if (Array.isArray(v)) return v.filter((x) => x !== null).map(stripNulls) as T;
  if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) {
      if (x === null) delete (v as Record<string, unknown>)[k];
      else (v as Record<string, unknown>)[k] = stripNulls(x);
    }
  }
  return v;
}

function deletePath(obj: unknown, path: PropertyKey[]): void {
  let cur = obj as Record<PropertyKey, unknown>;
  for (const key of path.slice(0, -1)) {
    const next = cur?.[key];
    if (!next || typeof next !== "object") return;
    cur = next as Record<PropertyKey, unknown>;
  }
  const last = path[path.length - 1]!;
  if (Array.isArray(cur) && typeof last === "number") cur.splice(last, 1);
  else delete cur[last];
}
