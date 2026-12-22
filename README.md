# Pitch In

Pitch In is a demo app for [ramdb-workerd](https://github.com/vmunix/ramdb-workerd).
It's a volunteer signup sheet written twice, once as a TypeScript Worker
and once as a native Rust server. They take turns serving the same shifts.

If two people try to take the last spot, only one should get it. You
could use a Durable Object for each shift. In this app, the Worker runs
on stock workerd and calls a Rust storage process through a private
service binding. Each signup updates one shift, but RamDB can commit
signups for several shifts together.

Run the demo to see what happens when the storage process dies. The native Rust
server recovers the roster from a bucket and takes the next signup. The
launcher starts everything on your machine, including a temporary bucket.

## Run the recovery demo

Use macOS or Linux with Node 22+, npm, Rust 1.96+ and a native build
toolchain including CMake. The first run compiles the binaries.

```sh
npm ci --ignore-scripts
npm run demo
```

Open [127.0.0.1:8787](http://127.0.0.1:8787) and follow the five steps.
If the port is busy, run `PORT=8788 npm run demo` and open the URL it prints.
After you switch back to the Worker, the old Rust server is still running.
It refuses a read with HTTP 503 because it no longer owns the database.
The error in the terminal is expected.

The demo kills the storage process and removes its local files. The
in-memory S3 server stays up until you stop the demo. You don't need
a cloud account, and the demo leaves your own shifts alone.

![The garden shift and the steps to recover it](docs/recovery.png)

## Try the signup sheet yourself

Stop the demo with Ctrl-C. Run `npm run dev` and open the URL it prints.
Create a shift with one spot and open its link in a second tab. Join
with different names. Only one name should appear on the roster.

Stop workerd, run `npm run native` and refresh the shift link. You can
cancel a signup in Rust and switch back to the Worker. Both use the same
local `.ramdb/` directory. Run one at a time. With Rust alone you can run
`cargo run --locked --release -- .ramdb`.

## Where to look in the code

The [Worker](app/worker.ts) picks the shift by ID. The [signup rules](app/shift.ts)
run on a private copy of that shift.

```ts
const shifts = objects(env.STORE, blankShift);
const { status, ...reply } = await shifts.update(id, shift => decide(shift, command));
```

[The Rust server](app/native.rs) embeds the storage code and implements the
same rules. The two programs share a [web page](app/index.html) and a
record format. If you change a rule, update both implementations.

[The launcher](tools/run.mjs) gets the SDK and Rust code from the same
[Cargo dependency](Cargo.toml). The first build puts the SDK in `.runtime/`.
[workerd.capnp](workerd.capnp) connects the Worker to storage.

Run `npm test` to check the last-seat race, shift isolation, import and
recovery. See [the counter demo](https://github.com/vmunix/ramdb-workerd)
to measure how many writes share a commit.

## Using a real bucket

[The deployment guide](docs/bucket.md) covers importing local data into
a private bucket and starting the server. You manage routing and decide
when to transfer ownership. This example has no authentication. Anyone with
access can cancel a signup by name. Keep it on loopback until you've
added access controls. If a request fails, check the roster before retrying.
