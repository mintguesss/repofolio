import { esc, type PublicProject, type ShowcaseData } from "../public.js";
import { langColor } from "../colors.js";
import type { SiteStrings } from "./strings.js";
import { countEvents } from "../../pulse.js";

export const STATUS_COLORS: Record<string, string> = {
  active: "#22c55e", wip: "#3b82f6", maintenance: "#eab308", paused: "#f97316", done: "#a855f7", idea: "#06b6d4", archived: "#6b7280",
};

/* ───────── tiny inline icons (24×24, stroke) ───────── */
const ICON: Record<string, string> = {
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  signal: "M2 12h3l3-8 4 16 3-8h7",
  commit: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM2 12h6M16 12h6",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
  code: "M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16",
  bolt: "M13 2L4 14h7l-1 8 9-12h-7z",
};
const icon = (k: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;

/* ───────── micro visualisations ───────── */
function ring(pct: number): string {
  const r = 17, c = 2 * Math.PI * r;
  const len = Math.max(0, Math.min(1, pct)) * c;
  return `<svg class="ring" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="${r}" class="ring-bg"/><circle cx="22" cy="22" r="${r}" class="ring-fg" style="--len:${len.toFixed(1)};--c:${c.toFixed(1)}" transform="rotate(-90 22 22)"/><text x="22" y="26" text-anchor="middle">${Math.round(pct * 100)}%</text></svg>`;
}

function spark(values: number[]): string {
  if (!values.some((v) => v > 0)) return "";
  const w = 200, h = 36, max = Math.max(...values, 1);
  const pts = values.map((n, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - 2 - (n / max) * (h - 6)).toFixed(1)}`);
  return `<svg class="mspark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polygon class="mspark-a" points="0,${h} ${pts.join(" ")} ${w},${h}"/><polyline class="mspark-l" pathLength="1" points="${pts.join(" ")}"/></svg>`;
}

function stackBar(parts: { label: string; n: number; color: string }[]): string {
  const total = parts.reduce((a, p) => a + p.n, 0) || 1;
  return `<div class="sbar" role="img" aria-label="${esc(parts.map((p) => `${p.label} ${p.n}`).join(", "))}">${parts
    .map((p, i) => `<i style="--w:${((p.n / total) * 100).toFixed(1)}%;--i:${i};background:${p.color}" title="${esc(p.label)} · ${p.n}"></i>`)
    .join("")}</div>`;
}

function columns(values: { label: string; n: number }[]): string {
  const max = Math.max(...values.map((v) => v.n), 1);
  return `<div class="cols" aria-hidden="true">${values.map((v, i) => `<i style="--h:${Math.max(8, (v.n / max) * 100).toFixed(0)}%;--i:${i}" title="${esc(v.label)} · ${v.n}"><em>${esc(v.label)}</em></i>`).join("")}</div>`;
}

interface Stat {
  key: string;
  n: number;
  label: string;
  icon: string;
  viz?: string;
  side?: string;
  href?: string;
  go?: string;
}

function statCard(s: Stat): string {
  const tag = s.href ? "a" : "div";
  return `<${tag} class="stat reveal stat-${s.key}"${s.href ? ` href="${esc(s.href)}"` : ""}>
<div class="stat-head"><span class="stat-ic">${icon(s.icon)}</span><span class="stat-l">${esc(s.label)}</span>${s.go ? `<span class="stat-go">${esc(s.go)} →</span>` : ""}</div>
<div class="stat-main"><span class="stat-n count" data-to="${s.n}"${s.key === "since" ? " data-plain=\"1\"" : ""}>0</span>${s.side ?? ""}</div>
${s.viz ? `<div class="stat-viz">${s.viz}</div>` : ""}
</${tag}>`;
}

function statusParts(d: ShowcaseData, s: SiteStrings) {
  const m = new Map<string, number>();
  for (const p of d.projects) m.set(p.status, (m.get(p.status) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([st, n]) => ({ label: s.statusLabels[st as keyof SiteStrings["statusLabels"]], n, color: STATUS_COLORS[st] ?? "#888" }));
}

function perYear(d: ShowcaseData) {
  const m = new Map<number, number>();
  for (const p of d.projects) {
    const y = new Date(p.created).getFullYear();
    if (!Number.isNaN(y)) m.set(y, (m.get(y) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([y, n]) => ({ label: String(y), n }));
}

/** Number strip on the home page: each card links to the page with the details. */
export function homeStats(d: ShowcaseData, s: SiteStrings, pages: string[], multi: boolean): string {
  if (!d.projects.length) return "";
  const link = (p: string) => (pages.includes(p) ? (multi ? `#/${p}` : `#${p}`) : undefined);
  const years = perYear(d);
  // One year of history makes a single bar; show that year by month instead.
  let since = years;
  if (years.length === 1) {
    const m = new Array<number>(12).fill(0);
    for (const p of d.projects) {
      const dt = new Date(p.created);
      if (!Number.isNaN(dt.getTime())) m[dt.getMonth()]!++;
    }
    const last = new Date(d.generatedAt).getFullYear() === Number(years[0]!.label) ? new Date(d.generatedAt).getMonth() : 11;
    const first = m.findIndex((v) => v > 0);
    since = m.slice(first, last + 1).map((n, i) => ({ label: `${first + i + 1}/${years[0]!.label.slice(2)}`, n }));
  }
  const deps = d.projects.filter((p) => p.deployments.length).length;
  const cards: Stat[] = [
    { key: "projects", n: d.totals.projects, label: s.stat.projects, icon: "folder", viz: stackBar(statusParts(d, s)), href: link("projects"), go: s.nav.projects },
    { key: "live", n: d.totals.live, label: s.stat.live, icon: "signal", side: ring(deps ? d.totals.live / d.totals.projects : 0), href: link("stats"), go: s.nav.stats },
    ...(d.totals.commitsYear ? [{ key: "commits", n: d.totals.commitsYear, label: s.stat.commits, icon: "commit", viz: spark(d.activity), href: link("stats"), go: s.nav.stats }] : []),
    ...(years.length ? [{ key: "since", n: Number(years[0]!.label), label: s.stat.since, icon: "calendar", viz: columns(since), href: link("timeline"), go: s.nav.timeline }] : []),
  ];
  return `<section class="sec stats-strip"><div class="stat-grid">${cards.map((c) => statCard({ ...c, href: c.href ?? undefined })).join("")}</div></section>`;
}

/** KPI cards at the top of the stats page. */
export function statsKpis(d: ShowcaseData, s: SiteStrings): string {
  const parts = statusParts(d, s);
  const active = d.projects.filter((p) => p.status === "active").length;
  const topStars = [...d.projects].filter((p) => p.stars > 0).sort((a, b) => b.stars - a.stars).slice(0, 6);
  const cards: Stat[] = [
    { key: "projects", n: d.totals.projects, label: s.stat.projects, icon: "folder", viz: stackBar(parts) },
    { key: "live", n: d.totals.live, label: s.stat.live, icon: "signal", side: ring(d.totals.projects ? d.totals.live / d.totals.projects : 0) },
    { key: "active", n: active, label: s.stat.active, icon: "bolt", side: ring(d.totals.projects ? active / d.totals.projects : 0) },
    { key: "stars", n: d.totals.stars, label: s.stat.stars, icon: "star", viz: topStars.length ? columns(topStars.map((p) => ({ label: p.name, n: p.stars }))) : "" },
    { key: "commits", n: d.totals.commitsYear, label: s.stat.commits, icon: "commit", viz: spark(d.activity) },
    { key: "langs", n: d.totals.languages, label: s.stat.langs, icon: "code", viz: stackBar(d.languages.slice(0, 8).map((l) => ({ label: l.name, n: l.pct, color: langColor(l.name) }))) },
  ];
  return `<div class="stat-grid kpi6">${cards.map(statCard).join("")}</div>`;
}

/* ───────── timeline: auto-playing stage + track, then a compact list ───────── */
function fmt(iso: string, lang: string, opts: Intl.DateTimeFormatOptions): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(lang === "zh-TW" ? "zh-TW" : "en-US", opts);
}

function cover(p: PublicProject, cls: string, eager = false): string {
  const letter = esc(p.name.slice(0, 1).toUpperCase());
  return p.image
    ? `<div class="${cls}"><img${eager ? "" : ' loading="lazy"'} decoding="async" src="${esc(p.image)}" alt="" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('noimg');this.remove()"><span aria-hidden="true">${letter}</span></div>`
    : `<div class="${cls} noimg"><span aria-hidden="true">${letter}</span></div>`;
}

export function timelineSection(d: ShowcaseData, s: SiteStrings, head: string, lang: string): string {
  const list = [...d.projects].sort((a, b) => Date.parse(b.created) - Date.parse(a.created));
  if (!list.length) return "";
  const techOf = (p: PublicProject) => [...new Set([...p.stack, ...p.languages.slice(0, 2).map((l) => l.name)])].slice(0, 3);
  const year = (iso: string) => new Date(iso).getFullYear();
  // Newest first, grouped by year, dated by month only; the page scroll drives a light beam down the centre axis.
  let k = 0;
  const groups = [...new Set(list.map((p) => year(p.created)))].map((y) => {
    const ps = list.filter((p) => year(p.created) === y);
    const items = ps
      .map((p) => {
        const side = k++ % 2 ? "R" : "L";
        return `<li class="tl-item ${side}" style="--c:${STATUS_COLORS[p.status] ?? "#888"}">
<time class="tl-date" datetime="${esc(p.created.slice(0, 7))}"><b>${esc(fmt(p.created, lang, { month: "short" }))}</b></time>
<span class="tl-node" aria-hidden="true"><i></i></span>
<a class="tl-card" href="#/p/${esc(p.id)}" data-open="${esc(p.id)}">${cover(p, "tl-img")}
<div class="tl-body"><time>${esc(fmt(p.created, lang, { year: "numeric", month: "short" }))}</time><h3><span class="dot st-${p.status}"></span>${esc(p.name)}</h3>${p.summary ? `<p>${esc(p.summary)}</p>` : ""}
<div class="tl-tags">${techOf(p).map((t) => `<span>${esc(t)}</span>`).join("")}</div></div></a></li>`;
      })
      .join("");
    return `<li class="tl-year"><span><b>${y}</b><small>${ps.length}</small></span></li>${items}`;
  });
  return `<section id="timeline" class="sec">${head}
<div class="tl" id="tl">
<div class="tl-axis" aria-hidden="true"><i class="tl-beam"></i><i class="tl-comet"></i></div>
<ol class="tl-list">${groups.join("")}<li class="tl-end" aria-hidden="true"><span></span></li></ol>
</div>
</section>`;
}

/** Admin: every deployment across projects (private ones too), down first, with what to do about each. */
export function liveSection(d: ShowcaseData, s: SiteStrings, head: string, canAct: boolean): string {
  const L = s.live;
  type Row = { p: PublicProject; dep: PublicProject["deployments"][number] };
  const rows: Row[] = d.projects.flatMap((p) => p.deployments.map((dep) => ({ p, dep })));
  const slow = (r: Row) => r.dep.ok && (r.dep.ms ?? 0) > 2500;
  const rank = (r: Row) => (!r.dep.ok ? 0 : slow(r) ? 1 : 2);
  rows.sort((a, b) => rank(a) - rank(b) || a.p.name.localeCompare(b.p.name));
  const down = rows.filter((r) => !r.dep.ok).length;
  const slowN = rows.filter(slow).length;
  const none = d.projects.filter((p) => !p.deployments.length && p.status !== "archived");
  const host = (u: string) => u.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const gh = (p: PublicProject) => (p.repo.includes("/") ? `https://github.com/${p.repo}` : p.codeUrl);
  // Where each host's deploy settings live (GitHub Pages: the repo's own settings).
  const DASH: Record<string, [string, string]> = {
    vercel: ["Vercel", "https://vercel.com/dashboard"], netlify: ["Netlify", "https://app.netlify.com/"], fly: ["Fly.io", "https://fly.io/dashboard"],
    render: ["Render", "https://dashboard.render.com/"], railway: ["Railway", "https://railway.com/dashboard"], cloudflare: ["Cloudflare", "https://dash.cloudflare.com/"],
    gcp: ["Google Cloud", "https://console.cloud.google.com/run"], huggingface: ["Hugging Face", "https://huggingface.co/spaces"], heroku: ["Heroku", "https://dashboard.heroku.com/apps"], supabase: ["Supabase", "https://supabase.com/dashboard/projects"],
  };
  const deployLink = (r: Row): [string, string] | null => {
    const g = gh(r.p);
    if (r.dep.provider === "github-pages" && g) return [`${g}/settings/pages`, "GitHub Pages"];
    const d = r.dep.provider ? DASH[r.dep.provider] : undefined;
    return d ? [d[1], d[0]] : null;
  };
  const row = (r: Row) => {
    const st = !r.dep.ok ? "down" : slow(r) ? "slow" : "up";
    const ignored = r.p.admin?.ignored?.includes("url-down");
    const acts = [
      `<a class="fx" href="${esc(r.dep.url)}" target="_blank" rel="noopener">${esc(L.open)} ↗</a>`,
      `<a class="fx" href="#" data-open="${esc(r.p.id)}">${esc(L.details)}</a>`,
      gh(r.p) ? `<a class="fx" href="${esc(gh(r.p)!)}" target="_blank" rel="noopener" title="${esc(L.githubHint)}">${esc(L.github)} ↗</a>` : "",
      deployLink(r) ? `<a class="fx" href="${esc(deployLink(r)![0])}" target="_blank" rel="noopener">${esc(L.deploy.replace("{p}", deployLink(r)![1]))} ↗</a>` : "",
      gh(r.p) && !r.dep.ok ? `<a class="fx" href="${esc(gh(r.p)!)}/actions" target="_blank" rel="noopener" title="${esc(L.actionsHint)}">${esc(L.actions)} ↗</a>` : "",
      !r.dep.ok && canAct && !ignored ? `<button type="button" class="fx" data-fix="ignore" data-pid="${esc(r.p.id)}" data-issue="url-down">${esc(L.ignore)}</button>` : "",
      ignored ? `<em class="lv-ign">${esc(L.ignored)}</em>` : "",
    ].join("");
    return `<li class="lv-row ${st}"><span class="lv-dot" title="${esc(L[st])}"></span><div class="lv-main"><b>${esc(r.p.name)}</b>${r.p.private ? `<span class="pill">${esc(s.private)}</span>` : ""}<a class="lv-url" href="${esc(r.dep.url)}" target="_blank" rel="noopener">${esc(host(r.dep.url))}</a></div><span class="lv-meta">${r.dep.provider ? `<span class="pp-chip">${esc(r.dep.provider)}</span>` : ""}<span class="lv-env">${esc(r.dep.name)}</span></span><span class="lv-resp">${!r.dep.ok ? esc(String(r.dep.status ?? L.down)) : r.dep.ms != null ? `${r.dep.ms} ms` : "—"}</span><span class="fxs lv-acts">${acts}</span></li>`;
  };
  // Scheduled workflows that also take workflow_dispatch (admin data only): last run is read live, "run now" dispatches it.
  const jobs = d.projects.flatMap((p) => (p.admin?.jobs ?? []).map((j) => ({ p, j })));
  const every = (c: string): [string, number] | null => {
    const f = c.trim().split(/\s+/);
    if (f.length !== 5 || f.slice(2).some((x) => x !== "*") || !/^\d+$/.test(f[0]!)) return null;
    if (f[1] === "*") return [L.every.h, 1];
    const n = /^\*\/(\d+)$/.exec(f[1]!)?.[1];
    if (n) return [L.every.nh.replace("{n}", n), Number(n)];
    if (/^\d+$/.test(f[1]!)) return [L.every.d.replace("{t}", `${f[1]!.padStart(2, "0")}:${f[0]!.padStart(2, "0")}`), 24];
    return null;
  };
  const jobRow = ({ p, j }: (typeof jobs)[number]) => {
    const ev = j.cron.map(every);
    const hours = ev.every((e) => e) ? Math.min(...ev.map((e) => e![1])) : 0;
    const when = j.cron.map((c, i) => ev[i]?.[0] ?? c).join(" · ");
    const site = p.deployments.find((x) => x.url)?.url ?? "";
    return `<li class="jb-row" data-jb-repo="${esc(p.repo)}" data-jb-file="${esc(j.file)}" data-jb-ref="${esc(p.admin!.branch)}" data-jb-label="${esc(p.name)}" data-jb-every="${hours}"${site ? ` data-jb-link="${esc(site)}"` : ""}><div class="jb-main"><b>${esc(p.name)}</b><a class="jb-wf" href="https://github.com/${esc(p.repo)}/actions/workflows/${esc(j.file)}" target="_blank" rel="noopener">${esc(j.name)} ↗</a></div><span class="jb-cron" title="cron: ${esc(j.cron.join(", "))}">${esc(when)}</span><span class="jb-last">…</span><button type="button" class="btn ghost jb-run">⟳ ${esc(L.run)}</button></li>`;
  };
  const jobsHtml = jobs.length ? `<h3 class="lv-h jb-h reveal">${esc(L.jobs)}</h3><p class="lv-hint jb-sub reveal">${esc(L.jobsSub)}</p><ul class="lv-list jb-list reveal">${jobs.map(jobRow).join("")}</ul>` : "";
  return `<section id="live" class="sec">${head}
<div class="adm-tools reveal">${canAct ? `<button type="button" class="btn ghost" data-refresh>⟳ ${esc(L.recheck)}</button>` : ""}</div>
${jobsHtml}
<div class="lv-sum reveal"><div class="lv-k up"><b>${rows.length - down - slowN}</b><span>${esc(L.up)}</span></div><div class="lv-k slow"><b>${slowN}</b><span>${esc(L.slow)}</span></div><div class="lv-k down"><b>${down}</b><span>${esc(L.down)}</span></div><div class="lv-k"><b>${none.length}</b><span>${esc(L.noDeploy)}</span></div></div>
${rows.length ? `<ul class="lv-list reveal">${rows.map(row).join("")}</ul>` : `<p class="empty reveal">${esc(L.none)}</p>`}
${none.length ? `<h3 class="lv-h reveal">${esc(L.noDeploy)}</h3><p class="lv-none reveal">${none.map((p) => `<span class="lv-nd"><a href="#" class="pp-chip" data-open="${esc(p.id)}">${esc(p.name)}</a>${gh(p) ? `<a class="lv-gh" href="${esc(gh(p)!)}" target="_blank" rel="noopener" title="${esc(L.githubHint)}" aria-label="${esc(L.github)}">↗</a>` : ""}</span>`).join(" ")}</p><p class="lv-hint reveal">${esc(L.hint)}</p>` : ""}
</section>`;
}

/** Admin overview: daily views (30 days), most viewed repos, where visitors came from, and new stars / forks. */
export function pulseSection(d: ShowcaseData, s: SiteStrings, pulse: import("../../pulse.js").Pulse | undefined, now = new Date()): string {
  if (!pulse) return "";
  const X = s.adminx;
  const byRepo = new Map(d.projects.map((p) => [p.repo, p]));
  const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
  const name = (full: string) => {
    const p = byRepo.get(full);
    return p ? `<button type="button" class="linklike" data-open="${esc(p.id)}">${esc(p.name)}</button>` : `<span class="linklike">${esc(full.split("/")[1] ?? full)}</span>`;
  };
  const card = (title: string, body: string, cls = "") => `<div class="ov-card reveal${cls}"><h4>${esc(title)}</h4>${body}</div>`;
  const T = Object.entries(pulse.traffic);
  const cards: string[] = [];
  if (pulse.denied && !T.length) {
    cards.push(card(X.daily, `<p class="ov-meta">${esc(X.denied)} <a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener">${esc(X.deniedLink)} ↗</a></p>`, " ov-wide"));
  } else {
    // Last 30 days, every repo added up; days GitHub didn't report count as zero.
    const days = Array.from({ length: 30 }, (_, i) => new Date(now.getTime() - (29 - i) * 86_400_000).toISOString().slice(0, 10));
    const daily = days.map((day) => T.reduce((a, [, t]) => { const v = t.d[day]; return v ? [a[0]! + v[0], a[1]! + v[1]] : a; }, [0, 0]));
    const max = Math.max(1, ...daily.map((v) => v[0]!));
    const v14 = T.reduce((a, [, t]) => a + (t.t?.[0] ?? 0), 0), u14 = T.reduce((a, [, t]) => a + (t.t?.[1] ?? 0), 0);
    const v30 = daily.reduce((a, v) => a + v[0]!, 0);
    const bars = `<div class="ov-cols ov-days">${daily.map((v, i) => `<i style="height:${v[0] ? Math.max(6, (v[0] / max) * 100) : 3}%"${v[0] ? "" : ' class="z"'} title="${md(days[i]!)} · ${v[0]} ${esc(X.viewsUnit)} · ${v[1]} ${esc(X.visitorsUnit)}"></i>`).join("")}</div><div class="ov-axis"><span>${md(days[0]!)}</span><span>${md(days[29]!)}</span></div>`;
    cards.push(card(X.daily, `<ul class="ov-nums"><li><b>${v14}</b>${esc(X.views14)}</li><li><b>${u14}</b>${esc(X.visitors14)}</li><li><b>${v30}</b>${esc(X.views30)}</li></ul>${bars}<p class="ov-meta">${esc(v30 ? X.historyNote : X.noViews)}</p>`, " ov-wide"));
    const top = T.filter(([, t]) => (t.t?.[0] ?? 0) > 0).sort((a, b) => (b[1].t![0] - a[1].t![0]) || (b[1].t![1] - a[1].t![1])).slice(0, 6);
    if (top.length) cards.push(card(X.topRepos, `<ul class="ov-list">${top.map(([k, t]) => `<li>${name(k)}<b>${t.t![0]} ${esc(X.viewsUnit)} · ${t.t![1]} ${esc(X.visitorsUnit)}</b></li>`).join("")}</ul>`));
    const refs = new Map<string, [number, number]>();
    for (const [, t] of T) for (const [site, c, u] of t.refs ?? []) { const o = refs.get(site) ?? [0, 0]; refs.set(site, [o[0] + c, o[1] + u]); }
    const topRefs = [...refs.entries()].sort((a, b) => b[1][0] - a[1][0]).slice(0, 7);
    cards.push(card(X.referrers, `<p class="ov-meta">${esc(X.refsNote)}</p>` + (topRefs.length ? `<ul class="ov-list">${topRefs.map(([site, [c, u]]) => `<li><span class="linklike">${esc(site)}</span><b>${c} ${esc(X.viewsUnit)} · ${u} ${esc(X.visitorsUnit)}</b></li>`).join("")}</ul>` : `<p class="ov-meta">${esc(X.noRefs)}</p>`)));
  }
  // Repos whose lists were refused: their stars and forks come from the day-to-day counts (no names).
  const blind = new Set(pulse.blind ?? []);
  const all = [...pulse.events.filter((e) => !blind.has(e.repo)), ...countEvents(pulse.traffic, [...blind])].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const ev = all.filter((e) => now.getTime() - Date.parse(e.at) < 30 * 86_400_000);
  const week = all.filter((e) => now.getTime() - Date.parse(e.at) < 7 * 86_400_000);
  const ws = week.filter((e) => e.kind === "star").reduce((n, e) => n + (e.n ?? 1), 0);
  const wf = week.filter((e) => e.kind === "fork").reduce((n, e) => n + (e.n ?? 1), 0);
  const evList = ev.length
    ? `<ul class="ov-list ov-ev">${ev.slice(0, 10).map((e) => `<li><span class="ev-k ${e.kind}">${e.kind === "star" ? "★" : "⑂"}</span>${name(e.repo)}${e.user ? `<a class="ev-u" href="https://github.com/${esc(e.user)}" target="_blank" rel="noopener">${esc(e.user)}</a>` : `<span class="ev-u">+${e.n ?? 1}</span>`}<b>${md(e.at)}</b></li>`).join("")}</ul>`
    : `<p class="ov-meta">${esc(X.noEvents)}</p>`;
  const note = blind.size ? `<p class="ov-meta">${esc(X.countsNote)}</p>` : "";
  cards.push(card(X.events, `<ul class="ov-nums"><li><b>+${ws}</b>${esc(X.weekStars)}</li><li><b>+${wf}</b>${esc(X.weekForks)}</li></ul>${evList}${note}`));
  return `<h3 class="sub-h">${esc(X.pulse)}</h3><div class="adm-ov">${cards.join("")}</div>`;
}

const AI_NAMES: Record<string, string> = { anthropic: "Anthropic", openai: "OpenAI", google: "Gemini", gemini: "Gemini", ollama: "Ollama", openrouter: "OpenRouter", groq: "Groq", deepseek: "DeepSeek", mistral: "Mistral", huggingface: "Hugging Face" };

/** Admin only: what LocalDeck says about the machine the projects run on. */
export function localDeckSection(d: ShowcaseData, s: SiteStrings, ld: import("../../localdeck.js").LocalDeckData | undefined): string {
  if (!ld) return "";
  const L = s.ld;
  const repos = Object.values(ld.repos);
  if (!repos.length) return `<h3 class="sub-h">${esc(L.title)}</h3><p class="adm-ok">${esc(L.empty)}</p>`;
  const byRepo = new Map(d.projects.map((p) => [p.repo.toLowerCase(), p]));
  const name = (full: string) => {
    const p = byRepo.get(full);
    return p ? `<button type="button" class="linklike" data-open="${esc(p.id)}">${esc(p.name)}</button>` : `<span class="linklike">${esc(full.split("/")[1] ?? full)}</span>`;
  };
  const pc = (v: number | null) => (v == null ? "–" : `${Math.round(v * 10) / 10}%`);
  const ai = (ids: string[]) => ids.map((id) => `<span class="pill">${esc(id === "local" ? L.local : AI_NAMES[id] ?? id)}</span>`).join(" ");
  const services = repos.flatMap((r) => r.services);
  const up = services.filter((x) => x.up).length;
  const withAi = repos.filter((r) => r.ai.length).length;
  const order = [...repos].sort((a, b) => (Number(b.services.some((x) => !x.up)) - Number(a.services.some((x) => !x.up))) || b.services.length - a.services.length || a.repo.localeCompare(b.repo));
  const head = `<div class="ov-card reveal ov-wide"><h4>${esc(ld.machine)}</h4><ul class="ov-nums"><li><b>${up}/${services.length}</b>${esc(L.up)}</li><li><b>${repos.filter((r) => r.services.length).length}</b>${esc(L.running)}</li><li><b>${withAi}</b>${esc(L.withAi)}</li></ul><p class="ov-meta">${esc(L.note)}${ld.generatedAt ? ` · ${esc(L.updated)} <span data-time="${esc(ld.generatedAt)}">${esc(ld.generatedAt.slice(0, 16).replace("T", " "))}</span>` : ""}</p></div>`;
  const cards = order.map((r) => {
    const list = r.services.length
      ? `<ul class="ov-list">${r.services.map((x) => `<li><span class="ld-svc"><span class="dot" style="background:${x.up ? "#22c55e" : "#ef4444"}" title="${esc(x.up ? L.isUp : L.isDown)}"></span>${esc(x.name)}${x.gpu ? ` <span class="pill">GPU</span>` : ""}${x.autostart === false ? ` <span class="pill" title="${esc(L.noAutostart)}">${esc(L.manual)}</span>` : ""}</span><b title="${esc(L.uptimeTip)}">${pc(x.uptime24h)} · ${pc(x.uptime7d)}</b></li>`).join("")}</ul>`
      : `<p class="ov-meta">${esc(L.notRunning)}</p>`;
    return `<div class="ov-card reveal"><h4>${name(r.repo)}</h4>${list}${r.ai.length ? `<p class="ld-ai"><small>${esc(L.ai)}</small> ${ai(r.ai)}</p>` : ""}</div>`;
  });
  return `<h3 class="sub-h">${esc(L.title)}</h3><div class="adm-ov">${head}${cards.join("")}</div>`;
}
