import { objects, type Binding } from "@ramdb/runtime";
import { blankShift, decide, parse } from "./shift.js";
import page from "./index.html";

function json(status: number, body: object) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export default {
  async fetch(request: Request, env: { STORE: Binding }) {
    const path = new URL(request.url).pathname;
    if (path === "/" || /^\/s\/[a-z0-9-]{1,34}$/.test(path))
      return new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    if (path === "/health") return Response.json(true);
    const match = /^\/api\/([a-z0-9-]{1,34})(?:\/(create|join|cancel))?$/.exec(path);
    if (!match) return json(404, { error: "Unknown route." });
    const [, slug, action] = match;
    if (request.method !== (action ? "POST" : "GET"))
      return json(405, { error: "Wrong method." });

    const id = "shift-" + slug;
    const shifts = objects(env.STORE, blankShift);
    try {
      if (!action) {
        const shift = await shifts.read(id);
        return shift.title ? json(200, { shift }) : json(404, { error: "Shift not found." });
      }
      const input = await request.json().catch(() => null);
      const command = parse(action, input);
      if (!command) return json(400, { error: "Check your entry and try again." });
      const { status, ...reply } = await shifts.update(id, shift => decide(shift, command));
      return json(status, reply);
    } catch {
      return json(503, { error: "Couldn't confirm the result. Check the roster before trying again." });
    }
  },
};
