using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = (
  services = [
    (name = "pitch-in", worker = (
      compatibilityDate = "2026-08-01",
      modules = [
        (name = "worker.js", esModule = embed "dist/app/worker.js"),
        (name = "shift.js", esModule = embed "dist/app/shift.js"),
        (name = "index.html", text = embed "app/index.html"),
        (name = "@ramdb/runtime", esModule = embed "dist/node_modules/@ramdb/runtime/runtime/objects.js"),
        (name = "@ramdb/lifetime.js", esModule = "export { waitUntil } from 'cloudflare:workers';")
      ],
      bindings = [(name = "STORE", service = "objects")]
    )),
    (name = "objects", external = (http = ()))
  ],
  sockets = [(name = "front", http = (), service = "pitch-in")]
);
