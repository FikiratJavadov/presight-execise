import { createApp } from './app.ts'
import { env } from './shared/config/env.ts'
import { migrate } from './shared/db/migrate.ts'
import { openDb } from './shared/db/open-db.ts'

/* The bootstrap, and the only file that listens on a port. Everything it wires
   together is a plain function over its dependencies, which is what lets the
   suite exercise the whole app without any of this.

   Nothing is read from `process.env` here. `shared/config/env.ts` parsed it at
   import, so a garbage `PORT` has already failed the boot by the time this file
   runs a line — which is also why `listen` can be handed a number without a
   guard in front of it. */

const db = openDb()
/* On boot, every boot. The container may be starting against a volume seeded
   weeks ago or against nothing at all, and it has no way to tell which — so the
   migration runs unconditionally and is a no-op when there is nothing to
   apply. */
migrate(db)

createApp(db).listen(env.PORT, () => {
  console.log(`server listening on http://localhost:${env.PORT}`)
})
