import { describe, expect, it } from 'vitest'
import { parseEnv } from './env.ts'

/* `parseEnv` takes its source rather than reading the global, so every rule here
   is exercised without stubbing `process.env` or spawning a process. The two
   places the rules are enforced end-to-end — a bad `SEED_USER_COUNT` failing
   `pnpm seed`, a bad `SEED_ON_BOOT` failing the entrypoint — stay in
   `seed-cli.test.ts` and `test/docker/entrypoint.test.ts`. */
describe('parseEnv', () => {
  it('supplies every default from an empty environment', () => {
    expect(parseEnv({})).toEqual({
      PORT: 3000,
      DATABASE_PATH: '/data/presight.sqlite',
    })
  })

  /* The path the container mounts its named volume at. The compose file and the
     image's own ENV both restate it, so this is the copy the code answers to. */
  it('defaults DATABASE_PATH to the volume the container mounts', () => {
    expect(parseEnv({}).DATABASE_PATH).toBe('/data/presight.sqlite')
  })

  it('coerces the strings an environment actually carries', () => {
    expect(parseEnv({ PORT: '8080', SEED_USER_COUNT: '40' })).toEqual({
      PORT: 8080,
      DATABASE_PATH: '/data/presight.sqlite',
      SEED_USER_COUNT: 40,
    })
  })

  /* `process.env` carries the whole shell. Unknown keys are ignored rather than
     rejected — the opposite of the query-param schemas, and on purpose. */
  it('ignores the rest of the environment', () => {
    expect(parseEnv({ PATH: '/usr/bin', NODE_ENV: 'production' })).toEqual({
      PORT: 3000,
      DATABASE_PATH: '/data/presight.sqlite',
    })
  })

  /* Garbage is a failed boot, not a silent correction, and the message echoes
     the value back: what the process received is not always what the operator
     thinks they set. */
  describe.each([
    { key: 'PORT', value: 'eighty', rule: /integer between 1 and 65535/ },
    { key: 'PORT', value: '0', rule: /integer between 1 and 65535/ },
    { key: 'PORT', value: '70000', rule: /integer between 1 and 65535/ },
    { key: 'PORT', value: '3000.5', rule: /integer between 1 and 65535/ },
    { key: 'DATABASE_PATH', value: '', rule: /non-empty path/ },
    { key: 'SEED_USER_COUNT', value: 'lots', rule: /positive integer/ },
    { key: 'SEED_USER_COUNT', value: '0', rule: /positive integer/ },
  ])('$key=$value', ({ key, value, rule }) => {
    it('is rejected, naming the variable and echoing the value', () => {
      expect(() => parseEnv({ [key]: value })).toThrow(rule)
      expect(() => parseEnv({ [key]: value })).toThrow(new RegExp(`^${key} `))
      expect(() => parseEnv({ [key]: value })).toThrow(`got '${value}'`)
    })
  })
})
