# repofolio

**A portfolio site, a private dashboard and post drafts, rebuilt from your GitHub repos every night.**

repofolio is a GitHub Action. Point it at your account and it:

- **Shows** your public projects as a portfolio site, a profile README card and `projects.json`.
- **Tracks** every repo, private ones included, in an encrypted admin page: deployments and whether they're up, health issues, idle projects, traffic.
- **Drafts posts** when something happens (new project, release, star milestone) for you to edit and approve.

No server, no third-party service. Claude is optional (about $1.5 a month, with a budget cap); without it, templates do the job.

[繁體中文說明](README.zh-TW.md)

<p align="center"><img src="docs/screenshots/hero-simple.png" alt="simple mode" width="49%"> <img src="docs/screenshots/hero-tech.png" alt="tech mode" width="49%"></p>
<p align="center"><img src="docs/screenshots/timeline.png" alt="scroll-driven timeline" width="49%"> <img src="docs/screenshots/admin.png" alt="private admin page" width="49%"></p>
<p align="center"><img src="docs/screenshots/card-example.svg" alt="animated profile card"></p>

## What you get

| Output | Who sees it | What it is |
|---|---|---|
| `site/index.html` | Everyone | One-file portfolio site, two styles (simple, tech), works on GitHub Pages |
| `site/card.svg` | Everyone | Animated stats card for your profile README |
| `site/projects.json` | Everyone | The same public data, for your own site to render |
| `profile.md` | Everyone | A project list spliced into your profile README |
| Admin page | You | Every repo with deployments, live checks, health, traffic and settings, encrypted with your password |
| `CATALOG.md` | You | The same inventory as Markdown, for a private repo |

Deployments are found on their own (GitHub Deployments, Pages, `vercel.json`, `fly.toml`, workflows…) and every URL is pinged. Private repos and private fields never reach anything public.

## Try it in 10 seconds

Needs Node 20+ and `gh` logged in.

```bash
npx repofolio scan
```

> Not on npm yet. Until it is: `git clone`, `npm install`, `npm run build`, then `node dist/cli.js scan`.

## Run it nightly

Full guide: [docs/SETUP.md](docs/SETUP.md). The short version:

```yaml
- uses: mintguesss/repofolio@v0
  with:
    token: ${{ secrets.REPOFOLIO_TOKEN }}             # read-only fine-grained PAT
    publish-token: ${{ secrets.REPOFOLIO_PUBLISH_TOKEN }}   # optional: commit the site into your existing site repo
```

Set `REPOFOLIO_ADMIN_PASSWORD` to get the encrypted admin page next to the public site.

## Tell it what GitHub can't know

Drop a `.project.yml` in any repo (`repofolio init` writes one). Every field is optional:

```yaml
status: active        # idea | active | maintenance | paused | done | archived
summary: Self-hosted alarms that plan themselves from tomorrow's calendar
featured: true
# private, never public:
env: { location: "Vercel env", vars: [SUPABASE_URL] }   # names only
cost: { monthly: 0, currency: USD }
```

## See what runs on your machine

If you use [LocalDeck](https://github.com/mintguesss/localdeck) on the computer your projects run on, export its report and point repofolio at it. The admin page then shows which repos run there as services, whether they're up, their 24-hour and 7-day uptime, and which AI providers their code uses. It never reaches the public site.

```yaml
localdeck:
  file: localdeck.json   # from: localdeck export --out localdeck.json
```

If your hub repo is public, don't commit the file: put its JSON in an Actions secret named `REPOFOLIO_LOCALDECK` and pass it to the step's `env`. LocalDeck's `scripts/sync-repofolio-secret.ps1` keeps that secret up to date.

## More

- [Every feature in detail](docs/FEATURES.md): site pages and options, the admin tabs, posts and competitor analysis, the full `.project.yml`, commands, comparison with similar tools
- [Post drafts and platform tokens](docs/PROMOTE.md)
- [Roadmap](docs/ROADMAP.md)

## License

MIT
