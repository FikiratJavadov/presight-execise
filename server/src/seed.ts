import { DEFAULT_USER_COUNT } from './feature/user/db/seed-dataset.ts'
import { seedDirectory } from './feature/user/db/seed-directory.ts'
import { env } from './shared/config/env.ts'
import { openDb } from './shared/db/open-db.ts'

/* `pnpm seed`, and the command the container entrypoint runs before the server
   boots. This path is pinned: the entrypoint invokes the compiled
   `dist/seed.js` directly, so moving this file means editing the entrypoint.

   It sits here beside `index.ts` rather than under `shared/db/` because it is
   the same kind of thing: a process root. Both compose `shared/` with a feature
   and neither is imported by anything — which is exactly what `shared/` may not
   do, so the file that reaches into `feature/user/db/` has to live outside the
   leaf. `index.ts` listens; this one seeds and exits.

   It stays a thin shell over `seedDirectory` — environment in, exit code out —
   because everything worth testing about the dataset is testable without a
   process, and the only thing worth testing about *this* file is the exit
   code. */

try {
  /* The fallback is the dataset's, not the environment's, which is why
     `SEED_USER_COUNT` is optional in the schema rather than defaulted there:
     `shared/config/` may not import a feature to reach `DEFAULT_USER_COUNT`,
     and copying the number would be exactly the duplicate default that module
     exists to prevent. A garbage count never reaches this line — the config
     module rejected it at import. */
  const userCount = env.SEED_USER_COUNT ?? DEFAULT_USER_COUNT
  const db = openDb()

  const summary = seedDirectory(db, { userCount })

  /* Closing checkpoints the WAL back into the file, so what the seed leaves on
     the volume is a database rather than a database plus a pending sidecar. */
  db.$client.close()
  console.log(`seeded ${summary.users} users and ${summary.hobbies} hobby rows`)
} catch (error) {
  /* Non-zero, so the entrypoint stops here rather than booting a server onto a
     database that was never filled. */
  console.error('seed failed:', error instanceof Error ? error.message : error)
  process.exit(1)
}
