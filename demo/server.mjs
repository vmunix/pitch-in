import { createServer } from "node:http";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { recovery } from "./recovery.mjs";

// Demo controls only operate on this process's isolated in-memory bucket.
export async function serveDemo(port) {
  const html = readFileSync(new URL("./index.html", import.meta.url));
  const address = "127.0.0.1:" + port;
  let session,
    busy = true,
    failure;
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Frame-Options", "DENY");
    const reply = (code, data) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (req.headers.host !== address) return reply(403, {});
    if (req.method === "GET" && req.url === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(html);
    }
    if (failure) return reply(500, { error: failure });
    if (busy) return reply(409, {});
    const state = session.snapshot();
    if (req.method === "GET" && req.url === "/state") return reply(200, state);
    if (req.method !== "POST" || req.url !== "/step") return reply(404, {});
    if (req.headers.origin !== "http://" + address) return reply(403, {});
    if (req.headers["x-step"] !== String(state.step)) return reply(409, {});
    busy = true;
    try {
      if (state.step === 5) {
        await session.close();
        session = await recovery();
      } else {
        await session.advance();
      }
      reply(200, session.snapshot());
    } catch (e) {
      console.error(e);
      failure = "Demo stopped. Restart npm run demo to begin with a clean bucket.";
      reply(500, { error: failure });
      await session.close();
    } finally {
      busy = false;
    }
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  try {
    session = await recovery();
    busy = false;
    console.log("Pitch In recovery demo   http://" + address + "   using a temporary local bucket");
  } catch (e) {
    server.close();
    throw e;
  }
}
