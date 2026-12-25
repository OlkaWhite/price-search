import test from "node:test";
import assert from "node:assert/strict";
import { getPrimaryAnalysisIndices, loadPageAnalysis } from "../lib/searchAnalysis.mjs";

const deferred = () => {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
};
const row = (id, pn, price_byn) => ({ id, pn, price_byn });
const indices = data => [...getPrimaryAnalysisIndices(data)];

test("page remains usable while analytics is pending and only returned winner IDs get buttons", async () => {
  const page = [row(1, "ABC", 10), row(2, "ABC", 20), row(3, "XYZ", 0)];
  let rows = page;
  const pending = deferred();
  const controller = new AbortController();
  const run = loadPageAnalysis({
    rows: page, signal: controller.signal,
    lookup: (ids, signal) => {
      assert.deepEqual(ids, ["1", "2", "3"]);
      assert.equal(signal, controller.signal);
      return pending.promise;
    },
    updateRows: update => { rows = update(rows); },
    onError: assert.fail
  });
  assert.equal(rows, page);
  assert.deepEqual(indices(rows), []);
  pending.resolve({ data: [1], error: null });
  await run;
  assert.deepEqual(indices(rows), [0]);
  assert.equal(rows[1], page[1]);
  assert.equal(rows[2], page[2]);
});

test("cancelled search cannot annotate a new search with the same offer ID", async () => {
  const old = [row(1, "ABC", 10)];
  const replacement = [row(1, "ABC", 20)];
  const pending = deferred();
  let rows = old;
  const controller = new AbortController();
  const run = loadPageAnalysis({
    rows: old, signal: controller.signal, lookup: () => pending.promise,
    updateRows: update => { rows = update(rows); }, onError: assert.fail
  });
  controller.abort();
  rows = replacement;
  pending.resolve({ data: [1] });
  await run;
  assert.equal(rows, replacement);
  assert.deepEqual(indices(rows), []);
});

test("an already queued React updater becomes a no-op after cancellation", async () => {
  const page = [row(1, "ABC", 10)];
  const controller = new AbortController();
  let update;
  await loadPageAnalysis({
    rows: page, signal: controller.signal, lookup: async () => ({ data: [1] }),
    updateRows: fn => { update = fn; }, onError: assert.fail
  });
  controller.abort();
  assert.equal(update(page), page);
});

test("out of order page responses do not replace rows and retain one button per P/N", async () => {
  const first = [row(1, "ABC", 20), row(2, "XYZ", 30)];
  const second = [row(3, " abc ", 10), row(4, "DEF", 40)];
  let rows = first;
  const controller = new AbortController();
  const a = deferred(), b = deferred();
  const run = (page, pending) => loadPageAnalysis({
    rows: page, signal: controller.signal, lookup: () => pending.promise,
    updateRows: update => { rows = update(rows); }, onError: assert.fail
  });
  const ra = run(first, a);
  rows = [...rows, ...second];
  const rb = run(second, b);
  b.resolve({ data: ["3", "4"] });
  await rb;
  a.resolve({ data: ["1", "2"] });
  await ra;
  assert.deepEqual(rows.map(r => r.id), [1, 2, 3, 4]);
  assert.deepEqual(indices(rows).sort((a,b) => a-b), [1, 2, 3]);
});

test("analytics error leaves visible products unchanged; cancelled failures stay quiet", async () => {
  const page = [row(1, "ABC", 10)];
  let rows = page;
  const controller = new AbortController();
  const errors = [];
  const fail = new Error("offline");
  await loadPageAnalysis({
    rows: page, signal: controller.signal, lookup: async () => ({ error: fail }),
    updateRows: update => { rows = update(rows); }, onError: error => errors.push(error)
  });
  assert.equal(rows, page);
  assert.deepEqual(errors, [fail]);

  const pending = deferred();
  const run = loadPageAnalysis({
    rows: page, signal: controller.signal, lookup: () => pending.promise,
    updateRows: assert.fail, onError: assert.fail
  });
  controller.abort();
  pending.resolve({ error: fail });
  await run;
});
