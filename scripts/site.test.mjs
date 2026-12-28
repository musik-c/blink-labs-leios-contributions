import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const ids = [
  'snapshot-long', 'stats', 'upstream-merged',
  'map', 'features', 'repo', 'author', 'scope', 'state', 'search', 'result', 'list', 'pulls',
];

// Small DOM fixture for renderer regression tests. Native disclosure and layout
// behavior are additionally checked in a real browser, not simulated here.
class FixtureElement {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.handlers = {};
    this.attributes = {};
    this.value = '';
    this.open = false;
  }
  set textContent(text) { this.children = [String(text)]; }
  get textContent() {
    return this.children.map(child => typeof child === 'string' ? child : child.textContent).join('');
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(event, handler) { this.handlers[event] = handler; }
  scrollIntoView() { this.scrolled = true; }
  fire(event) { this.handlers[event](); }
}

function loadSite() {
  const nodes = Object.fromEntries(ids.map(id => [id, new FixtureElement('div')]));
  nodes.scope.value = 'leios';
  const window = { matchMedia: () => ({matches:false}) };
  const context = {
    window, URL,
    document: {
      getElementById: id => nodes[id],
      createElement: tag => new FixtureElement(tag),
    },
  };
  const code = ['data.js', 'content.js', 'app.js'].map(source).join('\n');
  runInNewContext(code, context);
  return {nodes, data: window.LEIOS_DATA, content: window.LEIOS_CONTENT};
}

test('snapshot and editorial references stay internally consistent', () => {
  const {data, content} = loadSite();
  const ids = new Set(data.items.map(pr => pr.repo + '#' + pr.number));
  assert.equal(ids.size, data.items.length);
  assert.match(data.snapshotDate, /^\d{4}-\d{2}-\d{2}$/);
  for (const pr of data.items) {
    assert.match(pr.repo, /^(blinklabs-io\/[^/]+|input-output-hk\/ouroboros-leios)$/);
    assert.equal(pr.url, `https://github.com/${pr.repo}/pull/${pr.number}`);
    assert(['open','closed','merged','draft'].includes(pr.state));
    assert(['leios','dijkstra'].includes(pr.scope));
  }
  for (const feature of content.features) {
    assert(ids.has(feature.repo + '#' + feature.number), feature.title);
  }
  for (const card of content.map) assert(content.projects[card.repo]);
  for (const id of Object.keys(content.summaries)) assert(ids.has(id), id);
});

test('headline, upstream totals and collapsed groups match the data', () => {
  const {nodes, data, content} = loadSite();
  const primary = data.items.filter(pr => pr.scope === 'leios');
  const merged = primary.filter(pr => pr.state === 'merged');
  const upstream = primary.filter(pr => pr.repo === 'input-output-hk/ouroboros-leios');
  const repos = new Set(primary.map(pr => pr.repo));
  assert.equal(nodes.stats.children[0].textContent, primary.length + 'PRs tracked');
  assert.equal(nodes.stats.children[1].textContent, merged.length + 'Merged');
  assert.equal(nodes.stats.children[2].textContent, upstream.length + 'Upstream PRs');
  assert.equal(nodes.stats.children[3].textContent, repos.size + 'Repositories');
  assert.equal(nodes['upstream-merged'].textContent, String(upstream.filter(pr => pr.state === 'merged').length));
  assert.equal(nodes.features.children.length, content.features.length);
  assert.equal(nodes.list.children.length, repos.size);
  assert(nodes.list.children.every(el => el.tag === 'details' && !el.open && el.attributes.name === 'pr-repos'));
  assert(nodes.list.children[0].textContent.startsWith('Dingo'));
});

test('map selection resets filters, searches and opens the selected repository', () => {
  const {nodes, data, content} = loadSite();
  nodes.scope.value = 'all';
  nodes.scope.fire('change');
  assert.equal(nodes.result.textContent, data.items.length + ' matching pull requests');
  nodes.search.value = 'missing-result-xyz';
  nodes.search.fire('input');
  assert.equal(nodes.result.textContent, '0 matching pull requests');
  assert.equal(nodes.list.children[0].textContent, 'No matching PRs.');
  const mapIndex = content.map.findIndex(card => card.repo === 'input-output-hk/ouroboros-leios');
  nodes.map.children[mapIndex].fire('click');
  const rows = data.items.filter(pr => pr.scope === 'leios' && pr.repo === 'input-output-hk/ouroboros-leios');
  assert.equal(nodes.repo.value, 'input-output-hk/ouroboros-leios');
  assert.equal(nodes.search.value, '');
  assert.equal(nodes.scope.value, 'leios');
  assert.equal(nodes.result.textContent, rows.length + ' matching pull requests');
  assert.equal(nodes.list.children.length, 1);
  assert(nodes.list.children[0].open);
  assert(nodes.pulls.scrolled);
});
