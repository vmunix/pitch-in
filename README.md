# Pitch In

**Take signups in a TypeScript Worker. Kill the storage process. Reopen the
same roster in native Rust.** No export, schema conversion or running
database server to reconnect to.

Pitch In is a volunteer signup sheet. Each shift has a few seats and one
JSON record. If two people race for the last seat, only one gets it.
Signups for unrelated shifts can share a durable write.

## Try the handoff

Use macOS or Linux with Node 22+, npm, Rust 1.96+ and a native build
toolchain including CMake. The first run compiles the binaries.

```sh
npm ci --ignore-scripts
npm run demo
```

Open [127.0.0.1:8787](http://127.0.0.1:8787). Sign Sam up. Kill the owner.
Recover in Rust. Add Jo and switch back to workerd. The previous Rust
process stays up long enough to show that it refuses a stale read.

![Pitch In showing a four-seat garden shift, its owner and the five steps of recovery](docs/recovery.png)

Those buttons drive real HTTP requests and a real process kill. A temporary
in-memory S3 server stays alive on your machine. Each new owner gets a fresh
directory and has to answer a roster read. The demo never touches your
local shifts or AWS account. Closing the demo discards its bucket.

## Build a signup sheet

Run `npm run dev` and create a shift at [127.0.0.1:8787](http://127.0.0.1:8787).
Copy the link into a second tab. Try filling the last seat twice. Stop
workerd with Ctrl-C, run `npm run native` and refresh the same link.
Both hosts use `.ramdb/`. Run one at a time. Rust alone works too with
`cargo run --locked --release -- .ramdb`.

The [Worker](app/worker.ts) parses a command, picks the shift and runs
[the decision](app/shift.ts) on a private draft.

```ts
const shifts = objects(env.STORE, blankShift);
const { status, ...reply } = await shifts.update(id, shift => decide(shift, command));
```

[Native Rust](app/native.rs) embeds the owner and implements the same rules.
Both serve [one page](app/index.html). The browser has no storage code.

```rust
shifts.update(&id, move |shift| Ok(decide(shift, command))).await
```

## Why the binding?

A Durable Object is a natural way to model a shift. Here the unit of
application logic is still one shift, but the unit of storage and recovery
is a pool of shifts. A stock workerd service binding lets one Rust owner
group writes across shifts. A native server can take over that pool without
running a Worker. You operate the owner and routing yourself.

[RamDB for workerd](https://github.com/vmunix/ramdb-workerd) has the small
counter example and a demo that counts shared commits. One [Cargo dependency](Cargo.toml)
pins the TypeScript SDK and Rust crate together. The first build stages the
SDK in `.runtime/`. npm only installs workerd and TypeScript.

## Take it to a bucket

[Deploy the same app](docs/bucket.md) with a private bucket and a new
prefix. Import the published local roster once or start empty. Local
development uses the filesystem. Neither mode changes the app code.

Run `npm test` to check the last-seat race, independent shifts, local import,
stale claims, process loss and takeover. Ownership errors during the
negative checks are expected.

**Demo only.** Anyone with access can cancel a signup by name. The servers
bind to loopback. Add identity, authorization and limits before accepting
traffic. A failed request can have committed. Check the roster before
trying again. This example contains no automatic failover controller.
