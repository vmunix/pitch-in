import { run } from "@ramdb/runtime/tools/launcher.mjs";

run({
  title: "Pitch In",
  native: "pitch-in",
  demo: async (port) => (await import("../demo/server.mjs")).serveDemo(port),
  test: async () => (await import("../tests/check.mjs")).check(),
});
