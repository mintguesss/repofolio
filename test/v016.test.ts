import { describe, expect, it } from "vitest";
import { readmeImages, readmeIntro, scheduledJobs } from "../src/detect.js";
import { checkHealth } from "../src/health.js";
import { countEvents, latestFailures, mergeTraffic } from "../src/pulse.js";
import { draftFor, exampleDetail, isZh, kindOf, personalSite, screenshotsOf, readmeDiagram, shortTitle, siteEntries, splitFeature } from "../src/personal.js";
import { personalKit } from "../src/personal-kit.js";
import { templateDraft } from "../src/promote/draft.js";
import { categoryOf, pickFeatured, selectShowcase } from "../src/render/public.js";
import { profileTitle, renderProfileSection } from "../src/render/card.js";
import { renderSite } from "../src/render/site.js";
import { applyPatch } from "../src/settings.js";
import { ConfigSchema, parseProjectMeta } from "../src/schema.js";
import { emptyState } from "../src/state.js";
import type { Inventory, RepoRecord } from "../src/types.js";

const NOW = new Date("2026-11-25T03:00:00Z");
const days = (n: number) => new Date(NOW.getTime() - n * 86400000).toISOString();
function rec(name: string, extra: Partial<RepoRecord> = {}): RepoRecord {
  return {
    owner: "me", name, fullName: `me/${name}`, url: `https://github.com/me/${name}`, private: false, fork: false, archived: false,
    description: `${name} turns markdown notes into flashcards`, homepage: null, topics: [], license: "MIT", defaultBranch: "main",
    stars: 4, forks: 0, openIssues: 0, createdAt: days(300), pushedAt: days(3), languages: { TypeScript: 100 }, stack: ["Next.js"],
    hasMetaFile: false, meta: parseProjectMeta({}).meta, metaProblems: [], status: "active", statusInferred: true,
    summary: `${name} turns markdown notes into flashcards`, summarySource: "description", deployments: [], daysSincePush: 3, stale: false,
    health: [], healthScore: 90, showcase: true, readme: { length: 2000, sha: "x", excerpt: "" }, ...extra,
  };
}
const inv = (repos: RepoRecord[]): Inventory => ({ generatedAt: NOW.toISOString(), tool: { name: "repofolio", version: "test" }, owners: ["me"], repos });

const README = `# MingLu

這是明路的板子版本。所有模型都在板子上離線執行。

## 設計

- **Gemma 用 LiteRT-LM，不用 llama.cpp**：llama.cpp 每生成一個字都要重讀，一題約 9 分鐘。LiteRT-LM 版一題約 22 秒。
- **影像用最低解析度（70 tokens）**：影像編碼固定約 19.5 秒。140 tokens 要多等約 30 秒。
- **Whisper 常駐**：每次重啟會把 Gemma 擠出記憶體，每題多讀 300~700MB。
- **讀字改用 Gemma**：EasyOCR 要 90~160 秒。

## 架構

\`\`\`
手機
  ↓ HTTPS
板子
  ├─ YOLOv8n
  └─ Gemma
\`\`\`
`;

