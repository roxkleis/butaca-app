const LEGACY_DEPLOYMENT = "https://4139e6e9.butaca-personal.pages.dev";

const PLATFORM_TREND_TTL = 43200;
const STREAMING_PLATFORMS = Object.freeze({
  netflix: { label: "Netflix", names: ["netflix"] },
  disney: { label: "Disney+", names: ["disney plus", "disney+"] },
  max: { label: "HBO Max", names: ["hbo max", "max"] },
  prime: { label: "Prime Video", names: ["amazon prime video", "prime video"] },
  paramount: { label: "Paramount+", names: ["paramount plus", "paramount plus premium", "paramount plus essential", "paramount+"] },
});

const justWatchPackages = { netflix: "nfx", disney: "dnp", max: "mxx", prime: "prv", paramount: "pmp" };

async function justWatchRanking(slug, type) {
  const movie = type === "movie";
  const objectType = movie ? "MOVIE" : "SHOW";
  const nodeType = movie ? "Movie" : "Show";
  const query = `{ popularTitles(country: AR, first: 16, sortBy: POPULAR,
    filter: {packages: ["${justWatchPackages[slug]}"], objectTypes: [${objectType}], monetizationTypes: [FLATRATE]}) {
    edges { node { ... on ${nodeType} { content(country: AR, language: es) { title posterUrl externalIds { tmdbId } } } } }
  } }`;
  const response = await fetch("https://apis.justwatch.com/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query }), signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("JustWatch no disponible");
  const payload = await response.json();
  const results = [];
  for (const edge of payload.data?.popularTitles?.edges || []) {
    const content = edge.node?.content;
    const id = Number(content?.externalIds?.tmdbId);
    if (!Number.isSafeInteger(id) || id <= 0 || !content.title || !content.posterUrl?.startsWith("/poster/")) continue;
    const path = content.posterUrl.replace("{profile}", "s332").replace("{format}", "jpg");
    results.push({ id, [movie ? "title" : "name"]: content.title, poster_url: "https://images.justwatch.com" + path });
    if (results.length === 10) break;
  }
  if (!results.length) throw new Error("Ranking vacío");
  return { provider: slug, type, region: "AR", basis: "justwatch_popularity", results, as_of: new Date().toISOString().slice(0, 10) };
}

const SOURCE_URLS = {
  viki: "https://www.viki.com/v2/api/categories?page=1&per_page=20&direction=desc&licensed=true&sort=views_recent&with_paging=true",
  iqiyiMovie: "https://www.iq.com/wiki/es_mx/ranking?channel=1&sort=11",
  iqiyiSeries: "https://www.iq.com/top10?lang=en_us",
};

function globalRankingSource(provider, type) {
  if (provider === "viki") return SOURCE_URLS.viki + "&type=" + (type === "movie" ? "film" : "series");
  return type === "movie" ? SOURCE_URLS.iqiyiMovie : SOURCE_URLS.iqiyiSeries;
}

function parseGlobalRanking(provider, type, content) {
  let titles;
  if (provider === "viki") {
    titles = JSON.parse(content).data?.response?.map(({ options }) => ({
      title: options?.ui?.thumbnail?.text,
      poster: options?.ui?.thumbnail?.images?.["2:3"],
      url: options?.data?.path,
    }));
  } else if (type === "movie") {
    const structured = [...content.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)];
    const collection = structured.map((entry) => JSON.parse(entry[1])).find((entry) => entry.mainEntity?.itemListElement);
    titles = collection?.mainEntity.itemListElement.map(({ item }) => ({
      title: item.name, poster: item.image, url: item.url, year: item.datePublished,
    }));
  } else {
    const payload = content.match(/<script[^>]+id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s);
    const state = JSON.parse(payload?.[1] || "{}").props?.initialState;
    titles = state?.top10?.top10List?.map(({ epg }) => ({
      title: epg.name,
      poster: epg.verticalCleanImage?.imageUrl || epg.posterPic,
      url: epg.albumLocSuffix && "https://www.iq.com/album/" + epg.albumLocSuffix,
      year: String(epg.publishTime || "").slice(0, 4),
    }));
  }

  const results = (titles || []).filter(({ title, poster, url }) => title && poster && url)
    .slice(0, 10).map(({ title, poster, url, year }) => ({
      [type === "movie" ? "title" : "name"]: title,
      poster_url: poster.replace(/^http:/, "https:"),
      source_url: url,
      year,
    }));
  if (!results.length) throw new Error("Ranking vacío");
  return { provider, type, basis: provider + "_popularity", source_scope: "international",
    results, as_of: new Date().toISOString().slice(0, 10) };
}

