import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import worker, { relay } from "./worker.mjs";

const env = { GITHUB_TOKEN: "test-only", NOTION_VERIFICATION_TOKEN: "test-verify-secret" };
const payload = '{ "type": "page.content_updated" }\n';
function signed(body) {
  return "sha256=" + createHmac("sha256", env.NOTION_VERIFICATION_TOKEN).update(body).digest("hex");
}
function post(body = payload, sig = signed(body)) {
  return new Request("https://example.test/notion", {
    method: "POST", headers: { "X-Notion-Signature": sig }, body
  });
}

test("Dispatch only signed events, without the original body or token", async t => {
  const send = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 204 }));
  assert.equal((await relay(new Request("https://example.test/notion"), env)).status, 405);
  for (const sig of ["", "sha256=oops", signed(payload.trim()), signed("different")]) {
    assert.equal((await relay(post(payload, sig), env)).status, 401);
  }
  assert.equal((await relay(post("{"), env)).status, 400);
  assert.equal((await relay(post('{"type":"ignored"}'), env)).status, 200);
  assert.equal((await relay(post(), { NOTION_VERIFICATION_TOKEN: env.NOTION_VERIFICATION_TOKEN })).status, 503);
  assert.equal(send.mock.callCount(), 0);
  assert.equal((await relay(post(), env)).status, 200);
  assert.equal(send.mock.callCount(), 1);
  const [address, init] = send.mock.calls[0].arguments;
  assert.equal(address, "https://api.github.com/repos/ursonice/ursonice.github.io/dispatches");
  assert.equal(init.headers.Authorization, "Bearer test-only");
  assert.equal(init.method, "POST");
  assert.equal(init.body, '{"event_type":"notion-sync"}');
});

test("GitHub outage, timeout or rejected request allows Notion to retry", async t => {
  const log = t.mock.method(console, "error", () => {});
  const send = t.mock.method(globalThis, "fetch", async () => { throw Error("private-details"); });
  assert.equal((await relay(post(), env)).status, 503);
  for (const status of [401, 429, 500]) {
    send.mock.mockImplementation(async () => new Response("private-details", { status }));
    assert.equal((await relay(post(), env)).status, 503);
  }
  assert.equal(send.mock.callCount(), 4);
  assert.doesNotMatch(JSON.stringify(log.mock.calls.map(c => c.arguments)), /private-details|test-only/);
});

test("D1 stores one challenge when armed. No echo, no overwrite, no trust on first use", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
  const setup = { DB: { prepare: sql => ({ bind: token => ({ run: () => ({ meta: db.prepare(sql).run(token) }) }) }) } };
  const challenge = (key = "temporary-value-only") => post(JSON.stringify({ verification_token: key }), "");
  assert.equal((await relay(challenge(), setup)).status, 403);
  db.exec("INSERT INTO notion_setup VALUES (1,unixepoch()-1,NULL)");
  assert.equal((await relay(challenge(), setup)).status, 403);
  db.exec("UPDATE notion_setup SET expires_at=unixepoch()+600");
  const response = await relay(challenge(), setup);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "");
  assert.equal((await relay(challenge("second-value-only"), setup)).status, 403);
  assert.equal(db.prepare("SELECT token FROM notion_setup").get().token, "temporary-value-only");
  assert.equal((await relay(post(), setup)).status, 503);
  assert.equal((await relay(challenge(), env)).status, 401);
});

test("Preserve legacy counts, import twice, reconcile late hits and restrict writes",async t=>{
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
  const DB={prepare:sql=>({bind:(...args)=>({first:()=>db.prepare(sql).get(...args)}),first:()=>db.prepare(sql).get()})};
  const origin="https://ursonice.github.io";
  const request=(url,method="GET",site=origin)=>worker.fetch(new Request("https://example.test"+url,{method,headers:{Origin:site}}),{DB});
  const view="/views?slug="+encodeURIComponent("수학-1".normalize("NFD"));
  const seed=count=>db.prepare("INSERT INTO views(slug,legacy) VALUES(?,?) ON CONFLICT(slug) DO UPDATE SET legacy=max(views.legacy,excluded.legacy)").run("수학-1",count);

  assert.equal((await request("/health")).status,200);
  assert.equal((await request(view+"&hit=1","GET","https://other.invalid")).status,403);
  assert.equal((await request(view,"POST")).status,405);
  assert.equal((await request("/views?slug=../")).status,400);
  assert.equal((await (await request(view)).json()).count,0);
  seed(17);
  const hit=await request(view+"&hit=1");
  assert.equal(hit.headers.get("Access-Control-Allow-Origin"),origin);
  assert.deepEqual(await hit.json(),{slug:"수학-1",count:18});
  for(const count of [17,19,17])seed(count);
  assert.equal((await (await request(view)).json()).count,20);
});