describe("personal site drafts", () => {
  it("keeps a single ~ (a range) and splits bold-headed bullets", () => {
    const intro = readmeIntro(README);
    expect(intro.features.join(" ")).toContain("300~700MB");
    expect(splitFeature(intro.features[0]!)).toEqual({ head: "Gemma 用 LiteRT-LM，不用 llama.cpp", body: expect.stringContaining("一題約 9 分鐘") });
  });

  it("short titles stop at a clause break and never inside a word", () => {
    expect(shortTitle("Gemma 用 LiteRT-LM，不用 llama.cpp", 12)).toBe("Gemma 用 LiteRT-LM");
    expect(shortTitle("vm.swappiness 設 180 的原因很長很長很長很長", 6)).toBe("vm.swappiness…");
  });

  it("fills every detail section, puts choices under decisions and uses the README diagram", () => {
    const r = rec("minglu_kneopi", { description: "視障者的繁中隨身視覺助理", languages: { Python: 10, Shell: 5, Batchfile: 1 }, stack: ["Transformers"], readme: { length: README.length, sha: "x", excerpt: "", intro: readmeIntro(README) } });
    const f = draftFor(r, ["Applied ML"], README).form;
    for (const k of ["description", "oneLiner", "highlights", "problem", "features", "decisions", "architecture", "techStack"]) expect(f[k], k).toBeTruthy();
    expect(f.tags).not.toMatch(/Shell|Batchfile/);
    expect(f.decisions).toContain("Gemma 用 LiteRT-LM，不用 llama.cpp");
    expect(f.architecture).toContain("├─ YOLOv8n");
    expect(f.oneLiner).not.toBe(f.problem);
    expect(readmeDiagram("```bash\nnpm i\nnpm run dev\n-> ok\n```")).toEqual([]);
    expect(personalKit().missing("build", f)).toEqual([]);
  });

  it("rule drafts are Chinese only: Claude's Chinese intro or a Chinese README, never English prose", () => {
    const en = "# Yena\n\nAn unofficial fan site for YENA with a schedule and a discography.\n\n## Features\n\n- **Schedule**: upcoming shows in one list.\n- **Discography**: every album with links.\n";
    const r = rec("yena-fansite", { description: "YENA unofficial fan site", readme: { length: en.length, sha: "x", excerpt: "", intro: readmeIntro(en) } });
    const f = draftFor(r, [], en).form;
    for (const k of ["description", "oneLiner", "problem", "highlights", "features"]) expect(f[k], k).toBe("");
    expect(draftFor(r, [], en).summary).toBe("");
    const zh = "# Yena\n\nEnglish · MIT 授權 · 純 HTML\n\n崔叡娜的非官方粉絲網站，整理行程和專輯。\n\n## 功能\n\n- **行程**：近期活動排成一張清單。\n- **專輯**：每張專輯附上連結。\n";
    const g = draftFor(r, [], en, zh).form;
    expect(g.description).toBe("崔叡娜的非官方粉絲網站，整理行程和專輯。");
    expect(g.features).toContain("行程");
    const b = draftFor(rec("yena-fansite", { description: "YENA unofficial fan site", brief: { about: "崔叡娜的非官方粉絲網站。", features: ["行程表", "專輯列表"] } }), []);
    expect(b.form.description).toBe("崔叡娜的非官方粉絲網站。");
    expect(b.summary).toBe("崔叡娜的非官方粉絲網站。");
    expect(isZh("Gemma 用 LiteRT-LM，不用 llama.cpp")).toBe(true);
    expect(isZh("Taiwan & US stock terminal")).toBe(false);
  });

  it("the kit reports empty sections instead of inventing a decision, and converts build ↔ project", () => {
    const K = personalKit();
    expect(K.missing("build", { title: "x", description: "d", highlights: "a | b | c" })).toEqual(expect.arrayContaining(["decisions", "architecture", "features", "problem"]));
    const p = K.convert("project", { title: "x", github: "https://github.com/me/x", demo: "", highlights: "快 | 一題 22 秒 | 細節\n小 | 2GB | " });
    expect(p).toMatchObject({ kind: "project", link: "https://github.com/me/x", highlights: "快\n小" });
  });

  it("lists the entries already on the site, builds and projects only", () => {
    const data = "export const siteData = {\n  projects: [\n    {\n      id: 'aidit',\n      title: 'Aidit 修業規劃',\n      link: 'https://github.com/me/aidit',\n    },\n  ],\n\n  builds: [\n    {\n      id: \"minglu-kneopi\",\n      title: \"MingLu on KNEO Pi\",\n    },\n  ],\n  awards: [\n    { title: \"書卷獎\" },\n  ],\n}\n";
    expect(siteEntries(data)).toEqual([
      { section: "builds", id: "minglu-kneopi", title: "MingLu on KNEO Pi", gh: undefined },
      { section: "projects", id: "aidit", title: "Aidit 修業規劃", gh: "aidit" },
    ]);
  });

  it("finds a complete entry to use as Claude's example", () => {
    const det = "export const d = {\r\n\r\n  'a': {\r\n    decisions: [],\r\n    architecture: [],\r\n  },\r\n\r\n  'b': {\r\n    decisions: [{ tab: \"x\" }],\r\n    architecture: [\"a\"],\r\n  },\r\n}\r\n";
    expect(exampleDetail(det)).toMatch(/^'b'/);
  });
});