async function tmdbRequest(path, token) {
  const credential = String(token).trim().replace(/^Bearer\s+/i, "");
  const url = "https://api.themoviedb.org/3" + path;
  const headers = { Accept: "application/json" };
  const usingApiKey = /^[a-f0-9]{32}$/i.test(credential);
  if (!usingApiKey) headers.Authorization = "Bearer " + credential;
  const response = await fetch(usingApiKey ? url + "&api_key=" + credential : url, {
    headers,
    signal: AbortSignal.timeout(9000),
    redirect: "error",
  });
  if (!response.ok) {
    const error = new Error("TMDB no está disponible.");
    error.status = response.status;
    throw error;
  }
  return response.json();
}

async function platformTrending(request, url, env, context) {
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });
  const type = url.searchParams.get("type");
  const slug = url.searchParams.get("provider");
  const international = slug === "viki" || slug === "iqiyi";
  if (!["movie", "tv"].includes(type) || (!international && !Object.hasOwn(STREAMING_PLATFORMS, slug || ""))) {
    return json({ error: "Plataforma o tipo de contenido inválido." }, 400);
  }


  const cache = globalThis.caches?.default;
  const cacheKey = new Request(url.origin + "/api/platform-trending?provider=" + slug + "&type=" + type);
  const cached = await cache?.match(cacheKey).catch(() => undefined);
  if (cached) return cached;

  if (international) {
    try {
      const upstream = await fetch(globalRankingSource(slug, type), { signal: AbortSignal.timeout(12000) });
      if (!upstream.ok) throw new Error("Ranking no disponible");
      const response = json(parseGlobalRanking(slug, type, await upstream.text()), 200,
        "public, max-age=0, s-maxage=" + PLATFORM_TREND_TTL);
      if (cache && context?.waitUntil) context.waitUntil(cache.put(cacheKey, response.clone()).catch(() => {}));
      return response;
    } catch {
      return json({ error: "Ranking temporalmente no disponible." }, 502);
    }
  }

  try {
    if (!env.TMDB_READ_TOKEN) throw new Error("Sin configuración");
    const platform = STREAMING_PLATFORMS[slug];
    const available = await tmdbRequest("/watch/providers/" + type + "?watch_region=AR&language=es-AR", env.TMDB_READ_TOKEN);
    const matches = (available.results || []).filter(item =>
      platform.names.includes(String(item.provider_name || "").trim().toLowerCase()));
    const ids = [...new Set(matches.map(item => item.provider_id).filter(Number.isSafeInteger))];
    let results = [];
    if (ids.length) {
      const params = new URLSearchParams({
        language: "es-AR",
        watch_region: "AR",
        with_watch_providers: ids.join("|"),
        with_watch_monetization_types: "flatrate",
        sort_by: "popularity.desc",
        page: "1",
      });
      const discovered = await tmdbRequest("/discover/" + type + "?" + params, env.TMDB_READ_TOKEN);
      results = (discovered.results || [])
        .filter(item => Number.isSafeInteger(item.id) && (type === "tv" ? item.name : item.title))
        .slice(0, 10)
        .map(item => ({
          id: item.id,
          title: item.title || "",
          name: item.name || "",
          poster_path: item.poster_path || null,
          original_title: item.original_title || "",
          original_name: item.original_name || "",
          release_date: item.release_date || "",
          first_air_date: item.first_air_date || "",
          vote_average: item.vote_average,
        }));
    }
    if (!results.length) throw new Error("Ranking vacío");
    const response = json({
      provider: slug,
      provider_name: platform.label,
      logo_path: matches.find(item => item.logo_path)?.logo_path || null,
      type,
      region: "AR",
      basis: "tmdb_popularity",
      results,
    }, 200, "public, max-age=0, s-maxage=" + PLATFORM_TREND_TTL);
    if (cache && context?.waitUntil) context.waitUntil(cache.put(cacheKey, response.clone()).catch(() => {}));
    return response;
  } catch (error) {
    try {
      const ranking = await justWatchRanking(slug, type);
      const response = json(ranking, 200, "public, max-age=0, s-maxage=" + PLATFORM_TREND_TTL);
      if (cache && context?.waitUntil) context.waitUntil(cache.put(cacheKey, response.clone()).catch(() => {}));
      return response;
    } catch {
      return json({ error: "Ranking temporalmente no disponible." }, 502);
    }
  }
}

const IMDB_PATH = "/api/episode-ratings";
const IMDB_ROUTE = /^\/api\/episode-ratings\/(tt[0-9]{7,12})(?:\/([1-9][0-9]{0,3}))?$/;
const IMDB_ID = /^tt[0-9]{7,12}$/;
const RATING_TTL = 900;

