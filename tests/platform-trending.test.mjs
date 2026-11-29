import test from "node:test";
import assert from "node:assert/strict";
import worker from "../public/_worker.js";

const endpoint = "https://butaca.test/api/platform-trending";
const env = { TMDB_READ_TOKEN: "fake-test-token" };
const ctx = { waitUntil() {} };

test("filtra proveedores de suscripción en Argentina y limita el ranking a 10", async () => {
  const original = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    const u = new URL(url);
    requests.push(u);
    assert.equal(options.headers.Authorization, "Bearer fake-test-token");
    if (u.pathname.includes("/watch/providers/movie")) {
      assert.equal(u.searchParams.get("watch_region"), "AR");
      return Response.json({ results: [
        { provider_id: 8, provider_name: "Netflix", logo_path: "/netflix.jpg" },
        { provider_id: 175, provider_name: "Netflix Kids", logo_path: "/kids.jpg" }
      ] });
    }
    assert.equal(u.pathname, "/3/discover/movie");
    assert.equal(u.searchParams.get("watch_region"), "AR");
    assert.equal(u.searchParams.get("with_watch_providers"), "8");
    assert.equal(u.searchParams.get("with_watch_monetization_types"), "flatrate");
    assert.equal(u.searchParams.get("sort_by"), "popularity.desc");
    return Response.json({ results: Array.from({ length: 14 }, (_, i) => ({
      id: 100 + i, title: "Película " + i, poster_path: "/poster" + i + ".jpg"
    })) });
  };
  try {
    const response = await worker.fetch(new Request(endpoint + "?provider=netflix&type=movie"), env, ctx);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.results.length, 10);
    assert.equal(data.results[0].title, "Película 0");
    assert.equal(data.logo_path, "/netflix.jpg");
    assert.equal(data.region, "AR");
    assert.equal(data.basis, "tmdb_popularity");
    assert.match(response.headers.get("Cache-Control"), /s-maxage=43200/);
    assert.equal(requests.length, 2);
  } finally {
    globalThis.fetch = original;
  }
});

test("Paramount+ combina variantes de suscripción sin mezclar otros canales", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async url => {
    const u = new URL(url);
    if (u.pathname.includes("/watch/providers/tv")) return Response.json({ results: [
      { provider_id: 2303, provider_name: "Paramount Plus Premium" },
      { provider_id: 2616, provider_name: "Paramount Plus Essential" },
      { provider_id: 6000, provider_name: "Paramount+ Amazon Channel" }
    ] });
    assert.equal(u.searchParams.get("with_watch_providers"), "2303|2616");
    assert.equal(u.pathname, "/3/discover/tv");
    return Response.json({ results: [{ id: 101, name: "Serie", poster_path: "/serie.jpg" }] });
  };
  try {
    const response = await worker.fetch(new Request(endpoint + "?provider=paramount&type=tv"), env, ctx);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).results[0].name, "Serie");
  } finally { globalThis.fetch = original; }
});

test("rechaza filtros no permitidos y no expone secretos", async t => {
  for (const query of ["provider=no-existe&type=movie", "provider=netflix&type=invalid"]) {
    const response = await worker.fetch(new Request(endpoint + "?" + query), env, ctx);
    assert.equal(response.status, 400);
  }
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://apis.justwatch.com/graphql");
    assert.equal(init.headers.Authorization, undefined);
    return Response.json({ data: { popularTitles: { edges: [{ node: { content: {
      title: "Ejemplo", externalIds: { tmdbId: "42" }, posterUrl: "/poster/1/{profile}/ejemplo.{format}"
    } } }] } } });
  });
  const missing = await worker.fetch(new Request(endpoint + "?provider=netflix&type=movie"), {}, ctx);
  assert.equal(missing.status, 200);
  assert.equal((await missing.json()).results[0].id, 42);
  const method = await worker.fetch(new Request(endpoint + "?provider=netflix&type=movie", { method: "POST" }), env, ctx);
  assert.equal(method.status, 405);
});
