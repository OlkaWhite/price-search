import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { STOCK_PATTERN, isAvailable, exactPnPattern, applyQuickFilters, priceForClipboard, EMPTY_FILTERS } from "../lib/searchFilters.mjs";

test("stock semantics agree between PostgreSQL and the visible badge", async () => {
  const cases = [
    ["12",true],["0005",true],["  >50  ",true],["100+",true],["5*",true],["0,5",true],["0.04",true],["есть",true],["В НАЛИЧИИ",true],["in stock",true],[">0",true],["≥ 1",true],
    ["0",false],["0.0",false],["0+",false],[">=0",false],["-12",false],["транзит",false],["в пути",false],["0 шт",false],["нет",false],["Call",false],["*",false],["",false],[null,false],
  ];
  const db = new PGlite();
  try {
    for (const [qty, expected] of cases) {
      const result = await db.query("SELECT coalesce($1::text ~* $2::text,false) AS available", [qty, STOCK_PATTERN]);
      assert.equal(result.rows[0].available, expected, `SQL: ${qty}`);
      assert.equal(isAvailable(qty), expected, `badge: ${qty}`);
    }
  } finally { await db.close(); }
});

test("exact P/N matches complete literal case-insensitively with punctuation", async () => {
  const db = new PGlite();
  try {
    const pattern = exactPnPattern(" AB-12.5+(_)* ");
    for (const [pn, expected] of [["ab-12.5+(_)*",true],[" AB-12.5+(_)* ",true],["AB-12X5+(_)*",false],["AB-12.5+(_)*-extra",false],["xAB-12.5+(_)*",false]]) {
      const result = await db.query("SELECT $1::text ~* $2::text AS matches", [pn, pattern]);
      assert.equal(result.rows[0].matches, expected, pn);
    }
  } finally { await db.close(); }
});

test("filters are passed to PostgREST before pagination, not applied to visible rows", async () => {
  const seen = [];
  const client = createClient("https://example.invalid", "fixture", {
    auth: { persistSession:false, autoRefreshToken:false, detectSessionInUrl:false },
    global: { fetch: async (url, init) => { seen.push(new URL(url)); return new Response("[]", {status:200,headers:{"Content-Type":"application/json"}}); } }
  });
  const filters = {inStock:true,priced:true,exactPn:true};
  await applyQuickFilters(client.from("offers_view").select("id"), filters, "A-12_5").range(50,99);
  await applyQuickFilters(client.from("offers_view").select("brand"), filters, "A-12_5");
  await applyQuickFilters(client.from("offers_view").select("id"), EMPTY_FILTERS, "A-12_5");
  for (const u of seen.slice(0,2)) {
    assert.equal(u.searchParams.get("qty"), "imatch."+STOCK_PATTERN);
    assert.equal(u.searchParams.get("price_byn"), "gt.0");
    assert.equal(u.searchParams.get("pn"), "imatch."+exactPnPattern("A-12_5"));
  }
  assert.equal(seen[0].searchParams.get("offset"),"50");
  assert.equal(seen[0].searchParams.get("limit"),"50");
  assert.equal(seen[2].searchParams.has("qty"),false);
  assert.equal(seen[2].searchParams.has("pn"),false);
});

test("copied price is BYN with decimal comma and no grouping spaces", () => {
  assert.equal(priceForClipboard(1234.5), "1234,50");
  assert.equal(priceForClipboard(null), null);
  assert.equal(priceForClipboard(0), null);
  assert.equal(priceForClipboard(-1), null);
});
