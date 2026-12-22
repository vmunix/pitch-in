import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";

// Cargo pins the SDK, launcher and Rust service together. Stage the JS
// alongside the app so it resolves the app's stock workerd installation.
if (["dev", "native", "demo", "test", "build"].includes(process.argv[2])) {
  rmSync("dist/ready", { force: true });
  const platform = execFileSync("rustc", ["--print", "host-tuple"], { encoding: "utf8" }).trim();
  const metadata = execFileSync(
    "cargo",
    ["metadata", "--locked", "--format-version", "1", "--filter-platform", platform],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  );
  const { packages } = JSON.parse(metadata);
  const runtime = dirname(packages.find((p) => p.name === "ramdb-objects").manifest_path);
  for (const file of [
    "runtime/objects.ts",
    "runtime/lifetime.ts",
    "tools/launcher.mjs",
    "tools/hosts.mjs",
    "demo/bucket.mjs",
  ]) {
    const to = join(".runtime", file);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(join(runtime, file), to);
  }
}
const { run } = await import("../.runtime/tools/launcher.mjs").catch((error) => {
  if (error.code === "ERR_MODULE_NOT_FOUND") throw Error("Run npm run build first.");
  throw error;
});
run({
  title: "Pitch In",
  native: "pitch-in",
  demo: async (port) => (await import("../demo/server.mjs")).serveDemo(port),
  test: async () => (await import("../tests/check.mjs")).check(),
});
