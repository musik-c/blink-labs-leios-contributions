'use strict';

// The generated snapshot is intentionally separate from editorial copy.
const { snapshotDate, items: pullRequests } = window.LEIOS_DATA;
const { projects, map: projectMap, features, summaries } = window.LEIOS_CONTENT;
const upstreamRepo = 'input-output-hk/ouroboros-leios';
const primaryPRs = pullRequests.filter(pr => pr.scope === 'leios');
const byId = new Map(pullRequests.map(pr => [prKey(pr), pr]));
const $ = id => document.getElementById(id);

function prKey(pr) {
  return `${pr.repo}#${pr.number}`;
}

function projectLabel(repo) {
  return projects[repo]?.label || repo.split('/').pop();
}

function projectDescription(repo) {
  return projects[repo]?.description || '';
}

// Use text nodes rather than HTML interpolation for all GitHub-sourced content.
function element(tag, className = '', text = '') {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== '') el.textContent = text;
  return el;
}

function githubLink(url, text, className = '') {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'github.com') {
    throw new Error(`Unexpected GitHub link: ${url}`);
  }
  const link = element('a', className, text);
  link.href = parsed.href;
  return link;
}

function badge(pr) {
  return element('span', `badge ${pr.state}`, pr.state);
}

function renderDates() {
  const date = new Date(snapshotDate + 'T00:00:00Z');
  $('snapshot-long').textContent = date.toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
  });
}

function renderStatistics() {
  const upstream = primaryPRs.filter(pr => pr.repo === upstreamRepo);
  const counts = [
    ['PRs tracked', primaryPRs.length],
    ['Merged', primaryPRs.filter(pr => pr.state === 'merged').length],
    ['Upstream PRs', upstream.length],
    ['Repositories', new Set(primaryPRs.map(pr => pr.repo)).size],
  ];

  $('stats').replaceChildren(...counts.map(([label, count]) => {
    const card = element('div');
    card.append(element('div', 'stat', String(count)), element('span', '', label));
    return card;
  }));
  $('upstream-merged').textContent = upstream.filter(pr => pr.state === 'merged').length;
}

function renderProjectMap() {
  const counts = new Map();
  for (const pr of primaryPRs) counts.set(pr.repo, (counts.get(pr.repo) || 0) + 1);

  $('map').replaceChildren(...projectMap.map(({ repo, role, placement }) => {
    const button = element('button', `mapbox ${placement}`);
    button.type = 'button';
    const title = element('strong');
    title.append(projectLabel(repo) + ' · ', element('b', '', String(counts.get(repo) || 0)));
    button.append(
      element('span', 'arrowlabel', role),
      title,
      element('small', '', projectDescription(repo)),
    );
    button.addEventListener('click', () => showProject(repo));
    return button;
  }));
}

function renderFeatures() {
  const cards = [];
  for (const feature of features) {
    const pr = byId.get(prKey(feature));
    if (!pr) continue;
    const card = element('article', 'feature');
    card.append(
      badge(pr), ' ', element('span', 'muted', projectLabel(pr.repo)),
      element('h3', '', feature.title),
      element('p', '', feature.description),
      githubLink(pr.url, `PR #${pr.number}`),
    );
    if (feature.relatedLink) {
      card.append(' · ', githubLink(feature.relatedLink.url, feature.relatedLink.label));
    }
    cards.push(card);
  }
  $('features').replaceChildren(...cards);
}

function addOption(select, label, value) {
  const option = element('option', '', label);
  option.value = value;
  select.append(option);
}

function populateFilters() {
  const repos = [...new Set(pullRequests.map(pr => pr.repo))].sort();
  const authors = [...new Set(pullRequests.map(pr => pr.author))].sort();
  for (const repo of repos) addOption($('repo'), projectLabel(repo), repo);
  for (const author of authors) addOption($('author'), author, author);
}

