import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searches, fetchSearch, combine, totals, normalize } from './refresh-data.mjs';

const spec = searches[0];
const fixture = n => ({
  repository_url:'https://api.github.com/repos/blinklabs-io/dingo',
  html_url:`https://github.com/blinklabs-io/dingo/pull/${n}`,
  number:n, title:'Leios update', user:{login:'contributor'},
  state:'closed', created_at:'2026-12-23T00:00:00Z',
  pull_request:{merged_at:'2026-12-24T00:00:00Z'}, draft:false,
});
const response = (n, items) => ({total_count:n,incomplete_results:false,items});

test('paginates and verifies every record', () => {
  const items=Array.from({length:102},(_,i)=>fixture(i+1));
  const rows=fetchSearch(spec,(_,p)=>response(102,items.slice((p-1)*100,p*100)));
  assert.equal(rows.length,102);
  assert.equal(totals(rows).merged,102);
});
test('rejects partial, truncated, changing and duplicate search results', () => {
  assert.throws(()=>fetchSearch(spec,()=>({...response(0,[]),incomplete_results:true})),/Incomplete/);
  assert.throws(()=>fetchSearch(spec,()=>response(1001,[])),/1,000/);
  assert.throws(()=>fetchSearch(spec,()=>response(2,[fixture(1)])),/page length/);
  const hundred=Array.from({length:100},(_,i)=>fixture(i+1));
  assert.throws(()=>fetchSearch(spec,(_,p)=>p===1?response(101,hundred):response(102,[fixture(101),fixture(102)])),/changed/);
  assert.throws(()=>fetchSearch(spec,()=>response(2,[fixture(1),fixture(1)])),/Duplicate/);
});
test('requires expected public search scope and canonical URL', () => {
  assert(searches.every(x=>x.query.includes('is:public')));
  assert.throws(()=>normalize({...fixture(1),repository_url:'https://api.github.com/repos/blinklabs/private',html_url:'https://github.com/blinklabs/private/pull/1'},spec),/Unexpected Blink Labs/);
  assert.throws(()=>normalize({...fixture(1),html_url:'https://example.com'},spec),/Unexpected PR URL/);
});
test('deduplicates title overlap, prefers Leios, reports missing records', () => {
  const a=normalize(fixture(1),spec), b={...a,scope:'dijkstra'};
  assert.deepEqual(combine([[b],[a]],[a]),[a]);
  assert.throws(()=>combine([[a],[{...b,state:'closed'}]],[]),/changed/);
  assert.throws(()=>combine([[]],[a]),/missing/);
});
test('preserves open, draft, closed, and merged states', () => {
  for (const [state,draft,merged,expect] of [['open',true,null,'draft'],['open',false,null,'open'],['closed',false,null,'closed'],['closed',false,'2026-12-24T00:00:00Z','merged']]) {
    const r=normalize({...fixture(1),state,draft,pull_request:{merged_at:merged}},spec);
    assert.equal(r.state,expect);
  }
});
