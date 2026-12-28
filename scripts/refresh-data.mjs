import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const DATA = resolve(ROOT, 'data.js');
const PREFIX = 'window.LEIOS_DATA = ';
const UPSTREAM = 'input-output-hk/ouroboros-leios';
const CONTRIBUTORS = ['wolf31o2', 'agaffney', 'chrisguiney', 'wcatz', 'arepala-uml', 'cryptodj413', 'verbotenj'];
export const searches = [
  { query: 'org:blinklabs-io is:public is:pr Leios in:title', scope: 'leios', title: 'Leios' },
  { query: 'org:blinklabs-io is:public is:pr Dijkstra in:title', scope: 'dijkstra', title: 'Dijkstra' },
  ...CONTRIBUTORS.map(author => ({
    query: `repo:${UPSTREAM} is:public is:pr author:${author}`,
    scope: 'leios', repo: UPSTREAM, author,
  })),
];

function request(query, page) {
  return JSON.parse(execFileSync('gh', [
    'api', '--method', 'GET', 'search/issues',
    '-f', `q=${query}`, '-f', 'per_page=100',
    '-f', `page=${page}`, '-f', 'sort=created', '-f', 'order=asc',
  ], { encoding: 'utf8', timeout: 60_000, maxBuffer: 32 * 1024 * 1024 }));
}

const key = p => `${p.repo}#${p.number}`;
const dateOnly = value => {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
    throw new Error('Invalid GitHub date');
  }
  return value.slice(0, 10);
};

export function normalize(item, spec) {
  const match = /^https:\/\/api\.github\.com\/repos\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)$/.exec(item.repository_url || '');
  if (!match || !Number.isSafeInteger(item.number) || item.number < 1 ||
      !item.pull_request || typeof item.title !== 'string' || !item.title.trim() ||
      !item.user?.login || !['open', 'closed'].includes(item.state)) {
    throw new Error('Malformed GitHub PR metadata');
  }
  const repo = match[1];
  const url = `https://github.com/${repo}/pull/${item.number}`;
  if (item.html_url !== url) throw new Error('Unexpected PR URL');
  if (spec.repo) {
    if (repo.toLowerCase() !== spec.repo || item.user.login.toLowerCase() !== spec.author) {
      throw new Error('Unexpected upstream repository or contributor');
    }
  } else if (!repo.toLowerCase().startsWith('blinklabs-io/') ||
             !item.title.toLowerCase().includes(spec.title.toLowerCase())) {
    throw new Error('Unexpected Blink Labs repository or title');
  }
  const merged = item.pull_request.merged_at ? dateOnly(item.pull_request.merged_at) : '';
  if (merged && item.state !== 'closed') throw new Error('Inconsistent merge state');
  return {
    repo, author: item.user.login, number: item.number, title: item.title, url,
    state: merged ? 'merged' : item.state === 'open' && item.draft ? 'draft' : item.state,
    date: dateOnly(item.created_at), merged, scope: spec.scope,
  };
}

export function fetchSearch(spec, get = request) {
  const rows = new Map();
  let expected;
  for (let page = 1; page <= 10; page++) {
    const result = get(spec.query, page);
    if (result.incomplete_results !== false || !Number.isSafeInteger(result.total_count) ||
        result.total_count < 0 || !Array.isArray(result.items)) {
      throw new Error(`Incomplete GitHub search: ${spec.query}`);
    }
    if (expected === undefined) {
      expected = result.total_count;
      if (expected > 1000) throw new Error(`Search exceeds GitHub's 1,000-result limit: ${spec.query}; split query by creation date before retrying`);
    } else if (result.total_count !== expected) {
      throw new Error(`Search changed during pagination: ${spec.query}`);
    }
    if (result.items.length !== Math.min(100, expected - (page - 1) * 100)) {
      throw new Error(`Unexpected page length: ${spec.query} (page ${page})`);
    }
    for (const item of result.items) {
      const row = normalize(item, spec);
      if (rows.has(key(row))) throw new Error(`Duplicate within paginated search: ${key(row)}`);
      rows.set(key(row), row);
    }
    if (rows.size === expected) return [...rows.values()];
  }
  throw new Error(`Search did not finish: ${spec.query}`);
}

export function combine(scopedRows, previous) {
  const combined = new Map();
  for (const rows of scopedRows) {
    for (const row of rows) {
      const id = key(row), old = combined.get(id);
      if (old) {
        const {scope: oldScope, ...oldFields} = old;
        const {scope: newScope, ...newFields} = row;
        if (JSON.stringify(oldFields) !== JSON.stringify(newFields)) {
          throw new Error(`PR changed between searches: ${id}`);
        }
        if (oldScope === 'leios') continue;
      }
      combined.set(id, row);
    }
  }
  const missing = previous.filter(p => !combined.has(key(p)));
  if (missing.length) {
    throw new Error(`Previously tracked PRs missing; review before removing: ${missing.map(key).join(', ')}`);
  }
  return [...combined.values()].sort((a,b) =>
    b.date.localeCompare(a.date) || b.number - a.number || a.repo.localeCompare(b.repo));
}

export function totals(items) {
  const primary = items.filter(p => p.scope === 'leios');
  return {
    tracked: primary.length,
    merged: primary.filter(p => p.state === 'merged').length,
    upstream: primary.filter(p => p.repo === UPSTREAM).length,
    repositories: new Set(primary.map(p => p.repo)).size,
    dijkstraOnly: items.length - primary.length,
    all: items.length,
  };
}

function readData() {
  const text = readFileSync(DATA, 'utf8').trimEnd();
  if (!text.startsWith(PREFIX) || !text.endsWith(';')) throw new Error('Invalid existing snapshot');
  const snapshot = JSON.parse(text.slice(PREFIX.length, -1));
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(snapshot.snapshotDate) ||
      !Array.isArray(snapshot.items) || !snapshot.items.length ||
      new Set(snapshot.items.map(key)).size !== snapshot.items.length) {
    throw new Error('Invalid baseline data');
  }
  return snapshot;
}

function main() {
  if (process.argv.length > 3 || !['--check','--write',undefined].includes(process.argv[2])) {
    throw new Error('Usage: node scripts/refresh-data.mjs [--check|--write]');
  }
  const previous = readData();
  const rows = searches.map(spec => {
    const list = fetchSearch(spec);
    console.log(`${list.length} PRs: ${spec.query}`);
    return list;
  });
  const items = combine(rows, previous.items);
  const oldByKey = new Map(previous.items.map(p => [key(p), p]));
  const added = items.filter(p => !oldByKey.has(key(p)));
  const changed = items.filter(p => oldByKey.has(key(p)) &&
    Object.keys(p).some(k => p[k] !== oldByKey.get(key(p))[k]));
  const snapshotDate = new Date().toISOString().slice(0, 10);
  console.log(JSON.stringify({
    before: totals(previous.items), after: totals(items),
    added: added.map(p => ({url:p.url, title:p.title, state:p.state})),
    changed: changed.map(p => ({url:p.url, title:p.title, state:p.state})),
    mode: process.argv[2] === '--write' ? 'write' : 'check only',
  }, null, 2));
  if (process.argv[2] !== '--write') return;
  const next = PREFIX + JSON.stringify({snapshotDate,items}, null, 2) + ';\n';
  const temporary = DATA + '.' + process.pid + '.tmp';
  let created = false;
  try {
    writeFileSync(temporary, next, { flag: 'wx' });
    created = true;
    renameSync(temporary, DATA);
  } catch (error) {
    if (created) { try { unlinkSync(temporary); } catch {} }
    throw error;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
