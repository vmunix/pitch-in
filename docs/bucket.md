# Run Pitch In from a bucket

Use a dedicated, unused prefix in a private S3-compatible bucket. The storage
process needs consistent reads and conditional writes.
See [the storage requirements](https://github.com/vmunix/ramdb-workerd/blob/main/docs/bucket.md).
Use temporary AWS credentials or an instance role. Do not store keys here.

## From a local shift

Stop the development server after a confirmed signup. In the same directory
with the local `.ramdb/` data, run

```sh
npm run build
export AWS_REGION=us-west-2
export RAMDB_BUCKET=your-existing-bucket
export RAMDB_PREFIX=pitch-in/trial-1
npm run bucket:init -- local
npm run bucket:status
```

For a blank app use `npm run bucket:init -- empty` instead. Initialization
is a one-time import. Local mode remains a separate copy. Do not keep
taking signups in that copy.

## Serve on a new host

Use the same revision and bucket settings. Run `npm ci --ignore-scripts`
and `npm run build` on the host. Check `npm run bucket:status` against
the position from initialization. For example, if both say `0:7`, start
the Worker with

```sh
npm start -- 0:7
```

Verify the shift at its original path before routing requests. The app
listens on loopback. Set `PORT` to change the port. A successful claim
increments the ownership epoch. Each published commit advances the log
sequence number (LSN). You decide which server takes over.

To hand off, drain traffic, stop the old host and check the position again.
For example, after one claim and one more commit, if the expected position
and status both say `1:8`, run

```sh
npm start -- 1:8 native
```

If the position changed, the new server refuses to start. Check which
server is taking signups before you retry. If a signup failed, check the
roster before submitting it again.

`/health` only tells you that the process is running. Read a known shift
to check that the server still owns the data. The server doesn't delete
old S3 objects. Budget for storage growth and keep the files needed for
recovery.
