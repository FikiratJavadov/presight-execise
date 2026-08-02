import { z } from 'zod'

/* The only place the server reads `process.env`. A variable's default, its
   validation rule and its error message all live in this module, which is the
   whole point: `DATABASE_PATH` previously had one default in `open-db.ts` and a
   different one in `package.json`, and both were correct for their own context.
   A default that can disagree with itself has to live in exactly one place.

   Parsed once, at import. `openDb`'s default parameter reads `env.DATABASE_PATH`,
   so this module is loaded by the time anything opens a database — which also
   means a bad variable fails the boot before a file is created, rather than
   halfway through one.

   `z.object`, deliberately **not** the `z.strictObject` the query params use:
   `process.env` carries the entire shell, and rejecting unknown keys would
   reject `PATH`. The rule that unrecognized input is a failure is about inputs
   this app owns, and the environment is not one of them — so unknown keys are
   ignored and the schema names only what the server actually reads. */
const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  /* Where the container mounts its named volume. The database is the one piece
     of state that has to survive `docker compose down`, so it lives outside the
     image rather than beside the code — and on the host, `server/.env` points it
     at `../data/` instead. */
  DATABASE_PATH: z.string().min(1).default('/data/presight.sqlite'),
  /* Optional rather than defaulted, because the default is the dataset's, not
     the environment's: `seed.ts` falls back to `DEFAULT_USER_COUNT`. Putting
     25,000 here would be the second copy this module exists to prevent, and
     `shared/` may not import a feature to reach the first. */
  SEED_USER_COUNT: z.coerce.number().int().min(1).optional(),
})

export type Env = z.infer<typeof envSchema>

/* One rule per variable, phrased as the operator needs to hear it. Zod's own
   messages describe the schema ("expected number, received NaN"); these describe
   what to type instead, and a `Record<keyof Env, …>` means adding a variable
   without a message is a type error rather than a worse message. */
const RULES: Record<keyof Env, string> = {
  PORT: 'must be an integer between 1 and 65535',
  DATABASE_PATH: 'must be a non-empty path',
  SEED_USER_COUNT: 'must be a positive integer',
}

/* Pure, and takes its source, so the rules are testable without stubbing a
   global or spawning a process. */
export const parseEnv = (source: NodeJS.ProcessEnv): Env => {
  const result = envSchema.safeParse(source)
  if (result.success) return result.data

  const [issue] = result.error.issues
  const key = issue.path[0] as keyof Env
  /* The offending value is echoed back. An operator staring at a compose file
     needs to see what the process actually received, which is not always what
     they think they set. */
  throw new Error(`${key} ${RULES[key]} — got '${source[key]}'`)
}

/* Garbage in the environment is a failed boot, not a silent correction — the
   same rule the API applies to a query string, and the same rule the entrypoint
   applies to `SEED_ON_BOOT`. `listen(NaN)` binds whatever the OS hands out, so
   the port the container publishes would point at nothing while the log still
   said the server started.

   The message, not the stack: a Zod trace tells the operator about our schema
   when what they need is the variable and the value. */
const load = (): Env => {
  try {
    return parseEnv(process.env)
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  }
}

export const env = load()
