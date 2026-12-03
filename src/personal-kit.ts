/**
 * Edits a personal website's TypeScript data file the way its owner writes it by hand: one more object in
 * `projects` / `builds` / `awards` / `certifications` / `experience`, plus a detail page for builds.
 *
 * Self-contained on purpose: the admin page runs it in the browser via `personalKit.toString()`,
 * and the action uses it to see what's already on the site. No imports, no outside names.
 */
export function personalKit() {
  type Dict = Record<string, unknown>;
  type Kind = "project" | "build" | "award" | "cert" | "experience";
  const COLORS = ["#2E6E93", "#7048e8", "#3F8869", "#e67700"];
  const IDENT = /^[A-Za-z_$][\w$]*$/;
  const WIDTH = 150;

  /** A value as TypeScript source. `{ __raw: "..." }` is written as-is (e.g. `"project" as const`). */
  const flat = (o: Dict) => Object.values(o).every((x) => x == null || typeof x !== "object" || "__raw" in (x as Dict));
  function lit(v: unknown, ind = "", multi = false, oneLine = false): string {
    if (v && typeof v === "object" && "__raw" in (v as Dict)) return String((v as Dict).__raw);
    if (typeof v === "string") return JSON.stringify(v);
    if (typeof v === "number" || typeof v === "boolean") return String(v);
    if (v == null) return '""';
    const inner = ind + "  ";
    if (Array.isArray(v)) {
      if (!v.length) return "[]";
      // A list of objects: one per line, each on a single line when it holds only plain values (like hand-written data).
      const objs = v.every((x) => x && typeof x === "object" && !Array.isArray(x) && !("__raw" in (x as Dict)));
      if (objs) return "[\n" + v.map((x) => inner + lit(x, inner, false, flat(x as Dict)) + ",").join("\n") + "\n" + ind + "]";
      const one = "[" + v.map((x) => lit(x, inner)).join(", ") + "]";
      if (!multi && !one.includes("\n") && one.length + ind.length <= WIDTH) return one;
      return "[\n" + v.map((x) => inner + lit(x, inner) + ",").join("\n") + "\n" + ind + "]";
    }
    const ents = Object.entries(v as Dict).filter(([, x]) => x !== undefined);
    const key = (k: string) => (IDENT.test(k) ? k : JSON.stringify(k));
    const one = "{ " + ents.map(([k, x]) => key(k) + ": " + lit(x, inner)).join(", ") + " }";
    if (oneLine) return one;
    if (!multi && !one.includes("\n") && one.length + ind.length <= WIDTH) return one;
    return "{\n" + ents.map(([k, x]) => inner + key(k) + ": " + lit(x, inner) + ",").join("\n") + "\n" + ind + "}";
  }

  /** Add one entry to an array property (`  builds: [`) at its start or end. */
  function insertEntry(src: string, section: string, entry: unknown, where: "start" | "end", multi: boolean): string {
    const empty = new RegExp("\\n([ \\t]*)" + section + ":\\s*\\[\\s*\\](\\s*as const)?").exec(src);
    if (empty) {
      const ind = empty[1] + "  ";
      return src.slice(0, empty.index) + "\n" + empty[1] + section + ": [\n" + ind + lit(entry, ind, multi) + ",\n" + empty[1] + "]" + (empty[2] ?? "") + src.slice(empty.index + empty[0].length);
    }
    const head = new RegExp("\\n([ \\t]*)" + section + ":\\s*\\[[ \\t]*\\r?\\n").exec(src);
    if (!head) throw new Error(`can't find "${section}: [" in the data file`);
    const ind = head[1] + "  ";
    const text = ind + lit(entry, ind, multi) + ",\n";
    let pos = head.index + head[0].length;
    if (where === "end") {
      const close = new RegExp("\\n" + head[1] + "\\]").exec(src.slice(pos));
      if (!close) throw new Error(`can't find the end of "${section}"`);
      pos += close.index + 1;
      // The last entry may lack a trailing comma.
      const before = src.slice(0, pos).replace(/\s+$/, "");
      if (!/[,[]$/.test(before)) return before + ",\n" + text + src.slice(pos);
    }
    return src.slice(0, pos) + text + src.slice(pos);
  }

  /**
   * The entries of `section: [ … ]` in the order of `ids` (by each entry's `id`); entries not listed keep their
   * place after the listed ones. Each `{ … }` is moved whole, with any comment right above it.
   */
  function reorder(src: string, section: string, ids: string[]): string {
    const nl = src.includes("\r\n") ? "\r\n" : "\n";
    const text = src.replace(/\r\n/g, "\n");
    const head = new RegExp("\\n([ \\t]*)" + section + ":\\s*\\[[ \\t]*\\n").exec(text);
    if (!head) throw new Error(`can't find "${section}: [" in the data file`);
    const from = head.index + head[0].length;
    // Walk the array body: top-level { … } blocks, skipping strings and comments.
    const items: { lead: string; body: string; id?: string }[] = [];
    let i = from, depth = 0, start = -1, lead = "", gap = from;
    for (; i < text.length; i++) {
      const c = text[i]!;
      if (c === '"' || c === "'" || c === "`") {
        for (i++; i < text.length && text[i] !== c; i++) if (text[i] === "\\") i++;
        continue;
      }
      if (c === "/" && text[i + 1] === "/") { i = text.indexOf("\n", i); if (i < 0) i = text.length; continue; }
      if (c === "/" && text[i + 1] === "*") { const e = text.indexOf("*/", i + 2); i = e < 0 ? text.length : e + 1; continue; }
      if (c === "{" || c === "[" || c === "(") {
        if (depth === 0 && c === "{") { start = i; lead = text.slice(gap, i).replace(/^[\s,]+/, "").trim(); }
        depth++;
      } else if (c === "}" || c === "]" || c === ")") {
        if (depth === 0) break; // the array's own ]
        depth--;
        if (depth === 0 && c === "}") {
          const body = text.slice(start, i + 1);
          items.push({ lead, body, id: /^\{\s*id:\s*["'`]([^"'`]+)/.exec(body)?.[1] ?? /\bid:\s*["'`]([^"'`]+)/.exec(body)?.[1] });
          gap = i + 1;
        }
      }
    }
    if (i >= text.length) throw new Error(`can't find the end of "${section}"`);
    const close = text.lastIndexOf("\n", i) + 1; // start of the line with ]
    const ind = head[1] + "  ";
    const rank = (x: { id?: string }) => { const k = x.id ? ids.indexOf(x.id) : -1; return k < 0 ? ids.length : k; };
    const sorted = items.map((x, n) => ({ x, n })).sort((a, b) => rank(a.x) - rank(b.x) || a.n - b.n).map((o) => o.x);
    const out = sorted.map((x) => (x.lead ? ind + x.lead + "\n" : "") + ind + x.body.trimStart() + ",\n").join("");
    const trail = text.slice(gap, close).replace(/^[\s,]+/, "").trim(); // a comment after the last entry
    const res = text.slice(0, from) + out + (trail ? ind + trail + "\n" : "") + text.slice(close);
    return nl === "\n" ? res : res.replace(/\n/g, nl);
  }

  /** Add a detail page (`'id': { … },`) right after `export const xxx = {`. */
  function insertDetail(src: string, id: string, detail: unknown): string {
    const head = /export const \w+(\s*:[^=]+)?\s*=\s*\{[ \t]*\r?\n/.exec(src);
    if (!head) throw new Error("can't find the detail object");
    const pos = head.index + head[0].length;
    return src.slice(0, pos) + "\n  '" + id.replace(/'/g, "") + "': " + lit(detail, "  ", true) + ",\n" + src.slice(pos);
  }

  const norm = (s: string) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  /** Everything a repo could already be on the site as: ids, first word of titles, linked GitHub repos. */
  function known(src: string): Set<string> {
    const out = new Set<string>();
    for (const m of src.matchAll(/\bid:\s*["'`]([^"'`]+)["'`]/g)) out.add(norm(m[1]!));
    for (const m of src.matchAll(/\btitle:\s*["'`]([^"'`]+)["'`]/g)) out.add(norm(m[1]!.split(" ")[0]!));
    for (const m of src.matchAll(/github\.com\/[\w.-]+\/([\w.-]+)/g)) out.add(norm(m[1]!));
    for (const m of src.matchAll(/https?:\/\/([\w-]+)\./g)) out.add(norm(m[1]!));
    out.delete("");
    return out;
  }
  const groups = (src: string) => [...new Set([...src.matchAll(/\bgroup:\s*["'`]([^"'`]+)["'`]/g)].map((m) => m[1]!))];
  const count = (src: string, section: string) => {
    const head = new RegExp("\\n([ \\t]*)" + section + ":\\s*\\[").exec(src);
    if (!head) return 0;
    const rest = src.slice(head.index + head[0].length);
    const end = new RegExp("\\n" + head[1] + "\\]").exec(rest);
    const body = end ? rest.slice(0, end.index) : rest;
    return (body.match(new RegExp("\\n" + head[1] + "  \\{", "g")) ?? []).length;
  };

  const slugify = (s: string) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  const fileSafe = (s: string) => String(s || "").replace(/[\\/:*?"<>|#%&{}$!'@+`=\s]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "image";
  const rows = (t: unknown, n: number) => String(t || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const c = l.split("|").map((x) => x.trim());
    while (c.length < n) c.push("");
    return n === 1 ? [l] : c.slice(0, n - 1).concat(c.slice(n - 1).join(" | "));
  });
  const list = (t: unknown) => String(t || "").split(/[,，、\n]/).map((x) => x.trim()).filter(Boolean);
  const paras = (t: unknown) => String(t || "").split(/\r?\n\s*\r?\n/).map((x) => x.replace(/\s*\r?\n\s*/g, " ").trim()).filter(Boolean);
  const s = (v: unknown) => String(v ?? "").trim();

  /** Where each kind goes, and its image folder / file name. */
  const PLACE: Record<Kind, { section: string; where: "start" | "end"; multi: boolean }> = {
    project: { section: "projects", where: "start", multi: true },
    build: { section: "builds", where: "start", multi: true },
    award: { section: "awards", where: "start", multi: false },
    cert: { section: "certifications", where: "end", multi: false },
    experience: { section: "experience", where: "end", multi: false },
  };
  function imagePath(kind: Kind, f: Dict, ext: string): string {
    const id = slugify(s(f.id) || s(f.title)) || "item";
    if (kind === "project") return `projects/${id}/cover.${ext}`;
    if (kind === "build") return `builds/${id}.${ext}`;
    if (kind === "award") return `awards/${fileSafe(s(f.title))}.${ext}`;
    if (kind === "cert") return `skills/${fileSafe(s(f.name))}.${ext}`;
    return `images/${id}.${ext}`;
  }

  /** The object(s) to write for a filled-in form. */
  function build(kind: Kind, f: Dict): { section: string; where: "start" | "end"; multi: boolean; entry: Dict; detail?: Dict; id?: string } {
    const P = PLACE[kind];
    if (kind === "project" || kind === "build") {
      const id = slugify(s(f.id) || s(f.title));
      if (!id) throw new Error("id");
      if (!s(f.title)) throw new Error("title");
      const tags = list(f.tags);
      if (kind === "project") {
        return { ...P, id, entry: { id, title: s(f.title), subtitle: s(f.subtitle), period: s(f.period), type: { __raw: JSON.stringify(s(f.ptype) === "research" ? "research" : "project") + " as const" }, tags, description: s(f.description), highlights: rows(f.highlights, 1).map((r) => r[0]), image: s(f.image), link: s(f.link) } };
      }
      const shots = rows(f.screenshots, 2).filter(([src]) => src).map(([src, caption]) => ({ src, caption }));
      const decisions = rows(f.decisions, 4).map(([tab, title, body, tradeoff]) => ({ tab, title: title || tab, body: [body || title || tab], tradeoff: tradeoff || undefined }));
      return {
        ...P,
        id,
        entry: { id, title: s(f.title), subtitle: s(f.subtitle), group: s(f.group), period: s(f.period), tags, description: s(f.description), image: s(f.image) },
        detail: {
          oneLiner: s(f.oneLiner) || s(f.description),
          metadata: rows(f.metadata, 2).map(([label, value]) => ({ label, value })),
          links: { github: s(f.github), demo: s(f.demo) },
          // Shown after the cover in the page's carousel; left out when there are none.
          screenshots: shots.length ? shots : undefined,
          highlights: rows(f.highlights, 3).map(([title, desc, detail], i) => ({ title, desc, detail, color: COLORS[i % COLORS.length] })),
          problem: paras(f.problem).length ? paras(f.problem) : [s(f.description)],
          features: rows(f.features, 3).map(([title, summary, detail]) => ({ title, summary, detail: detail || summary })),
          decisions,
          architecture: String(f.architecture || "").split(/\r?\n/).filter((l) => l.trim()),
          techStack: list(f.techStack).length ? list(f.techStack) : tags,
        },
      };
    }
    if (kind === "award") {
      if (!s(f.title)) throw new Error("title");
      return { ...P, entry: { year: s(f.year), title: s(f.title), org: s(f.org), category: s(f.category) === "school" ? "school" : "competition", image: s(f.image), link: s(f.link) } };
    }
    if (kind === "cert") {
      if (!s(f.name)) throw new Error("name");
      return { ...P, entry: { name: s(f.name), issuer: s(f.issuer), date: s(f.date), image: s(f.image), objectPosition: s(f.objectPosition) || undefined } };
    }
    if (!s(f.role)) throw new Error("role");
    return { ...P, entry: { role: s(f.role), company: s(f.company), period: s(f.period), desc: s(f.desc), tags: list(f.tags) } };
  }

  /** Apply a form to the data file (and detail file). Returns the new sources. */
  function apply(kind: Kind, f: Dict, data: string, details?: string): { data: string; details?: string; id?: string } {
    const b = build(kind, f);
    if (b.id && known(data).has(norm(b.id)) && new RegExp(`\\bid:\\s*["'\`]${b.id}["'\`]`).test(data)) throw new Error(`"${b.id}" is already on the site`);
    const out: { data: string; details?: string; id?: string } = { data: insertEntry(data, b.section, b.entry, b.where, b.multi), id: b.id };
    if (b.detail) {
      if (details == null) throw new Error("detail file missing");
      out.details = insertDetail(details, b.id!, b.detail);
    }
    return out;
  }

  /** Detail-page sections that would show up empty on the site (it renders every section). */
  function missing(kind: Kind, f: Dict): string[] {
    if (kind !== "build") return [];
    return ["description", "oneLiner", "highlights", "problem", "features", "decisions", "architecture", "techStack"].filter((k) => !s(f[k]) && !(k === "techStack" && list(f.tags).length) && !(k === "oneLiner" && s(f.description)));
  }

  /** A build form as a project form, and back (when the owner picks the other kind). */
  function convert(to: Kind, f: Dict): Dict {
    const o: Dict = { ...f, kind: to };
    if (to === "project") {
      o.link = s(f.demo) || s(f.github);
      o.ptype = s(f.ptype) || "project";
      o.highlights = rows(f.highlights, 3).map((r) => r[0]).filter(Boolean).join("\n");
    } else if (to === "build") {
      if (!s(f.github) && /github\.com/.test(s(f.link))) o.github = s(f.link);
      else if (!s(f.demo)) o.demo = s(f.link);
      o.highlights = rows(f.highlights, 1).map((r) => r[0] + " | " + r[0] + " | ").join("\n");
    }
    return o;
  }

  /**
   * The top-level properties of the data file's exported object: where each value starts and ends, and the
   * value itself when it's plain data (strings, numbers, arrays, objects). Anything else (a variable, a call,
   * a template with `${}`) comes back with `ok: false` and is left alone.
   */
  interface Section { key: string; start: number; end: number; ok: boolean; value?: unknown }
  function sections(src: string): Section[] {
    const head = /export const \w+(\s*:[^=]+)?\s*=\s*\{/.exec(src);
    if (!head) throw new Error("can't find `export const … = {` in the data file");
    let i = head.index + head[0].length;
    const fail = (m: string): never => { throw new Error(m); };
    const ws = () => {
      for (;;) {
        while (i < src.length && /\s/.test(src[i]!)) i++;
        if (src.startsWith("//", i)) { const e = src.indexOf("\n", i); i = e < 0 ? src.length : e + 1; continue; }
        if (src.startsWith("/*", i)) { const e = src.indexOf("*/", i + 2); i = e < 0 ? src.length : e + 2; continue; }
        return;
      }
    };
    const str = (): string => {
      const q = src[i]!;
      let out = "";
      i++;
      while (i < src.length && src[i] !== q) {
        let ch = src[i]!;
        if (q === "`" && ch === "$" && src[i + 1] === "{") fail("template with ${}");
        if (ch === "\\") {
          const n = src[++i]!;
          const map: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v", "0": "\0" };
          if (n === "u") { const m = /^u\{([0-9a-fA-F]+)\}|^u([0-9a-fA-F]{4})/.exec(src.slice(i)); if (!m) fail("bad escape"); ch = String.fromCodePoint(parseInt(m![1] ?? m![2]!, 16)); i += m![0].length - 1; }
          else if (n === "x") { ch = String.fromCharCode(parseInt(src.slice(i + 1, i + 3), 16)); i += 2; }
          else if (n === "\n") ch = "";
          else ch = map[n] ?? n;
        }
        out += ch;
        i++;
      }
      if (src[i] !== q) fail("unterminated string");
      i++;
      return out;
    };
    // `as const`, `as SomeType` after a value.
    const asType = () => { ws(); while (/^as\s/.test(src.slice(i, i + 3))) { i += 2; ws(); const m = /^[\w$.]+(\[\])?/.exec(src.slice(i)); if (!m) fail("bad `as`"); i += m![0].length; ws(); } };
    const key = (): string => {
      ws();
      const c = src[i]!;
      if (c === '"' || c === "'") return str();
      const m = /^[A-Za-z_$][\w$]*|^\d+/.exec(src.slice(i));
      if (!m) fail("bad key");
      i += m![0].length;
      return m![0];
    };
    const value = (): unknown => {
      ws();
      const c = src[i];
      let v: unknown;
      if (c === '"' || c === "'" || c === "`") v = str();
      else if (c === "[") {
        i++;
        const arr: unknown[] = [];
        for (;;) { ws(); if (src[i] === "]") { i++; break; } arr.push(value()); ws(); if (src[i] === ",") i++; else if (src[i] !== "]") fail("expected , or ]"); }
        v = arr;
      } else if (c === "{") {
        i++;
        const obj: Record<string, unknown> = {};
        for (;;) { ws(); if (src[i] === "}") { i++; break; } const k = key(); ws(); if (src[i] !== ":") fail("expected :"); i++; obj[k] = value(); ws(); if (src[i] === ",") i++; else if (src[i] !== "}") fail("expected , or }"); }
        v = obj;
      } else {
        const m = /^-?\d+(\.\d+)?([eE][+-]?\d+)?|^true\b|^false\b|^null\b/.exec(src.slice(i));
        if (!m) fail("not plain data");
        i += m![0].length;
        v = m![0] === "true" ? true : m![0] === "false" ? false : m![0] === "null" ? null : Number(m![0]);
      }
      asType();
      return v;
    };
    // Skip a value we can't read, by brackets and strings, up to the comma or brace that ends it.
    const skip = () => {
      let depth = 0;
      while (i < src.length) {
        const c = src[i]!;
        if (c === '"' || c === "'" || c === "`") { const q = c; i++; while (i < src.length && src[i] !== q) i += src[i] === "\\" ? 2 : 1; i++; continue; }
        if (src.startsWith("//", i) || src.startsWith("/*", i)) { ws(); continue; }
        if ("[{(".includes(c)) depth++;
        else if ("]})".includes(c)) { if (!depth) return; depth--; }
        else if (c === "," && !depth) return;
        i++;
      }
    };
    const out: Section[] = [];
    for (;;) {
      ws();
      if (src[i] === "}" || i >= src.length) break;
      const k = key();
      ws();
      if (src[i] !== ":") fail(`expected : after ${k}`);
      i++;
      ws();
      const start = i;
      let sec: Section;
      try {
        const v = value();
        // The value ends before any `as const` and trailing space, so writing it back keeps those.
        let end = i;
        while (end > start && /\s/.test(src[end - 1]!)) end--;
        const tail = /\s*as\s+[\w$.]+(\[\])?\s*$/.exec(src.slice(start, end));
        if (tail) end -= tail[0].length;
        sec = { key: k, start, end, ok: true, value: v };
      } catch {
        i = start;
        skip();
        let end = i;
        while (end > start && /\s/.test(src[end - 1]!)) end--;
        sec = { key: k, start, end, ok: false };
      }
      out.push(sec);
      ws();
      if (src[i] === ",") i++;
    }
    return out;
  }

  /** Write new values for some top-level properties; the rest of the file (comments, order, layout) stays as it is. */
  function setSections(src: string, changes: Record<string, unknown>): string {
    const nl = src.includes("\r\n") ? "\r\n" : "\n";
    let text = src.replace(/\r\n/g, "\n");
    const secs = sections(text).filter((s) => s.ok && s.key in changes).sort((a, b) => b.start - a.start);
    for (const s of secs) {
      const line = text.lastIndexOf("\n", s.start) + 1;
      const ind = /^[ \t]*/.exec(text.slice(line))![0];
      const v = changes[s.key];
      // Long lists of objects one per line, like the file has them; plain values as they come.
      text = text.slice(0, s.start) + lit(v, ind, Array.isArray(v) && v.some((x) => x && typeof x === "object")) + text.slice(s.end);
    }
    return nl === "\n" ? text : text.replace(/\n/g, nl);
  }

  return { lit, insertEntry, insertDetail, reorder, known, norm, groups, count, slugify, fileSafe, imagePath, build, apply, missing, convert, PLACE, sections, setSections };
}

export type PersonalKit = ReturnType<typeof personalKit>;
