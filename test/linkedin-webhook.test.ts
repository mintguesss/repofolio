import { describe, expect, it } from "vitest";
import { checkConnections, hasCreds, linkedinThumb, publishTo } from "../src/promote/platforms.js";
import type { PostEvent } from "../src/state.js";

const ev = { key: "intro", url: "https://me.github.io/folio/", title: "My portfolio", facts: { summary: "All my repos" }, image: "https://me.github.io/og.png" } as unknown as PostEvent;

describe("LinkedIn through a webhook", () => {
  it("counts as automatic and posts the draft to the webhook", async () => {
    const env = { LINKEDIN_WEBHOOK: "https://hook.example/abc" };
    expect(hasCreds("linkedin", env)).toBe(true);
    expect((await checkConnections(["linkedin"], env))[0]).toMatchObject({ mode: "auto", account: "webhook" });
    const calls: [string, RequestInit][] = [];
    const f = (async (u: string, init: RequestInit) => { calls.push([u, init]); return new Response("Accepted"); }) as unknown as typeof fetch;
    expect(await publishTo("linkedin", { text: "hello (world)" } as never, ev, env, f)).toEqual({});
    expect(calls).toHaveLength(1);
    expect(calls[0]![0]).toBe("https://hook.example/abc");
    expect(JSON.parse(String(calls[0]![1].body))).toMatchObject({ text: "hello (world)", commentary: String.raw`hello \(world\)`, url: ev.url, title: "My portfolio", summary: "All my repos", image: ev.image });
  });
  it("gives LinkedIn a thumbnail it accepts (no WebP)", () => {
    expect(linkedinThumb(ev)).toBe("https://me.github.io/og.png");
    expect(linkedinThumb({ ...ev, repo: "me/a", image: "https://me.github.io/a.webp" } as PostEvent)).toBe("https://opengraph.githubassets.com/1/me/a");
  });
  it("prefers the token when both are set, and reports webhook errors", async () => {
    expect(hasCreds("linkedin", {})).toBe(false);
    const f = (async () => new Response("nope", { status: 410 })) as unknown as typeof fetch;
    await expect(publishTo("linkedin", { text: "x" } as never, ev, { LINKEDIN_WEBHOOK: "https://hook.example/abc" }, f)).rejects.toThrow("LinkedIn webhook: 410");
    await expect(publishTo("linkedin", { text: "x" } as never, ev, { LINKEDIN_TOKEN: "t", LINKEDIN_WEBHOOK: "https://hook.example/abc" }, f)).rejects.toThrow("LinkedIn userinfo");
  });
});
