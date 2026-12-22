import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const [mode, id = randomUUID().replaceAll("-", "").slice(0, 12), winner] = process.argv.slice(2);
const root = "http://127.0.0.1:" + (process.env.PORT || 55817);
assert.match(id, /^[a-z0-9-]{1,28}$/);
const second = id + "-other";

async function call(slug, action = "", body) {
  const path = "/api/" + slug + (action ? "/" + action : "");
  const response = await fetch(
    root + path,
    action
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const data = await response.json();
  console.log(response.status, path, JSON.stringify(data));
  return { status: response.status, ...data };
}

async function check(slug, title, limit, names) {
  const result = await call(slug);
  assert.equal(result.status, 200);
  assert.deepEqual(result.shift, { title, limit, names });
}

const main = (names) => check(id, "Park · 9 AM", 2, names);
const side = (names) => check(second, "Drive", 1, names);
const join = (name) => call(id, "join", { name });
const cancel = (name) => call(id, "cancel", { name });
for (const path of ["/", "/s/" + id]) {
  const page = await (await fetch(root + path)).text();
  assert.match(page, /Pitch In/);
  new Function(page.split("<script>")[1].split("</script>")[0]);
}

// An unpaired surrogate must be rejected at the edge on both runtimes.
assert.equal((await join("\ud800")).status, 400);

if (mode === "seed") {
  assert.equal((await call(id)).status, 404);
  assert.equal((await call(id, "create", { title: "Invalid", limit: 0 })).status, 400);
  assert.equal((await call(id, "create", { title: "Park · 9 AM", limit: 2 })).status, 201);
  assert.equal((await call(id, "create", { title: "Replace", limit: 5 })).status, 409);
  assert.equal((await call(second, "create", { title: "Drive", limit: 1 })).status, 201);
  assert.equal((await join("  ")).status, 400);
  assert.equal((await join("Rae")).status, 200);
  assert.equal((await join(" raE  ")).status, 200);
  await main(["Rae"]);
  await side([]);
  const attempts = await Promise.all(["Sam", "Lee"].map(join));
  assert.deepEqual(attempts.map((a) => a.status).sort(), [200, 409]);
  const name = attempts[0].status === 200 ? "Sam" : "Lee";
  assert.equal((await join(name)).status, 200);
  await main(["Rae", name]);
  assert.equal((await call(second, "join", { name: "Rae" })).status, 200);
  await side(["Rae"]);
  assert.equal((await cancel("Rae")).status, 200);
  assert.equal((await cancel("Rae")).status, 200);
  await main([name]);
  await side(["Rae"]);
  assert.equal((await join("Jo")).status, 200);
  await main([name, "Jo"]);
  console.log("PASS. Recheck with node trial.mjs verify", id, name);
} else {
  assert.ok(["verify", "change", "changed"].includes(mode));
  assert.ok(["Sam", "Lee"].includes(winner));
  await main([winner, mode === "changed" ? "Ari" : "Jo"]);
  await side(["Rae"]);
  if (mode === "change") {
    assert.equal((await cancel("Jo")).status, 200);
    assert.equal((await join("Ari")).status, 200);
    await main([winner, "Ari"]);
    await side(["Rae"]);
  }
  console.log("PASS", mode, root, id);
}
