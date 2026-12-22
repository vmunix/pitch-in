import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { admin, available, shutdown, start } from "@ramdb/runtime/tools/hosts.mjs";
import { recovery } from "../demo/recovery.mjs";
import { bucket } from "@ramdb/runtime/demo/bucket.mjs";

const exec = promisify(execFile);

export async function check() {
  const root = process.cwd();
  const trial = resolve("tests/trial.mjs");
  const temp = mkdtempSync("/tmp/pitch-check-");
  const shellEnv = { PATH: process.env.PATH, HOME: temp };
  try {
    symlinkSync(resolve("dist"), join(temp, "dist"), "dir");
    process.chdir(temp);
    let args = ["seed"];
    const fixture = await bucket();
    const { env } = fixture;
    async function play(kind, stage, claim) {
      const port = await available();
      const host = await start(kind, port, claim ? env : shellEnv, claim);
      try {
        const result = await exec(process.execPath, [trial, stage, ...args.slice(1)], {
          env: { ...shellEnv, PORT: String(port) },
          timeout: 15000,
        });
        const line = result.stdout.trim().split("\n").at(-1);
        assert.match(line, /^PASS/);
        if (stage === "seed") args = line.split(" ").slice(-3);
        console.log(kind, claim ?? "local", stage, "passed");
      } finally {
        await host.stop();
      }
    }
    try {
      await play("worker", "seed");
      await play("native", "verify");
      const initial = await admin(env, "init", "local");
      assert.match(initial, /^0:[1-9]\d*$/);
      await assert.rejects(admin(env, "init", "empty"));
      console.log("Checking a stale claim. Rejection expected.");
      await assert.rejects(start("worker", await available(), env, "0:0"));
      assert.equal(await admin(env, "position"), initial);
      await play("worker", "change", initial);
      const next = await admin(env, "position");
      console.log("Checking a stale claim. Rejection expected.");
      await assert.rejects(start("native", await available(), env, initial));
      assert.equal(await admin(env, "position"), next);
      await play("native", "changed", next);
      await play("worker", "changed", await admin(env, "position"));
    } finally {
      fixture.close();
    }
    const session = await recovery();
    try {
      for (const position of ["1:3", "1:3", "2:3", "2:4", "3:4"]) {
        const s = await session.advance();
        assert.equal(s.position, position);
        console.log(s.position, s.events.at(-1));
      }
      assert.deepEqual(session.snapshot().shift.names, ["Mira", "Sam", "Jo"]);
    } finally {
      await session.close();
    }
    console.log("PASS   host switch, bucket import, exact claim, owner crash and stale read");
  } finally {
    await shutdown();
    process.chdir(root);
    rmSync(temp, { recursive: true, force: true });
  }
}
