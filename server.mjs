import http from "node:http";
import { Readable } from "node:stream";

const PORT = Number(process.env.PORT || 8080);

// هيدرات هوية العميل — تُحذف قبل الخروج إلى الهدف.
const DROP = new Set([
  "host",
  "connection",
  "keep-alive",
  "proxy-connection",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "cf-connecting-ip",
  "cf-pseudo-ipv4",
  "x-forwarded-for",
  "x-real-ip",
  "forwarded",
  "true-client-ip",
  "x-client-ip",
  "x-originating-ip",
  "x-remote-ip",
  "client-ip",
  // يضيفها وسيط Railway (قبل الـ handler)
  "x-railway-edge",
  "x-railway-request-id",
  "x-request-start",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-forwarded-port",
  "x-forwarded-ssl",
  "via",
]);

// هيدرات رد يجب عدم تمريرها كما هي (Node يفكّ الضغط تلقائيًا).
const DROP_RES = new Set(["content-encoding", "content-length", "transfer-encoding"]);

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, "http://local");

    let target = u.searchParams.get("url");
    if (!target) {
      const raw = u.pathname.slice(1) + (u.search || "");
      if (/^https?:\/\//i.test(raw)) target = raw;
    }
    if (!target) {
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
      res.end("usage: /?url=https://example.com/path\n");
      return;
    }

    let tu;
    try {
      tu = new URL(target);
    } catch {
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
      res.end("bad url\n");
      return;
    }
    if (tu.protocol !== "http:" && tu.protocol !== "https:") {
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
      res.end("only http/https\n");
      return;
    }

    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (DROP.has(k) || v == null) continue;
      if (Array.isArray(v)) for (const x of v) headers.append(k, x);
      else headers.set(k, v);
    }

    const init = { method: req.method, headers, redirect: "follow" };
    if (req.method !== "GET" && req.method !== "HEAD") {
      init.body = Readable.toWeb(req);
      init.duplex = "half";
    }

    const r = await fetch(tu, init);

    const out = {};
    for (const [k, v] of r.headers) {
      if (DROP_RES.has(k)) continue;
      out[k] = v;
    }
    out["x-proxied-via"] = "railway-node";

    res.writeHead(r.status, out);
    if (!r.body || r.status === 204 || r.status === 304) {
      res.end();
      return;
    }
    Readable.fromWeb(r.body).pipe(res);
  } catch (e) {
    if (!res.headersSent) {
      res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    }
    res.end("FETCH-FAIL: " + ((e && e.message) || e) + "\n");
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[fetch-proxy] listening on 0.0.0.0:${PORT}`);
});
