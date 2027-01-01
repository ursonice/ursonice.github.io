// Notion integration webhook. Never log request data, signatures or credentials.
const syncEvents = new Set([
  "page.created", "page.deleted", "page.undeleted", "page.moved",
  "page.content_updated", "page.properties_updated", "data_source.content_updated",
]);
const githubDispatch = "https://api.github.com/repos/ursonice/ursonice.github.io/dispatches";

async function authentic(body, signature, secret) {
  if (!/^sha256=[0-9a-f]{64}$/i.test(signature)) return false;
  const mac = Uint8Array.from(signature.slice(7).match(/../g), pair => parseInt(pair, 16));
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]
  );
  return crypto.subtle.verify("HMAC", key, mac, body);
}

export async function relay(request, env) {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const secret = env.NOTION_VERIFICATION_TOKEN;
  const signature = request.headers.get("X-Notion-Signature") || "";
  if (secret && !signature) return new Response(null, { status: 401 });
  const limit = secret ? 524288 : 4096;
  if (Number(request.headers.get("Content-Length")) > limit) return new Response(null, { status: 413 });
  const body = await request.arrayBuffer();
  if (body.byteLength > limit) return new Response(null, { status: 413 });
  if (secret && !await authentic(body, signature, secret)) return new Response(null, { status: 401 });

  let event;
  try {
    event = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return new Response(null, { status: 400 });
  }

  // Only a single challenge may be stored while explicitly armed in D1.
  // Never trust it as a signing secret until verified in the Notion console.
  if (!secret) {
    const token = event?.verification_token;
    if (typeof token !== "string" || token.length < 16 || token.length > 256 || !env.DB) {
      return new Response(null, { status: 503 });
    }
    const { meta } = await env.DB.prepare(
      "UPDATE notion_setup SET token=? WHERE id=1 AND token IS NULL AND expires_at>unixepoch()"
    ).bind(token).run();
    return new Response(null, { status: meta.changes === 1 ? 200 : 403 });
  }

  if (!syncEvents.has(event?.type)) return new Response("ignored");
  if (!env.GITHUB_TOKEN) return new Response(null, { status: 503 });
  // Acknowledge only after GitHub accepts the event. On failure Notion retries.
  try {
    const result = await fetch(githubDispatch, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(4000),
      headers: {
        Authorization: "Bearer " + env.GITHUB_TOKEN,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2026-03-10",
        "User-Agent": "notion-github-relay",
      },
      body: JSON.stringify({ event_type: "notion-sync" }),
    });
    if (result.status === 204) return new Response("dispatched");
    console.error("GitHub dispatch rejected", result.status);
  } catch {
    console.error("GitHub dispatch unavailable");
  }
  return new Response(null, { status: 503 });
}

const site = "https://ursonice.github.io";
const viewHeaders = {
  "Access-Control-Allow-Origin": site,
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Cache-Control": "no-store",
};

async function views(request, url, db) {
  const respond = (data, status=200) => Response.json(data, { status, headers: viewHeaders });
  if (request.method === "OPTIONS") return new Response(null, {status:204, headers:viewHeaders});
  if (request.method !== "GET") return respond({error:"method"},405);
  const slug = (url.searchParams.get("slug") || "").normalize("NFC");
  if (slug.length > 200 || !/^[\p{Letter}\p{Number}-]+$/u.test(slug)) return respond({error:"invalid slug"},400);
  const hit = url.searchParams.get("hit")==="1";
  if (hit && request.headers.get("Origin") !== site) return respond({error:"origin"},403);
  const sql = hit
    ? "INSERT INTO views(slug,hits) VALUES(?,1) ON CONFLICT(slug) DO UPDATE SET hits=hits+1 RETURNING legacy+hits AS count"
    : "SELECT legacy+hits AS count FROM views WHERE slug=?";
  const row = await db.prepare(sql).bind(slug).first();
  return respond({slug, count:row?.count ?? 0});
}

export default {
  async fetch(request,env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/notion") return await relay(request,env);
      if (url.pathname === "/views") return await views(request,url,env.DB);
      if (url.pathname === "/health" && request.method === "GET") {
        await env.DB.prepare("SELECT slug FROM views LIMIT 1").first();
        return Response.json({ok:true}, {headers:{"Cache-Control":"no-store"}});
      }
      return new Response(null,{status:404});
    } catch {
      console.error("Blog service unavailable");
      return new Response(null,{status:503});
    }
  }
};
