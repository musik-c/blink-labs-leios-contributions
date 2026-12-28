# Working on this site

Keep the site static and dependency-free. Use the existing visual design unless a change is requested. No proxies, browser-side GitHub API requests or unrelated redesigns.

- `index.html` contains the page structure and manually reviewed upstream research and standards cards.
- `styles.css` contains the shared, scoped styling and responsive rules.
- `app.js` renders the snapshot, project map, filters and native repository disclosures.
- `data.js` is generated public PR metadata. Do not hand-edit it to improve counts or add claims.
- `content.js` contains editorial project descriptions, selected contributions and retained PR summaries. Cite primary GitHub evidence when changing those claims.
- `scripts/refresh-data.mjs` queries public GitHub metadata with `gh`, paginates, deduplicates and validates it before replacing the last good snapshot. Keep Dijkstra-only work separate from the primary Leios total.
- `.github/workflows/refresh-data.yml` runs the same script daily, on pushes to `main` and on manual dispatch. The refresh commits only generated data; the same workflow deploys the checked static files to GitHub Pages.

## Validation

Run `node --test scripts/*.test.mjs`. For live data, run `node scripts/refresh-data.mjs --check` first and review the reported additions and changes before using `--write`. If a prior record is missing, investigate its actual source rather than silently dropping it.

Preview locally (see README), verify the headline totals, filters, one-open repository behavior, and component navigation. Check desktop and narrow layouts for visual changes. Never publish or push local work without Christina's approval.
