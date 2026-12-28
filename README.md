# Blink Labs Leios contributions

A static, source-linked snapshot of public Leios engineering, upstream work and standards contributions.

[View the live site](https://musik-c.github.io/blink-labs-leios-contributions/).

## Local preview

From this directory:

```sh
python3 -m http.server 8767 --bind 127.0.0.1
```

Open http://127.0.0.1:8767/. The site has no frontend dependencies or proxies.

## Project structure

| File | Purpose |
| --- | --- |
| `index.html` | Page structure and curated research/standards cards |
| `styles.css` | Shared styles and responsive layout |
| `app.js` | Statistics, project map, cards, filters and repository accordions |
| `data.js` | Generated, public PR metadata and snapshot date |
| `content.js` | Editorial project descriptions, highlights and retained summaries |
| `scripts/refresh-data.mjs` | Public GitHub data collection and validation |
| `scripts/*.test.mjs` | Dependency-free regression tests |

## Data refresh

```sh
node --test scripts/*.test.mjs
node scripts/refresh-data.mjs --check
node scripts/refresh-data.mjs --write
```

Requires Node.js and an authenticated GitHub CLI (`gh`). The check mode compares the complete search with the current snapshot without writing files. Write mode replaces only `data.js` after validation.

- Public PRs in `blinklabs-io` with Leios or Dijkstra in the title, plus public authored PRs in `input-output-hk/ouroboros-leios` by configured contributors.
- Deduplicate by full repository and PR number; Leios takes precedence over Dijkstra for overlap.
- Search completeness, page sizes, states and previously tracked records are validated. A failed or incomplete refresh leaves the previous snapshot intact. If a PR is missing, review its source before removing it.
- New PRs get title, link, author, dates and status. Editorial claims are reviewed separately.

The GitHub Action runs daily at 14:37 UTC, on pushes to `main`, and through manual dispatch. It validates the snapshot and commits only the generated data file when changed. The same run packages the five static site files and deploys them directly to GitHub Pages; a bot commit alone does not trigger a separate Pages build. A failed refresh or test leaves the last successful deployment intact.

See [AGENTS.md](AGENTS.md) for maintainers' working and validation guidance.
