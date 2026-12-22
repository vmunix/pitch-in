import assert from "node:assert/strict";
import { admin, available, start } from "../.runtime/tools/hosts.mjs";
import { bucket } from "../.runtime/demo/bucket.mjs";

export async function recovery() {
  const store = await bucket();
  const { env } = store;
  let current;
  let shift;
  let position;
  const events = [];
  const status = () => admin(env, "position");
  const snapshot = () => ({
    step: events.length - 1,
    host: current?.kind ?? null,
    shift,
    position,
    events: [...events],
  });
  async function request(path = "", body) {
    const r = await fetch(
      current.url + "/api/garden" + path,
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : undefined,
    );
    if (!r.ok) throw Error("Roster request failed (HTTP " + r.status + ").");
    return (await r.json()).shift;
  }
  async function claim(kind) {
    current = await start(kind, await available(), env, position);
    const [epoch, lsn] = position.split(":");
    position = await status();
    assert.equal(position, BigInt(epoch) + 1n + ":" + lsn);
    if (shift) assert.deepEqual(await request(), shift);
  }
  async function join(name) {
    const expected = [...shift.names, name];
    const changed = await request("/join", { name });
    assert.deepEqual(changed.names, expected);
    shift = await request();
    assert.deepEqual(shift, changed);
    position = await status();
  }
  async function close() {
    await current?.stop();
    store.close();
  }
  try {
    position = await admin(env, "init", "empty");
    assert.equal(position, "0:0");
    await claim("worker");
    shift = await request("/create", { title: "Community garden", limit: 4 });
    await join("Mira");
    events.push("The Worker created the shift and signed up Mira.");
  } catch (e) {
    await close();
    throw e;
  }

  async function advance() {
    switch (events.length) {
      case 1:
        await join("Sam");
        events.push("The bucket now has both Mira’s and Sam’s signups.");
        break;
      case 2:
        await current.crashOwner();
        current = null;
        assert.equal(await status(), position);
        events.push("The storage process (objectd) is dead. Its local files are gone. The bucket is still running.");
        break;
      case 3:
        await claim("native");
        events.push("The Rust server restored the roster from the bucket. Mira and Sam are still on it.");
        break;
      case 4:
        await join("Jo");
        events.push("The Rust server saved Jo’s signup to the same bucket.");
        break;
      case 5: {
        const old = current;
        try {
          await claim("worker");
          console.log("Checking the previous owner. An ownership loss message is expected.");
          const stale = await fetch(old.url + "/api/garden");
          assert.equal(stale.status, 503);
          assert.equal((await fetch(old.url + "/health")).status, 200);
          events.push(
            "The Worker read all three names. The old Rust server was still running and correctly refused the read (HTTP 503).",
          );
        } finally {
          await old.stop();
        }
        break;
      }
      default:
        throw Error("Demo complete");
    }
    return snapshot();
  }
  return { snapshot, advance, close };
}
