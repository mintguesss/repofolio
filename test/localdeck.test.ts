import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { matchLocalDeck, parseLocalDeck, readLocalDeck, readLocalDeckEnv } from "../src/localdeck.js";
import { renderSite } from "../src/render/site.js";
import { writeOutputs } from "../src/run.js";
import { ConfigSchema, parseProjectMeta } from "../src/schema.js";
import type { Inventory, RepoRecord } from "../src/types.js";

const NOW = new Date("2026-12-20T03:00:00Z");
function rec(name: string, extra: Partial<RepoRecord> = {}): RepoRecord {
  return {
    owner: "me", name, fullName: `me/${name}`, url: `https://github.com/me/${name}`, private: false, fork: false, archived: false,
    description: `${name} does a thing`, homepage: null, topics: [], license: "MIT", defaultBranch: "main",
    stars: 1, forks: 0, openIssues: 0, createdAt: NOW.toISOString(), pushedAt: NOW.toISOString(), languages: { TypeScript: 100 }, stack: [],
    hasMetaFile: false, meta: parseProjectMeta({}).meta, metaProblems: [], status: "active", statusInferred: true,
    summary: `${name} does a thing`, summarySource: "description", deployments: [], daysSincePush: 1, stale: false,
    health: [], healthScore: 90, showcase: true, readme: { length: 2000, sha: "x", excerpt: "" }, ...extra,
  };
}
const inv = (repos: RepoRecord[]): Inventory => ({ generatedAt: NOW.toISOString(), tool: { name: "repofolio", version: "test" }, owners: ["me"], repos });

const SAMPLE = {
  tool: "localdeck", version: 1, generatedAt: "2026-12-20T02:00:00.000Z", machine: "home-pc",
  repos: [
    { repo: "Me/Lecture-Transcriber", services: [{ id: "lt", name: "Lecture transcriber", up: true, uptime24h: 99.6, uptime7d: 97.25, autostart: true, gpu: true }], ai: ["local", "anthropic"] },
    { repo: "me/notes-api", services: [{ id: "na", name: "Notes API", up: false, uptime24h: 40, uptime7d: null, autostart: false, gpu: false }], ai: [] },
    { repo: "me/side-webapp", services: [], ai: ["openai"] },
    { repo: "someone/else", services: [{ id: "x", name: "X", up: true, uptime24h: 100, uptime7d: 100 }], ai: [] },
    { repo: "not a repo", services: [{ id: "y", up: true }] },
    { repo: "me/empty", services: [], ai: [] },
  ],
};