function readFilters() {
  return {
    term: $('search').value.toLowerCase().trim(),
    scope: $('scope').value,
    repo: $('repo').value,
    state: $('state').value,
    author: $('author').value,
  };
}

function matches(pr, filters) {
  return (filters.scope === 'all' || pr.scope === filters.scope)
    && (!filters.repo || pr.repo === filters.repo)
    && (!filters.state || pr.state === filters.state)
    && (!filters.author || pr.author === filters.author)
    && (!filters.term || [pr.title, pr.number, pr.repo, pr.author]
      .join(' ').toLowerCase().includes(filters.term));
}

// Keep the core implementation and upstream work first; smaller repos follow by count.
const priority = new Map([
  ['blinklabs-io/dingo', 0],
  ['blinklabs-io/gouroboros', 1],
  [upstreamRepo, 2],
]);
const rank = repo => priority.get(repo) ?? 3;

function groupByRepository(prs) {
  const groups = new Map();
  for (const pr of prs) {
    if (!groups.has(pr.repo)) groups.set(pr.repo, []);
    groups.get(pr.repo).push(pr);
  }
  return [...groups.entries()].sort((a, b) =>
    rank(a[0]) - rank(b[0]) || b[1].length - a[1].length || a[0].localeCompare(b[0]));
}

function renderPR(pr) {
  const row = element('article', 'pr');
  const status = element('div');
  const date = pr.merged || pr.date;
  const time = element('time', '', date);
  time.dateTime = date;
  status.append(badge(pr), time);

  const description = element('div');
  description.append(githubLink(pr.url, `#${pr.number} · ${pr.title}`));
  const summary = summaries[prKey(pr)];
  if (summary) description.append(element('p', '', summary));
  if (pr.scope === 'dijkstra') description.append(element('p', '', 'Dijkstra-related'));

  row.append(status, description, element('div', 'author', '@' + pr.author));
  return row;
}

function renderRepository(repo, prs, open) {
  const details = element('details', 'prgroup');
  // The shared name implements the one-open-at-a-time behavior natively.
  details.setAttribute('name', 'pr-repos');
  details.open = open;

  const summary = element('summary');
  summary.append(
    element('strong', '', projectLabel(repo)),
    element('span', 'repo-count', `${prs.length} ${prs.length === 1 ? 'PR' : 'PRs'}`),
    element('span', 'repo-purpose', projectDescription(repo)),
  );

  const body = element('div', 'prgroup-body');
  body.append(githubLink(`https://github.com/${repo}`, 'View repository', 'link'));
  for (const pr of prs) body.append(renderPR(pr));
  details.append(summary, body);
  return details;
}

function renderPullRequests() {
  const filters = readFilters();
  const filtered = pullRequests.filter(pr => matches(pr, filters));
  $('result').textContent = `${filtered.length} matching pull request${filtered.length === 1 ? '' : 's'}`;
  const groups = groupByRepository(filtered);

  if (!groups.length) {
    $('list').replaceChildren(element('p', '', 'No matching PRs.'));
    return;
  }

  // Expand only an explicitly selected project or an unambiguous filtered result.
  const singleMatch = groups.length === 1 && Boolean(filters.term || filters.state || filters.author || filters.scope === 'dijkstra');
  $('list').replaceChildren(...groups.map(([repo, prs]) =>
    renderRepository(repo, prs, filters.repo === repo || singleMatch)));
}

function showProject(repo) {
  $('repo').value = repo;
  $('scope').value = 'leios';
  for (const id of ['state', 'author', 'search']) $(id).value = '';
  renderPullRequests();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  $('pulls').scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
}

renderDates();
renderStatistics();
renderProjectMap();
renderFeatures();
populateFilters();

for (const id of ['search', 'scope', 'repo', 'state', 'author']) {
  $(id).addEventListener(id === 'search' ? 'input' : 'change', renderPullRequests);
}
renderPullRequests();
