const SVG_FILES = {
  "/hero-dark.svg": "hero-dark.svg",
  "/hero-light.svg": "hero-light.svg",
};

const UPSTREAM_BASE =
  "https://raw.githubusercontent.com/a-ldnstntng/a-ldnstntng/main/assets";

/**
 * Replace the static visitor badge count and pill width inside an SVG string.
 */
export function injectVisitorCount(svg, count) {
  if (count === null || count === undefined) {
    return svg;
  }
  const label = `${count.toLocaleString("en-US")} ${count === 1 ? "visitor" : "visitors"}`;
  const bgW = 23 + Math.ceil(label.length * 6.4);
  return svg
    .replace(
      /(<rect id="stat-visitors-bg"[^>]*?\swidth=")[^"]*(")/,
      (_, a, b) => `${a}${bgW}${b}`,
    )
    .replace(
      /(<text id="stat-visitors"[^>]*>)[^<]*(<\/text>)/,
      (_, a, b) => `${a}${label}${b}`,
    );
}

async function readCount(db) {
  const row = await db
    .prepare("SELECT count FROM counters WHERE key = 'profile'")
    .first();
  return row ? Number(row.count) : 0;
}

async function incrementCount(db) {
  const row = await db
    .prepare(
      "INSERT INTO counters (key, count) VALUES ('profile', 1) ON CONFLICT(key) DO UPDATE SET count = count + 1 RETURNING count",
    )
    .first();
  return Number(row.count);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/count" && request.method === "GET") {
      let visitors = 0;
      try {
        visitors = await readCount(env.DB);
      } catch {
        visitors = 0;
      }
      return new Response(JSON.stringify({ visitors }), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    const filename = SVG_FILES[url.pathname];
    if (!filename) {
      return new Response("Not Found", { status: 404 });
    }

    if (request.method === "HEAD") {
      return new Response(null, {
        status: 200,
        headers: {
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0",
        },
      });
    }

    if (request.method !== "GET") {
      return new Response("Method Not Allowed", { status: 405 });
    }

    let count = null;
    try {
      const isPreview = url.searchParams.get("preview") === "1";
      count = isPreview ? await readCount(env.DB) : await incrementCount(env.DB);
    } catch {
      count = null;
    }

    const upstream = await fetch(`${UPSTREAM_BASE}/${filename}`, {
      cf: { cacheTtl: 60, cacheEverything: true },
    });
    if (!upstream.ok) {
      return new Response("Upstream SVG unavailable", { status: 502 });
    }

    const rawSvg = await upstream.text();
    const body = injectVisitorCount(rawSvg, count);

    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0",
        Pragma: "no-cache",
        Expires: "0",
        ETag: `"v-${count ?? "fallback"}-${filename}"`,
      },
    });
  },
};