describe("showcase post style", () => {
  const ev = { kind: "spotlight", title: "ClaudeQuota", url: "https://x.dev", facts: { name: "ClaudeQuota", summary: "Windows 系統匣的 Claude 用量監看工具", stack: ["Python", "pystray"], features: ["顯示 5 小時與每週用量", "只取官方數值！"] } } as never;
  it("is name + what it is, facts, link: no emoji, no exclamation marks, nothing about jobs", () => {
    const t = templateDraft(ev, "linkedin", "zh-TW", [], "showcase").text;
    expect(t.split("\n")[0]).toBe("ClaudeQuota：Windows 系統匣的 Claude 用量監看工具。");
    expect(t).not.toMatch(/\p{Extended_Pictographic}|！|!|聊聊|團隊/u);
    // Sentences, not label lines; the stack goes into a sentence.
    expect(t).toContain("它可以顯示 5 小時與每週用量，也可以只取官方數值。");
    expect(t).toContain("用 Python、pystray 寫的。");
    expect(t).not.toContain("技術：");
    // Elsewhere showcase keeps the compact form.
    expect(templateDraft(ev, "threads", "zh-TW", [], "showcase").text).toContain("技術：Python");
  });
  it("leaves an English summary out of a Chinese LinkedIn template", () => {
    const en = { kind: "spotlight", title: "Q", url: "https://x.dev", facts: { name: "Q", summary: "Windows tray app for usage limits", stack: ["Python"] } } as never;
    expect(templateDraft(en, "linkedin", "zh-TW", [], "showcase").text.split("\n")[0]).toBe("Q");
  });
  it("reads the old name recruiter as showcase", () => {
    expect(ConfigSchema.parse({ promote: { style: "recruiter" } }).promote.style).toBe("showcase");
    expect(ConfigSchema.parse({}).promote.style).toBe("showcase");
  });
});

