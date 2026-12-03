import { describe, expect, it } from "vitest";
import { personalKit } from "../src/personal-kit.js";

const K = personalKit();
const SRC = `export const siteData = {
  name: "Ken",
  phone: "", // hidden
  photo: '/a.webp',
  tags: ['a', "b\\"c"],
  skills: {
    "程式": ["Python"],
  },
  awards: [
    { year: '2025', title: 'X', image: '' },
  ] as const,
  projects: [
    { id: "p", type: "project" as const },
  ],
  weird: makeThing(1, [2]),
  tpl: \`hi \${name}\`,
} as const
`;

describe("site content sections", () => {
  it("reads plain values and leaves code alone", () => {
    const s = K.sections(SRC);
    expect(s.map((x) => x.key)).toEqual(["name", "phone", "photo", "tags", "skills", "awards", "projects", "weird", "tpl"]);
    expect(s.find((x) => x.key === "tags")!.value).toEqual(["a", 'b"c']);
    expect(s.find((x) => x.key === "projects")!.value).toEqual([{ id: "p", type: "project" }]);
    expect(s.filter((x) => !x.ok).map((x) => x.key)).toEqual(["weird", "tpl"]);
  });
  it("writes only the changed sections and keeps comments and `as const`", () => {
    const out = K.setSections(SRC, { phone: "123", awards: [{ year: "2026", title: "Y", image: "" }] });
    expect(out).toContain('phone: "123", // hidden');
    expect(out).toContain('{ year: "2026", title: "Y", image: "" },\n  ] as const,');
    expect(out).toContain("weird: makeThing(1, [2]),");
    expect(out).toContain('projects: [\n    { id: "p", type: "project" as const },');
    const again = K.sections(out);
    expect(again.find((x) => x.key === "awards")!.value).toEqual([{ year: "2026", title: "Y", image: "" }]);
  });
  it("keeps CRLF line endings", () => {
    const out = K.setSections(SRC.replace(/\n/g, "\r\n"), { name: "Yu" });
    expect(out).toContain('name: "Yu",\r\n');
    expect(out.replace(/\r\n/g, "")).not.toContain("\n");
  });
});