describe("localdeck.json", () => {
  it("parses, lowercases repo names and drops junk", () => {
    const d = parseLocalDeck(SAMPLE)!;
    expect(d.machine).toBe("home-pc");
    expect(Object.keys(d.repos).sort()).toEqual(["me/lecture-transcriber", "me/notes-api", "me/side-webapp", "someone/else"]);
    expect(d.repos["me/lecture-transcriber"]!.services[0]).toMatchObject({ up: true, uptime24h: 99.6, autostart: true, gpu: true });
    expect(d.repos["me/notes-api"]!.services[0]!.uptime7d).toBeNull();
    expect(d.repos["someone/else"]!.services[0]!.autostart).toBeNull();
  });

  it("rejects files that are not from LocalDeck", () => {
    expect(parseLocalDeck(null)).toBeUndefined();
    expect(parseLocalDeck({ tool: "other", repos: [] })).toBeUndefined();
    expect(parseLocalDeck({ tool: "localdeck" })).toBeUndefined();
  });

  it("keeps only repos in the inventory", () => {
    const d = matchLocalDeck(parseLocalDeck(SAMPLE), ["me/Lecture-Transcriber", "me/notes-api"])!;
    expect(Object.keys(d.repos).sort()).toEqual(["me/lecture-transcriber", "me/notes-api"]);
  });

  it("skips a missing or broken file without throwing", () => {
    const dir = mkdtempSync(join(tmpdir(), "rf-ld-"));
    const logs: string[] = [];
    expect(readLocalDeck(join(dir, "nope.json"), (m) => logs.push(m))).toBeUndefined();
    writeFileSync(join(dir, "bad.json"), "{not json");
    expect(readLocalDeck(join(dir, "bad.json"), (m) => logs.push(m))).toBeUndefined();
    writeFileSync(join(dir, "ok.json"), "\uFEFF" + JSON.stringify(SAMPLE));
    expect(readLocalDeck(join(dir, "ok.json"))?.machine).toBe("home-pc");
    expect(readLocalDeck(undefined)).toBeUndefined();
    expect(logs).toHaveLength(2);
  });

  it("shows on the admin page and never on the public site", () => {
    const c = ConfigSchema.parse({ owners: ["me"], language: "en" });
    const i = inv([rec("lecture-transcriber", { fullName: "me/Lecture-Transcriber" }), rec("notes-api"), rec("side-webapp")]);
    const ld = matchLocalDeck(parseLocalDeck(SAMPLE), i.repos.map((r) => r.fullName));
    const admin = renderSite(i, c, { admin: true, extras: { localdeck: ld } });
    expect(admin).toContain("On your machine (LocalDeck)");
    expect(admin).toContain("home-pc");
    expect(admin).toContain("Lecture transcriber");
    expect(admin).toContain("99.6% · 97.3%");
    expect(admin).toContain("Local models");
    expect(admin).toContain("manual start");
    expect(admin).not.toContain("someone/else");
    const pub = renderSite(i, c, { extras: { localdeck: ld } } as never);
    expect(pub).not.toContain("home-pc");
    expect(pub).not.toContain("99.6%");
    expect(pub).not.toContain("Lecture transcriber");
  });

  it("writeOutputs reads localdeck.file into the private admin build only", () => {
    const dir = mkdtempSync(join(tmpdir(), "rf-ld-out-"));
    writeFileSync(join(dir, "localdeck.json"), JSON.stringify(SAMPLE));
    const c = ConfigSchema.parse({ owners: ["me"], language: "zh-TW", admin: { mode: "repo" }, localdeck: { file: join(dir, "localdeck.json") } });
    const pw = process.env.REPOFOLIO_ADMIN_PASSWORD;
    delete process.env.REPOFOLIO_ADMIN_PASSWORD;
    try {
      writeOutputs(inv([rec("notes-api")]), c, join(dir, "out"));
    } finally {
      if (pw !== undefined) process.env.REPOFOLIO_ADMIN_PASSWORD = pw;
    }
    const admin = readFileSync(join(dir, "out", "admin.html"), "utf8");
    expect(admin).toContain("在你電腦上（LocalDeck）");
    expect(admin).toContain("Notes API");
    for (const f of ["site/index.html", "site/projects.json", "inventory.json", "CATALOG.md", "profile.md"]) {
      expect(readFileSync(join(dir, "out", f), "utf8")).not.toContain("home-pc");
    }
  });

  it("reads REPOFOLIO_LOCALDECK when there is no file", () => {
    const logs: string[] = [];
    expect(readLocalDeckEnv(JSON.stringify(SAMPLE))?.machine).toBe("home-pc");
    expect(readLocalDeckEnv("")).toBeUndefined();
    expect(readLocalDeckEnv(undefined)).toBeUndefined();
    expect(readLocalDeckEnv("{oops", (m) => logs.push(m))).toBeUndefined();
    expect(logs).toHaveLength(1);
    const dir = mkdtempSync(join(tmpdir(), "rf-ld-env-"));
    const c = ConfigSchema.parse({ owners: ["me"], language: "en", admin: { mode: "repo" } });
    const pw = process.env.REPOFOLIO_ADMIN_PASSWORD;
    delete process.env.REPOFOLIO_ADMIN_PASSWORD;
    process.env.REPOFOLIO_LOCALDECK = JSON.stringify(SAMPLE);
    try {
      writeOutputs(inv([rec("notes-api")]), c, dir);
    } finally {
      delete process.env.REPOFOLIO_LOCALDECK;
      if (pw !== undefined) process.env.REPOFOLIO_ADMIN_PASSWORD = pw;
    }
    expect(readFileSync(join(dir, "admin.html"), "utf8")).toContain("Notes API");
    expect(readFileSync(join(dir, "site", "index.html"), "utf8")).not.toContain("home-pc");
  });

  it("is off by default", () => {
    expect(ConfigSchema.parse({}).localdeck.file).toBeUndefined();
  });
});