describe("projects page", () => {
  it("groups by category, team work last", () => {
    expect(categoryOf(rec("x", { stack: ["PyTorch"] }))).toBe("ai");
    expect(categoryOf(rec("x", { role: "contributor", stack: ["PyTorch"] }))).toBe("team");
    expect(categoryOf(rec("hw3-final", { stack: [] }))).toBe("team");
    expect(categoryOf(rec("x", { stack: ["Next.js"] }))).toBe("web");
    expect(categoryOf(rec("x", { stack: [], topics: ["cli"], languages: { Go: 1 } }))).toBe("dev");
  });

  it("featured follows the admin pick, else the most starred non-thin projects", () => {
    const a = rec("a", { stars: 1, meta: { ...parseProjectMeta({}).meta, featured: true }, featuredRank: 1 });
    const b = rec("b", { stars: 9, meta: { ...parseProjectMeta({}).meta, featured: true }, featuredRank: 0 });
    const c = rec("c", { stars: 50 });
    expect(pickFeatured(selectShowcase(inv([a, b, c]))).map((p) => p.name)).toEqual(["b", "a"]);
    const thin = rec("thin", { stars: 99, description: null, readme: undefined });
    expect(pickFeatured(selectShowcase(inv([c, thin]))).map((p) => p.name)).toEqual(["c"]);
  });

  it("renders featured big cards and folding category groups; the admin page gets the picker", () => {
    const c = ConfigSchema.parse({ owners: ["me"] });
    const many = Array.from({ length: 7 }, (_, i) => rec("p" + i, { stars: 10 - i }));
    const html = renderSite(inv([...many, rec("b", { stars: 0, stack: ["PyTorch"] })]), c);
    expect(html).toContain('data-groups="featured,');
    expect(html).toContain('class="card reveal big"');
    expect(html).toMatch(/grid-sep" data-sep="featured"><div class="gs-ic"/);
    expect(html).toMatch(/grid-sep" data-sep="ai" role="button"/);
    const admin = renderSite(inv([rec("a")]), c, { admin: true });
    expect(admin).toContain('id="feat-pick"');
    expect(admin).toContain('class="feat-tog"');
    expect(admin).toContain('class="nav-more"');
    expect(admin).toContain('class="show-tog" data-show="a" aria-pressed="true"');
    expect(admin).toContain('id="vis-bar"');
  });

  it("the admin projects and competitors pages use the same folding groups, not-public last", () => {
    const c = ConfigSchema.parse({ owners: ["me"] });
    const ps = [rec("a", { stars: 5 }), rec("b", { stars: 0, stack: ["PyTorch"], showcase: false }), rec("z", { stars: 0, stack: ["PyTorch"] })];
    const rep = { items: [], compare: { rank: 1, myStars: 1, medianStars: 0, topStars: 0 }, gaps: [], ideas: [], strengths: [], source: "rules", query: "", generatedAt: NOW.toISOString() };
    const admin = renderSite(inv(ps), c, { admin: true, extras: { competitors: { enabled: true, reports: { "me/a": rep, "me/b": rep } } } as never });
    expect(admin).toMatch(/id="grid" data-groups="featured,hidden" data-cats data-admin data-open-key="repofolio-admin-open"/);
    expect(admin).toMatch(/grid-sep" data-sep="hidden" role="button"/);
    expect(admin).toMatch(/id="rv-grid" data-groups="featured,hidden" data-cats/);
    expect(admin).toMatch(/class="rc reveal" data-group="hidden"/);
  });

  it("the admin page may save the featured list", () => {
    const out = applyPatch("owners: [me]\n", { site: { featured: ["a", "me/b"] } });
    expect(out).toContain("featured: [a, me/b]");
    expect(applyPatch("owners: [me]\n", { projects: { a: { showcase: false } } })).toMatch(/a:\s+showcase: false/);
  });
});

describe("profile README", () => {
  it("recent: latest pushed first, with the date, public only", () => {
    const md = renderProfileSection(inv([rec("old", { pushedAt: days(40), stars: 50 }), rec("new", { pushedAt: days(1) }), rec("secret", { private: true, pushedAt: days(0) })]), "zh-TW", { sort: "recent", title: "### 最近在做" });
    expect(md.indexOf("new")).toBeLessThan(md.indexOf("old"));
    expect(md).toContain(days(1).slice(0, 10));
    expect(md).toContain("### 最近在做");
    expect(md).not.toContain("secret");
    expect(md).not.toContain("⭐");
  });

  it("the other-language README keeps the heading level", () => {
    const p = { title: "## 最近在做", sort: "recent" as const };
    expect(profileTitle(p, "zh-TW", "zh-TW")).toBe("## 最近在做");
    expect(profileTitle(p, "en", "zh-TW")).toBe("## Recently active");
    expect(profileTitle({ sort: "recent" }, "en", "zh-TW")).toBeUndefined();
  });
});

describe("personal site: which section a repo goes in", () => {
  it("suggests projects for research, competition, course and team work, builds for the rest", () => {
    expect(kindOf(rec("waf-detect", { description: "國科會大專生研究計畫：AI 輔助 WAF" }))).toEqual({ kind: "project", why: "research", ptype: "research" });
    expect(kindOf(rec("esun-aicup-2026", { description: "" }))).toMatchObject({ kind: "project", why: "contest" });
    expect(kindOf(rec("leave-system", { description: "系統分析與設計課程專題" }))).toMatchObject({ kind: "project", why: "course" });
    expect(kindOf(rec("task-crusher", { owner: "team-org", role: "contributor" }))).toMatchObject({ kind: "project", why: "team" });
    expect(kindOf(rec("ClaudeQuota", { description: "Claude 用量上限托盤小工具" }))).toEqual({ kind: "build", why: "solo" });
  });
});

it("a paper-trading topic isn't research", () => {
  expect(kindOf(rec("NightMarket", { description: "Taiwan & US stock terminal", topics: ["paper-trading", "backtesting"] }))).toMatchObject({ kind: "build" });
});

describe("personal site: asking Claude to write a draft", () => {
  const DATA = `export const siteData = {\n  projects: [\n  ],\n  builds: [\n    {\n      id: "old",\n      title: "Old",\n      group: "Full-stack",\n    },\n  ],\n}\n`;
  const client = { getText: async (p: string) => (p.includes("portfolio.ts") ? DATA : ""), get: async () => [] } as never;
  const parsed = { subtitle: "s", description: "d", oneLiner: "o", metadata: [], highlights: [{ title: "t", desc: "d", detail: "x" }], problem: ["p"], features: [{ title: "f", summary: "s", detail: "d" }], decisions: [{ tab: "零依賴", title: "不用套件", body: "b", tradeoff: "" }], architecture: ["a"], techStack: ["Python"], tags: ["Python"] };
  const meter = (on: boolean) => {
    const calls: string[] = [];
    return { calls, allowed: () => on, model: () => "m", record: () => {}, client: () => ({ messages: { parse: async (q: { messages: { content: string }[] }) => { calls.push(/<repo>[\s\S]*?me\/(\w+)/.exec(q.messages[0]!.content)?.[1] ?? "?"); return { stop_reason: "end_turn", usage: {}, parsed_output: parsed }; } } }) };
  };
  const repos = ["a", "b", "c", "d"].map((n, i) => rec(n, { createdAt: days(10 + i * 10) })); // a newest, d oldest
  const config = ConfigSchema.parse({ personalSite: { repo: "me/site" } });

  it("writes the requested repo first, then clears the request", async () => {
    const state = emptyState(NOW);
    state.site = { dismissed: [], redo: ["me/d"] };
    const m = meter(true);
    const out = await personalSite({ config, client, repos, state, meter: m as never });
    expect(out!.suggestions.map((x) => x.repo)).toEqual(["me/a", "me/b", "me/c", "me/d"]);
    expect(out!.suggestions.find((x) => x.repo === "me/d")!.by).toBe("llm");
    expect(out!.suggestions.find((x) => x.repo === "me/c")!.by).toBe("rules"); // 3 per run: d, a, b
    expect(state.site.redo).toBeUndefined();
  });

  it("keeps waiting while the budget is used up", async () => {
    const state = emptyState(NOW);
    state.site = { dismissed: [], redo: ["me/d"] };
    const out = await personalSite({ config, client, repos, state, meter: meter(false) as never });
    expect(out!.suggestions.find((x) => x.repo === "me/d")).toMatchObject({ by: "rules", waiting: true });
    expect(state.site.redo).toEqual(["me/d"]);
  });
});

describe("personal site: screenshots", () => {
  const MD = `# App\n\n![CI](https://github.com/me/app/actions/workflows/ci.yml/badge.svg)\n<img src="docs/logo.png" width="96">\n\n![看盤](docs/screenshots/chart-zh.png)\n\n| a | b |\n|---|---|\n| ![AI 選股](docs/screenshots/ai-zh.png) | <img src="docs/screenshots/mobile.jpg" alt="手機版" width="180"> |\n\n![screenshot](https://example.com/x.webp)\n`;

  it("lists the README's screenshots with their alt text, skipping badges and logos", () => {
    expect(readmeImages(MD, "me/app", "main")).toEqual([
      { src: "https://raw.githubusercontent.com/me/app/main/docs/screenshots/chart-zh.png", alt: "看盤" },
      { src: "https://raw.githubusercontent.com/me/app/main/docs/screenshots/ai-zh.png", alt: "AI 選股" },
      { src: "https://raw.githubusercontent.com/me/app/main/docs/screenshots/mobile.jpg", alt: "手機版" },
      { src: "https://example.com/x.webp", alt: "screenshot" },
    ]);
  });

  it("drafts them as url | caption lines without the cover or generic captions", () => {
    const r = rec("app", { cover: "https://raw.githubusercontent.com/me/app/main/docs/screenshots/chart-zh.png" });
    expect(screenshotsOf(r, MD).split("\n")).toEqual([
      "https://raw.githubusercontent.com/me/app/main/docs/screenshots/ai-zh.png | AI 選股",
      "https://raw.githubusercontent.com/me/app/main/docs/screenshots/mobile.jpg | 手機版",
      "https://example.com/x.webp |",
    ]);
  });

  it("writes them into the detail entry, and leaves the key out when there are none", () => {
    const K = personalKit();
    const base = { title: "App", id: "app", screenshots: "/b/builds/app/1.png | 首頁\n\n/b/builds/app/2.png" };
    expect(K.build("build", base).detail!.screenshots).toEqual([{ src: "/b/builds/app/1.png", caption: "首頁" }, { src: "/b/builds/app/2.png", caption: "" }]);
    expect(K.build("build", { title: "App", id: "app" }).detail!.screenshots).toBeUndefined();
  });
});

describe("personal site: reordering entries", () => {
  const SRC = `export const siteData = {\n  builds: [\n    {\n      id: "a",\n      title: "A { brace in a string }",\n      tags: ["x", "y"],\n    },\n    // the second one\n    {\n      id: "b",\n      title: 'B',\n    },\n    {\n      id: "c",\n      title: \`C\`,\n    }\n  ],\n  projects: [\n    { id: "p", title: "P" },\n  ],\n}\n`;
  it("moves whole entries (with the comment above them) and leaves the rest alone", () => {
    const K = personalKit();
    const out = K.reorder(SRC, "builds", ["c", "a"]);
    expect(siteEntries(out).filter((e) => e.section === "builds").map((e) => e.id)).toEqual(["c", "a", "b"]);
    expect(out).toContain("    // the second one\n    {\n      id: \"b\",");
    expect(out).toContain('title: "A { brace in a string }"');
    expect(out.slice(out.indexOf("  projects:"))).toBe(SRC.slice(SRC.indexOf("  projects:")));
    expect(K.reorder(K.reorder(SRC, "builds", ["c", "a", "b"]), "builds", ["a", "b", "c"])).toBe(SRC.replace("    }\n  ],", "    },\n  ],"));
    expect(siteEntries(out)[0]).toMatchObject({ id: "c" });
  });
});

describe("scheduledJobs", () => {
  it("lists workflows with a schedule that also take workflow_dispatch", () => {
    const yena = "# 自動更新\r\nname: Auto update & deploy\r\n\r\non:\r\n  push:\r\n    branches: [main]\r\n  schedule:\r\n    - cron: \"23 * * * *\"\r\n  workflow_dispatch:\r\n";
    const onlyCron = "name: Nightly\non:\n  schedule:\n    - cron: '0 3 * * *'\n";
    const noCron = "name: CI\non: [push, workflow_dispatch]\n";
    const two = "on:\n  workflow_dispatch: {}\n  schedule:\n    - cron: '0 */6 * * *' # every 6h\n    - cron: 15 4 * * 1\n";
    expect(scheduledJobs([
      { path: ".github/workflows/update.yml", text: yena },
      { path: ".github/workflows/nightly.yml", text: onlyCron },
      { path: ".github/workflows/ci.yml", text: noCron },
      { path: ".github/workflows/two.yaml", text: two },
    ])).toEqual([
      { file: "update.yml", name: "Auto update & deploy", cron: ["23 * * * *"] },
      { file: "two.yaml", name: "two.yaml", cron: ["0 */6 * * *", "15 4 * * 1"] },
    ]);
  });
});

describe("pulse", () => {
  const now = Date.parse("2026-12-03T00:00:00Z");
  const run = (id: number, at: string, conclusion: string | null, status = "completed") => ({ workflow_id: id, name: `wf${id}`, html_url: `u${id}`, created_at: at, event: "schedule", status, conclusion });
  it("flags a workflow only when its newest completed run failed recently", () => {
    const out = latestFailures([
      run(1, "2026-12-01T16:00:00Z", "failure"), run(1, "2026-12-02T09:00:00Z", "success"), // fixed since
      run(2, "2026-12-02T10:00:00Z", "failure"), run(2, "2026-12-02T11:00:00Z", null, "in_progress"), // still broken
      run(3, "2026-09-01T00:00:00Z", "failure"), // too old
    ], now);
    expect(out.map((f) => f.name)).toEqual(["wf2"]);
  });
  it("merges traffic days, newer numbers win, old days drop", () => {
    const old = { "me/a": { d: { "2025-01-01": [1, 1] as [number, number], "2026-11-20": [3, 2] as [number, number] } } };
    const fresh = { "me/a": { d: { "2026-11-20": [5, 3] as [number, number], "2026-12-02": [2, 1] as [number, number] }, t: [7, 4] as [number, number] } };
    const m = mergeTraffic(old, fresh, new Date(now));
    expect(m["me/a"]!.d).toEqual({ "2026-11-20": [5, 3], "2026-12-02": [2, 1] });
    expect(m["me/a"]!.t).toEqual([7, 4]);
  });
  it("keeps daily star counts and turns increases into events", () => {
    const old = { "me/a": { d: {}, s: { "2026-11-30": [3, 0] as [number, number] } } };
    const fresh = { "me/a": { d: {}, s: { "2026-12-02": [6, 1] as [number, number] } } };
    const m = mergeTraffic(old, fresh, new Date(now));
    expect(m["me/a"]!.s).toEqual({ "2026-11-30": [3, 0], "2026-12-02": [6, 1] });
    expect(countEvents(m, ["me/a"])).toEqual([
      { at: "2026-12-02T12:00:00Z", repo: "me/a", user: "", kind: "star", n: 3 },
      { at: "2026-12-02T12:00:00Z", repo: "me/a", user: "", kind: "fork", n: 1 },
    ]);
  });
  it("adds a ci-failing issue", () => {
    const r = rec("x", { ci: [{ name: "Deploy", url: "u", at: "2026-12-01T16:00:00Z", event: "schedule" }] });
    const issues = checkHealth(r, "zh-TW");
    expect(issues.find((i) => i.id === "ci-failing")?.message).toBe("workflow「Deploy」最近一次執行失敗（12/1，排程）");
  });
});