function json(data, status = 200, cacheControl = "no-store") {
  return Response.json(data, { status, headers: { "Cache-Control": cacheControl } });
}

export function normalizeEpisodes(rows) {
  const episodes = new Map();
  for (const row of rows) {
    const number = Number(row.number);
    if (!/^[0-9]+$/.test(String(row.number)) || !Number.isSafeInteger(number) || number < 1 ||
        !IMDB_ID.test(row.imdbId ?? "")) continue;

    const previous = episodes.get(number);
    if (previous && previous.imdbId !== row.imdbId) {
      episodes.set(number, { number, imdbId: null, title: "", rating: null });
      continue;
    }

    const score = Number(row.rating);
    const rating = /^[0-9]+(?:\.[0-9]+)?$/.test(String(row.rating)) && score >= 1 && score <= 10
      ? Math.round(score * 10) / 10
      : null;
    episodes.set(number, { number, imdbId: row.imdbId, title: row.title ?? "", rating });
  }
  return [...episodes.values()].sort((a, b) => a.number - b.number);
}

async function omdbRatings(apiKey, imdbId, season) {
  const url = new URL("https://www.omdbapi.com/");
  url.searchParams.set("apikey", apiKey);
  url.searchParams.set("i", imdbId);
  if (season) url.searchParams.set("Season", String(season));
  else url.searchParams.set("type", "series");

  const response = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: "manual" });
  if (!response.ok) throw new Error("OMDb no está disponible.");
  const data = await response.json();

  if (data.Response === "False" && /^(?:movie|series|series or episode) not found[!.]?$/i.test(data.Error)) {
    return season ? { episodes: [] } : { seasons: [] };
  }
  if (data.Response !== "True") throw new Error("Respuesta inválida de OMDb.");

  if (season) {
    if (Number(data.Season) !== season || !Array.isArray(data.Episodes)) {
      throw new Error("OMDb devolvió una temporada distinta.");
    }
    const episodes = normalizeEpisodes(data.Episodes.map(episode => ({
      number: episode.Episode,
      imdbId: episode.imdbID,
      title: episode.Title,
      rating: episode.imdbRating,
    })));
    return { episodes };
  }

  if (data.imdbID !== imdbId || data.Type !== "series") throw new Error("OMDb devolvió otro título.");
  const total = Number(data.totalSeasons);
  if (!Number.isInteger(total) || total < 1 || total > 9999) return { seasons: [] };
  return { seasons: Array.from({ length: total }, (_, index) => index + 1) };
}

async function episodeRatings(request, url, env, context) {
  if (request.method !== "GET") {
    return new Response(null, { status: 405, headers: { Allow: "GET" } });
  }
  const match = url.pathname.match(IMDB_ROUTE);
  if (!match) return json({ error: "Identificador de IMDb o temporada inválidos." }, 400);
  const [, imdbId, seasonParam] = match;
  const season = seasonParam ? Number(seasonParam) : null;
  const previewRatings = env.previewRatings;
  if (!previewRatings && !env.OMDB_API_KEY) {
    return json({ error: "Las puntuaciones de IMDb no están configuradas." }, 503);
  }

  const cache = previewRatings ? null : globalThis.caches?.default;
  const cacheKey = new Request(url.origin + url.pathname);
  const cached = await cache?.match(cacheKey).catch(() => undefined);
  if (cached) return cached;

  try {
    const data = previewRatings
      ? await previewRatings(imdbId, season)
      : await omdbRatings(env.OMDB_API_KEY, imdbId, season);
    const ratings = json({ source: "imdb", provider: previewRatings ? "dataset" : "omdb", ...data }, 200,
      previewRatings ? "no-store" : `public, max-age=0, s-maxage=${RATING_TTL}`);
    if (cache) context.waitUntil(cache.put(cacheKey, ratings.clone()).catch(() => {}));
    return ratings;
  } catch {
    return json({ error: "No se pudieron consultar las puntuaciones de IMDb." }, 502);
  }
}

const CINEMA_LISTINGS = "https://encartel.com.ar/";
const CINEMA_RANKING = "https://m.cinesargentinos.com.ar/cartelera/";
const CINEMA_CACHE_SECONDS = 1800;
const argentinaDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });

function cinemaTitleKey(title) {
  return String(title || "").replace(/&amp;/g, "&")
    .replace(/\s*\((?:versión extendida|nuevo)\)/gi, "")
    .normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

async function cinemaSource(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("Fuente de cartelera no disponible");
  return response.text();
}

function cinemaMovies(html) {
  // EnCartel serializa la programación por fecha en la página pública.
  const chunks = [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)];
  const data = chunks.map((chunk) => JSON.parse(chunk[1])).join("");
  const start = data.indexOf('"movies":[');
  if (start === -1) throw new Error("Estructura de cartelera desconocida");
  const arrayStart = start + '"movies":'.length;
  const tokens = data.slice(arrayStart).matchAll(/"(?:[^"\\]|\\.)*"|\[|\]/g);
  let depth = 0;
  for (const { 0: token, index } of tokens) {
    if (token === "[") depth++;
    if (token === "]" && --depth === 0) {
      return JSON.parse(data.slice(arrayStart, arrayStart + index + 1));
    }
  }
  throw new Error("Cartelera incompleta");
}

async function identifyCinemaMovie(listing) {
  const query = new URLSearchParams({ type: "movie", q: listing.title });
  const response = await fetch(LEGACY_DEPLOYMENT + "/api/search?" + query, {
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) return null;
  const search = await response.json();
  if (search.did_you_mean) return null;
  const candidates = (search.results || []).filter((movie) =>
    Number.isSafeInteger(movie.id) && movie.poster_path && movie.title);
  const key = cinemaTitleKey(listing.title);
  const exact = candidates.filter((movie) => [movie.title, movie.original_title]
    .some((name) => cinemaTitleKey(name) === key));
  const release = Date.parse(listing.releaseDate);
  const recent = (exact.length ? exact : candidates).filter((movie) =>
    Math.abs(Date.parse(movie.release_date) - release) <= 366 * 86400000);

  const comparable = exact.length > 1 || candidates.length === 1;
  const movie = exact.length === 1 ? exact[0] : comparable && recent.length === 1 ? recent[0] : null;
  return movie ? { id: movie.id, title: listing.title, original_title: movie.original_title,
    poster_path: movie.poster_path } : null;
}

async function cinemaNow(request, url, context) {
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });
  const date = argentinaDate.format(new Date());
  const key = new Request(url.origin + url.pathname + "?date=" + date);
  const cache = globalThis.caches?.default;
  const cached = await cache?.match(key).catch(() => undefined);
  if (cached) return cached;

  try {
    const [html, ranking] = await Promise.all([
      cinemaSource(CINEMA_LISTINGS),
      cinemaSource(CINEMA_RANKING).catch(() => ""),
    ]);
    const top = ranking.split("Películas más vistas de la semana")[1] || "";
    const positions = new Map([...top.matchAll(/<h3 class="movie-item__title">([^<]+)<\/h3>/g)]
      .map((match, index) => [cinemaTitleKey(match[1]), index]));
    const scheduled = cinemaMovies(html).filter((movie) =>
      movie.title && (!movie.releaseDate || movie.releaseDate <= date) && movie.availability?.[date]?.length);
    scheduled.sort((a, b) => (positions.get(cinemaTitleKey(a.title)) ?? Infinity) -
      (positions.get(cinemaTitleKey(b.title)) ?? Infinity));

    const movies = new Map();
    for (let start = 0; start < Math.min(scheduled.length, 36) && movies.size < 10; start += 6) {
      const batch = await Promise.allSettled(scheduled.slice(start, start + 6).map(identifyCinemaMovie));
      for (const result of batch) {
        const movie = result.status === "fulfilled" && result.value;
        if (movie && !movies.has(movie.id)) movies.set(movie.id, movie);
      }
    }
    if (scheduled.length && !movies.size) throw new Error("No se pudieron identificar las películas");
    const results = [...movies.values()].slice(0, 10);
    const ttl = results.length === 10 ? CINEMA_CACHE_SECONDS : 300;
    const response = json({ date, results }, 200, "public, max-age=0, s-maxage=" + ttl);
    if (cache && context?.waitUntil) context.waitUntil(cache.put(key, response.clone()).catch(() => {}));
    return response;
  } catch {
    return json({ error: "No se pudo actualizar la cartelera." }, 502);
  }
}

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    if (url.pathname === "/api/cinema-now") return cinemaNow(request, url, context);
    if (url.pathname === "/api/platform-trending") return platformTrending(request, url, env, context);
    if (!env.TMDB_READ_TOKEN && (url.pathname === IMDB_PATH || url.pathname.startsWith(IMDB_PATH + "/"))) {
      return episodeRatings(request, url, env, context);
    }
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    if (request.method !== "GET") {
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    }

    try {
      // La versión publicada sigue atendiendo las funciones ya existentes.
      const response = await fetch(LEGACY_DEPLOYMENT + url.pathname + url.search, {
        redirect: "manual",
        signal: AbortSignal.timeout(10000),
      });
      if (response.status >= 300 && response.status < 400) throw new Error("Respuesta redirigida.");
      return response;
    } catch {
      return json({ error: "No se pudo consultar Butaca." }, 502);
    }
  },
};
