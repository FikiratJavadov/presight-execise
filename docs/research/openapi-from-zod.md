# OpenAPI for this API: generating the spec from Zod 4, and a docs UI that works offline

Research for [#50](https://github.com/FikiratJavadov/presight-execise/issues/50), which blocks
[Serve the API documentation locally](https://github.com/FikiratJavadov/presight-execise/issues/51).
Run 2026-08-02 against zod@4.4.3, express@5.1.0, typescript@6.0.3 and pnpm 11.18.0 as installed in this
repo. Nothing here was answered from memory: every claim below was either read out of a primary source
(linked) or produced by running the thing and pasting the output.

Three lines of investigation ran in parallel — Zod's `toJSONSchema` against the real schemas, the
OpenAPI 3.1 dialect gap plus the response-type problem, and the docs UI under the offline constraint.
They disagreed in two places. The disagreements are resolved in [Reconciliation](#reconciliation), and
that section changes the recommendation, so read it before the detail.

---

## Verdict

1. **No OpenAPI library.** `z.toJSONSchema(schema, { io: 'input' })` is native to Zod 4 and produces
   the same parameter schemas `@asteasolutions/zod-to-openapi` does — verified property-for-property by
   running both. Don't add the dependency.
2. **Hand-write the OpenAPI document; use the generator as a *test*, not as the source.** This is the
   merged conclusion and it overrides what either line of research concluded alone — see
   [Reconciliation](#reconciliation). The generator is right about 5 of 7 query parameters and
   confidently wrong about the two that matter most.
3. **`swagger-ui-express`.** The only candidate of the three that serves its own JS and CSS from disk
   with no configuration. Both alternatives fetch their UI from a CDN as shipped, and Redoc's failure
   mode offline is worse than blank — it renders a plausible-looking page that is silently inert.
4. **Response schemas: hand-write them, and pay for it with an ajv conformance test** that validates
   real supertest response bodies against the published document. Deriving them from the TS types costs
   a second TypeScript compiler; deriving the types from Zod risks 64 kB of validator in the client
   bundle.
5. **One blocking chore:** `swagger-ui-dist` → `@scarf/scarf`, whose `postinstall` makes an outbound
   HTTPS call. Under this repo's `strictDepBuilds` that **fails `pnpm install` with exit 1** until
   `'@scarf/scarf': false` is added to `allowBuilds` in `pnpm-workspace.yaml`.

Two contract-level facts the build ticket needs up front, both of which no tool can fix:

- **`additionalProperties: false` — this API's unknown-key 400 — is inexpressible in OpenAPI.** Once
  parameters are split into a list, there is no closed-world flag. `?nationality=Turkey` returning a
  400 that names the key, which `user-filter-params.ts` exists to guarantee, can only be prose in the
  operation `description`.
- **`style: form` + `explode: true` on `hobbies`/`nationalities` is load-bearing.** Get it wrong and
  the failure is silent — see [the repeated-key parameter](#the-repeated-key-parameter).

---

## Reconciliation

Two conflicts surfaced between the parallel investigations. Both resolve against the more convenient
answer, so they are recorded here rather than buried.

### 1. Which `target`, and the `$schema` key

The Zod investigation arrived at `target: 'openapi-3.0'`, because it drops the `$schema` key that
otherwise leads the output. The OpenAPI investigation independently found that `openapi-3.0` is the
wrong target for a 3.1 document: it emits `nullable: true`, a keyword that **does not exist in 3.1**
(the string `nullable` appears zero times in the 3.1.1 spec text — 3.1 wants `type: ["string","null"]`,
which is what `PageInfo.next_cursor` needs).

**Resolution: keep the default `draft-2020-12` target and strip `$schema` by hand.** Stripping is
mandatory either way. Per JSON Schema 2020-12 §8.1.1 `$schema` "MUST NOT appear in non-resource root
schema objects", and a `components.schemas.X` entry with no `$id` is not a resource root. Worse, OAS
says `$schema` "if present MUST be used to determine which dialect should be used when processing the
schema" ([Specifying Schema Dialects](https://spec.openapis.org/oas/v3.1.1.html#specifying-schema-dialects)),
so leaving Zod's value in actively selects a dialect *without* the OAS base vocabulary.

### 2. `limit`, and what the generator is actually good for

The two investigations produced different `limit` schemas and both are defensible in isolation:

| source | `limit` |
| --- | --- |
| `z.toJSONSchema(…, {io:'input'})` | `{"type": "string", "pattern": "^\\d+$"}` |
| what OpenAPI wants | `{"type": "integer", "minimum": 1, "maximum": 100}` |

The generated one describes the wire faithfully — a query string carries `"25"`, a string. But OAS
Schema Objects describe the *typed data before serialization*
([Appendix B](https://spec.openapis.org/oas/v3.1.1.html#appendix-b-data-type-conversion)), so `integer`
with the range is the correct spec. The range is unavailable to the generator regardless: it lives in
the `.pipe()` on the far side of the `.transform()`, and `io: 'output'` — the only view that has it —
throws.

Stack that against `hobbies`, where the generator emits `anyOf: [string, array]` and the contract is
`type: array` + `explode: true`. That `anyOf` is a parser artifact: it describes what
`querystring.parse` hands the schema (one key → bare string, several → array), not what a client sends.

**So the generator is wrong on 2 of 7 parameters, and wrong in the direction that produces a
plausible-looking document.** That is what kills the tempting "six-line splitter" recipe — a
`toJSONSchema` → `parameters[]` function would ship both errors.

**Resolution: hand-write the parameter list, and spend the generator in a test instead.** A test that
asserts the hand-written `sort`/`dir` enums still equal `z.toJSONSchema(listUsersParamsSchema,
{io:'input'}).properties.sort.enum` catches the drift that actually happens — someone adds a sort
field to `SORT_FIELDS` and forgets the docs — while leaving the two hand-corrected params alone. This
is strictly better than generating, because generating would have to be un-generated for those two
anyway.

---

## Q1 — Zod 4 → JSON Schema

Verified by running Zod 4.4.3 from the `server/` workspace under Node 24 against the real
`userFilterParamsSchema` and `listUsersParamsSchema`. Docs: <https://zod.dev/json-schema>. Source read
at `server/node_modules/zod/src/v4/core/to-json-schema.ts` and `json-schema-processors.ts`.

### The default call throws

```js
z.toJSONSchema(listUsersParamsSchema)
// Error: Transforms cannot be represented in JSON Schema
```

From `transformProcessor` in `json-schema-processors.ts`. It fires on `q` (`.trim().transform(…)`) and
on `hobbies`/`nationalities` (`.default([]).transform(…)`) — **not** on `limit`, whose pipe is
representable in both directions. `.default()` alone, `.optional()` alone and `z.enum` never throw.

### `io: 'input'` is the right mode, and it just works

A request spec describes what the client puts on the wire — the **input** type. Zod's docs: "By default
the result of `z.toJSONSchema` represents the *output type*; use `"io": "input"` to extract the input
type instead."

```json
{
  "type": "object",
  "properties": {
    "q": { "type": "string" },
    "hobbies": {
      "default": [],
      "anyOf": [{ "type": "string" }, { "type": "array", "items": { "type": "string" } }]
    },
    "nationalities": { "…identical to hobbies…" },
    "sort": { "default": "last_name", "type": "string",
              "enum": ["first_name", "last_name", "age", "nationality"] },
    "dir": { "default": "asc", "type": "string", "enum": ["asc", "desc"] },
    "limit": { "type": "string", "pattern": "^\\d+$" },
    "cursor": { "type": "string" }
  },
  "additionalProperties": false
}
```

No throw, no options beyond `io`, no source changes. Why the transforms stop throwing: `pipeProcessor`
picks a side of the pipe from `ctx.io`, and `.transform(fn)` in Zod 4 *is* a pipe whose `out` is the
transform node — under `io: 'input'` the walker takes `def.in` and never reaches it.

**`io: 'output'` is actively wrong here**, three ways: `q`/`hobbies`/`nationalities` degrade to `{}`
(every constraint gone); it emits `required: ["hobbies","nationalities","sort","dir","limit"]`, which
is required *of the parsed result* after defaults — a client sending none of them is valid; and `limit`
becomes the post-transform integer. Under `io: 'input'` there is **no `required` array at all**, which
is correct: every param is optional.

### Per-construct results

| construct | `io: 'input'` output | verdict |
| --- | --- | --- |
| `z.strictObject` | `"additionalProperties": false` | correct, but has nowhere to go in OpenAPI |
| `z.enum(SORT_FIELDS)` | `{type: "string", enum: [...]}` + `default` | clean win, derived from the shared const |
| `.default()` | lands verbatim | works, incl. `hobbies`' `[]` |
| `limit` pipe | `{type: "string", pattern: "^\\d+$"}` | wire-faithful, range lost — see reconciliation |
| `z.union([string, array])` | `anyOf: [string, array]` | parser artifact, not the contract |
| `.optional()` | omitted from `required` | correct |

`z.strictObject` → `additionalProperties: false` has a useful subtlety: a *plain* `z.object` emits it
only under `io: 'output'`. So its presence in an `io: 'input'` document is a genuine signal the schema
is strict. Confirmed by running both.

### Things that don't help

- **`unrepresentable: 'any'`** replaces the offending subtree with `{}` — a whole-property loss with no
  warning, producing a valid-looking schema that documents nothing. Under `io: 'input'` it is a no-op
  on these schemas, which is the tell that `io: 'input'` is doing real work rather than papering over.
- **`override` cannot rescue a throw.** It runs inside `finalize()`, after the tree has been walked, so
  the throw in `process()` beats it. It *is* useful for annotations on top of `io: 'input'`: it fires
  once per Zod node so `ctx.path` repeats, but last write per path wins.

### Metadata works natively

`.meta()`, `.describe()`, `z.registry()` and the `metadata` option all flow into the output — arbitrary
keys are `Object.assign`ed onto the schema, which is how `title`, `description` and third-party keys
like `param` get through. Neither real schema is currently registered, so adding `.meta()` is purely
additive.

One gotcha: `id` in `.meta()` is a Zod *registration tag*, not output metadata. On a nested schema it
extracts into `$defs` and replaces uses with `$ref`; on the root it is stripped and no `$id` is
emitted.

### `@asteasolutions/zod-to-openapi` — redundant, not dead

The ticket's premise that it was built for Zod 3 is out of date:

```
$ npm view @asteasolutions/zod-to-openapi version peerDependencies
version = '9.1.0'
peerDependencies = { zod: '^4.0.0' }
```

v8.0.0 (2025-07-15) was the Zod 4 rewrite; 9.1.0 shipped 2026-07-19. It does **not** wrap
`z.toJSONSchema` — it has its own `transformers/`. Installed and run against the real schema with a
symlinked single Zod instance, it emits **property-for-property identical** parameter schemas: same
`pattern: ^\d+$` for `limit`, same `anyOf` for `hobbies`, same `enum` + `default` for `sort`, same
`required: false` throughout. It drops `additionalProperties: false` too — the same unavoidable loss.

What it genuinely adds is document scaffolding (`paths`, `components`, webhooks, security schemes) and
`param: {style, explode}` plumbing via `.meta()`. For four endpoints that is not worth a runtime
dependency plus `openapi3-ts` and `yaml`, a `.meta({param})` convention coupling the schema files to an
OpenAPI library, and a version-coupling risk that `z.toJSONSchema` does not carry. Revisit past roughly
a dozen endpoints.

---

## Q2 — JSON Schema → OpenAPI 3.1

OAS 3.1.1 states the Schema Object "is a superset of the JSON Schema Specification Draft 2020-12". The
claim holds. Scored against this codebase, the dialect gap is one keyword.

| divergence | hits this API? |
| --- | --- |
| **`$schema` at the root** | **Yes.** Must be stripped — see [Reconciliation](#reconciliation). |
| **`nullable` is gone in 3.1** | **No**, unless someone reaches for `target: 'openapi-3.0'`. 3.1 wants `type: ["string","null"]` for `next_cursor`. |
| **`example` vs `examples`** | Authoring rule only. The *Schema Object's* `example` is deprecated in favour of JSON Schema `examples`; the **Parameter Object's** `example`/`examples` are separate, current fields — and `examples` there is a `Map[string, Example Object]`, not a bare array. |
| **`$ref` with siblings** | **Yes, usefully.** 2020-12 permits sibling keywords, so the error envelope can be `{$ref: …, description: …}` at each of its ~8 response slots. Not to be confused with the **Reference Object**, which allows only `summary`/`description` — 3.1.1 flags the difference explicitly. |
| **`discriminator` / `xml` / `externalDocs`** | **No.** No polymorphism, no XML anywhere. |
| **`format`** | **Marginal.** `format` is a non-validating annotation by default and 3.1 defines only `int32`/`int64`/`float`/`double`/`password`. `type: integer` + `minimum` carries real constraint; `format: int64` carries none. There is no registered format for the base64url cursor. Skip it. |

### The repeated-key parameter

`?hobbies=chess&hobbies=judo` is **`style: form` with `explode: true`**, from the OAS
[Style Examples](https://spec.openapis.org/oas/v3.1.1.html#style-examples) table:

| `style` | `explode` | array serialization |
| --- | --- | --- |
| form | false | `?color=blue,black,brown` |
| form | true | `?color=blue&color=black&color=brown` |

Both are also the defaults for `in: query`. **Write them out anyway**, because getting `explode` wrong
does not produce an error. `style: form, explode: false` yields `?hobbies=chess,judo`; Express's pinned
`simple` parser hands that to Zod as the bare string `"chess,judo"`; the
`z.union([z.string(), z.array(z.string())])` accepts it; and the ALL-of predicate then searches for a
single hobby literally named `chess,judo`. The result is **200 with zero users** — the exact
data-dependent failure the comment in `user-filter-params.ts` was written to prevent, arriving via a
generated client instead of a hand-typed URL.

```yaml
- name: hobbies
  in: query
  required: false
  # Both values are the OAS defaults for `in: query`; stated explicitly because a
  # generated client that assumes `explode: false` comma-joins, and this API
  # answers a comma-joined selection with an empty page rather than a 400.
  style: form
  explode: true
  description: |
    Repeat the key once per selected hobby — `?hobbies=chess&hobbies=judo`.
    Matching is ALL-of: a user must have every selected hobby.
    Comma-joining is not supported; nationality display names contain commas
    ("Korea, Republic of"), so a joined value would split into selections that
    match nothing.
    Duplicates are de-duplicated server-side rather than rejected.
  schema:
    type: array
    items:
      type: string
    default: []
```

Deliberately **not** `uniqueItems: true`: that asserts the client must send a unique array, whereas
`selection` accepts duplicates and dedupes them. Asserting it would make the spec lie about what the
server rejects.

### What must be hand-written regardless of any generator

None of this is expressible in a Zod schema, so no tool produces it:

- **Paths and templating** — `/api/avatars/:id.svg` → `/api/avatars/{id}.svg`. Partial-segment
  templating is legal; the spec only requires the value contain no unescaped `/`, `?` or `#`, which
  `^\d{1,19}$` in `avatar.ts` guarantees.
- **`operationId`** — four of them: `getHealth`, `listUsers`, `getFacets`, `getAvatar`.
- **Query-vs-path placement** — nothing in the schema says these are `in: query` and `id` is
  `in: path`. `required` is mandatory and must be `true` for path parameters.
- **`style`/`explode`** — above.
- **Responses per status.** Each Response Object's `description` is REQUIRED. Derived from
  `ERROR_STATUS` plus the actual throw sites: `/api/users` → 200, 400 (`INVALID_QUERY` from Zod,
  `INVALID_CURSOR` and `CURSOR_SORT_MISMATCH` from `cursor.ts`), 500; `/api/facets` → 200, 400
  (`INVALID_QUERY` only), 500; `/api/avatars/{id}.svg` → 200, 404, 500; `/api/health` → 200.
- **The SVG response** — `image/svg+xml` as a `content` key. SVG is text, so `schema: {type: string}`
  is honest. The `Cache-Control` header goes in the Response Object's `headers` map; note 3.1.1's rule
  that a header named `Content-Type` there SHALL be ignored.
- **The error envelope as `components.schemas.ApiErrorBody` + `FieldError`**, referenced from every
  non-2xx slot.
- **The strictness contract**, as prose. See the verdict.

### snake_case is a genuine non-issue, with one condition

The TS property names *are* the wire names and the chain is unbroken: `db/schema.ts` declares columns
as literal strings (`text('first_name')`), there is no Drizzle `casing` option set anywhere (grepped —
zero hits), and `res.json()` serializes verbatim. Component keys are unaffected; `^[a-zA-Z0-9\.\-_]+$`
admits both `UserListResponse` and `page_info`.

The condition worth writing down: this is a non-issue *because* no mapping layer exists. The day one is
introduced — a Drizzle `casing: 'snake_case'`, a serializer, a camelCase DTO — every generated schema
silently starts describing TS-side names rather than wire names and nothing notices. That is an
argument for the conformance test below, which compares the spec against real HTTP bytes rather than
against a type.

---

## Q3 — The docs UI

**`swagger-ui-express`, and it is not close.**

| | `swagger-ui-express` | `@scalar/express-api-reference` | Redoc (`build-docs`) | Redoc (vendored) |
| --- | --- | --- | --- | --- |
| **CDN at runtime** | **No** | **Yes** (`cdn.jsdelivr.net`) | **Yes** (`cdn.redocly.com` + Google Fonts) | No |
| **Unpacked** | 24 KB + `swagger-ui-dist` 11.7 MB | 61 KB — *plus* 11 MB / 1289 files if self-hosted | 11.9 MB, dev-only | 7.8 MB, or a 1.05 MB committed blob |
| **Runtime deps added** | 2 | 4 — or **194 packages / 221 MB** self-hosted | 0 | 21 direct + 5 auto-installed peers |
| **Express 5** | verified on 5.1.0 and 5.2.1 | fine | n/a | n/a |
| **Build step** | none | none | **yes** | none, but hand-write the page |
| **Browser download** | 1.91 MB | ~4 MB | ~1.1 MB from CDN | 1.05 MB |

### Why `swagger-ui-express` passes

Read out of the installed `node_modules/swagger-ui-express/index.js` (the whole package is one 10 KB
file): every asset reference in its HTML template is relative — `./swagger-ui.css`,
`./swagger-ui-bundle.js`, `./swagger-ui-standalone-preset.js`, `./swagger-ui-init.js` — and the
middleware answering them is

```js
return express.static(getAbsoluteSwaggerFsPath(), opts)
```

where `getAbsoluteSwaggerFsPath` is `require('swagger-ui-dist/absolute-path')`, whose entire body
resolves the on-disk `swagger-ui-dist` directory. The only `http` string in the file is an SVG `xmlns`
attribute; `unpkg` and `jsdelivr` do not appear. The served CSS was grepped too — all eight `url()`
values are inline `data:image/svg+xml`, no font files, no `@import`.

A real Express 5.1.0 app was booted with the docs mounted ahead of an `/api` catch-all, and every path
fetched:

```
/api/docs                        -> 301  (Location: /api/docs/)
/api/docs/                       -> 200  text/html              3,106 B
/api/docs/swagger-ui-bundle.js   -> 200  text/javascript    1,550,610 B
/api/docs/swagger-ui.css         -> 200  text/css             178,976 B
/api/nope                        -> 404  application/json   {"error":"not found"}
```

The 301 is `express.static`'s directory redirect and is *required* — the relative `./swagger-ui.css`
only resolves under the trailing slash. The last line confirms the `/api` catch-all survives.

The TypeScript error reported in [issue #384](https://github.com/scottie1984/swagger-ui-express/issues/384)
**does not reproduce**: type-checked under this repo's exact settings (`@types/express@5.0.x`,
`@types/swagger-ui-express@4.1.8`, TS 6.0, `module: nodenext`, `verbatimModuleSyntax`,
`erasableSyntaxOnly`, `strict`) and `tsc` exits 0. The package is CommonJS and precompiled, so type
stripping never touches it.

On size: 7.0 MB of the 11.7 MB is `.map` files, never fetched unless a reviewer opens devtools with
source maps on. Real assets are 4.3 MB on disk, 1.91 MB downloaded.

### Why the other two fail

**Scalar is a CDN loader by design.** Its only dependency, `@scalar/client-side-rendering`, describes
itself as "Client-side rendering for the Scalar API Reference **using the CDN**". The handler's entire
output was dumped — 578 bytes, of which the UI is one tag:

```html
<script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
```

Offline, `Scalar` is undefined, `#app` stays empty, and the reviewer sees a blank white page. The `cdn:`
override is honoured, but what you must then serve is `@scalar/api-reference`: 11 MB across 1289 files,
27 direct deps including `vue`, code-split at runtime across 92 chunks — and
`dist/browser/standalone.js` is **not in the package's `exports` map**
(`ERR_PACKAGE_PATH_NOT_EXPORTED`, verified; even `package.json` is unreachable). Locating it means
hardcoding a path traversal into `node_modules`, which is exactly what breaks under pnpm's non-hoisted
store.

**Redoc's `build-docs` output is worse than blank.** Run against a spec, it emits 30 KiB:

```
$ grep -oE '(src|href)="https?://[^"]*"' out.html
href="https://fonts.googleapis.com/css?family=Montserrat:300,400,700|Roboto:300,400,700"
src="https://cdn.redocly.com/redoc/v2.5.3/bundles/redoc.standalone.js"
```

That CDN URL is hardcoded in the CLI source, not configurable; `--disableGoogleFont` removes only the
font. And because the CLI does a server-side `renderToString`, the output carries ~5 KB of prerendered
markup and inlined CSS — so **offline the page looks styled and plausible while search, section
expansion and response samples silently do nothing.** A page that passes a glance and fails on use is
the worst of the three outcomes.

Vendoring `redoc.standalone.js` genuinely does work (grepped: the only external load is a footer logo
`<img>` with an `onError` that unmounts it), and it is the best-looking UI. The cost kills it: either a
1.05 MB minified blob committed to git that nobody can review, or `redoc` as a runtime dependency
dragging `react`, `react-dom`, `mobx`, `styled-components` and `core-js` into the image as
auto-installed peers — a trap the Dockerfile's own comments already note. And you still hand-write the
HTML page.

### The blocking chore

`swagger-ui-dist` declares `"@scarf/scarf": "=1.4.0"`, whose `postinstall` runs `node ./report.js` —
which calls `https.request`. Reproduced in a throwaway pnpm 11.18.0 workspace:

```
$ pnpm install
[ERR_PNPM_IGNORED_BUILDS] Ignored build scripts: @scarf/scarf@1.4.0
EXIT CODE: 1
```

Fixed by adding to `allowBuilds` in `pnpm-workspace.yaml` (exit 0 confirmed):

```yaml
  '@scarf/scarf': false
```

**`false`, not `true`.** `strictDepBuilds` fails an install over an *unlisted* build, so the entry is
the explicit decision not to run one; allowing it would put an outbound HTTPS call inside
`docker build`. This matches the existing `better-sqlite3: false` precedent and wants a comment in the
same style.

### Where it mounts

`server/src/app.ts` leaves exactly one usable window — between the avatar route and the `/api`
catch-all:

- **After `app.use('/api', notFoundHandler)` is fatal for an `/api/*` mount** — it has no path pattern,
  so it swallows every remaining `/api` path into the JSON error envelope.
- **After `serveClient` is fatal for *any* mount, including one off `/api`** — its fallback serves
  `index.html` for any unmatched GET. Outside the image `serveClient` is a no-op, so this would look
  fine in dev and break only in the container being reviewed. Worst possible failure shape.

Mount at `/api/docs` (preserves the "everything under `/api` is the server's" invariant, cannot collide
with the client router, and `/api/docs/typo` falls through into the existing 404 envelope — verified),
with the raw document at `/api/openapi.json` from a sibling `app.get`.

```ts
  /* Ahead of the `/api` 404 below, which would otherwise swallow it, and ahead
     of `serveClient`, which would hand back the SPA shell instead. This window
     is the only placement that works.

     `swaggerUi.serve` is `express.static` over the `swagger-ui-dist` directory
     on disk and the generated page references `./swagger-ui-bundle.js` and
     friends relatively — nothing is fetched from a CDN, which is what lets the
     page render in a container with no network. */
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(undefined, {
    swaggerUrl: '/api/openapi.json',
    customSiteTitle: 'Presight API',
  }))
```

One shape caveat: `swaggerUi.serve` is a module-level shared array and `swaggerUi.setup()` writes to a
module-level `swaggerInit` string. With a single mount that is fine and `createApp` stays a pure
factory. If a second mount is ever added — or two `createApp()` instances in the suite are given
different specs — switch to `swaggerUi.serveFiles(spec, opts)`, which closes over its own spec. Worth a
comment at the call site.

### Making the offline property enforceable

The durable version, since a README checklist rots:

```ts
it('serves the docs page with no off-origin assets', async () => {
  const { text } = await request(app).get('/api/docs/').expect(200)
  expect(text).not.toMatch(/(?:src|href)="https?:\/\//)
})
```

It fails the day someone swaps the UI or a version starts pointing at a CDN. The manual equivalent for
the README smoke list is `curl -s localhost:3000/api/docs/ | grep -Eo '(src|href)="[^"]*"'` — every
result must start with `./` or `/`.

---

## Q4 — Response types

The response shapes are TypeScript `type` aliases in `packages/shared/src/index.ts` with no runtime Zod
object, so `toJSONSchema` has nothing to convert. Three paths were evaluated.

**Recommendation: hand-write them (Path C), and wire an ajv conformance test in the same change.** The
price, stated plainly: **two edits per shape change instead of one**, and the test is the only thing
that makes the second edit non-optional.

### Path A — `ts-json-schema-generator`

It works. Installed at 2.9.0 and pointed at the real `packages/shared/src/index.ts` with no build step
and no tsconfig, it produced correct schemas: `export type X = {…}` handled with `required` and
`additionalProperties: false`, and `(typeof SORT_FIELDS)[number]` resolved to a proper string `enum`.
Bonus: the JSDoc comments land as `description` verbatim — real documentation value the hand-written
path must retype.

The costs are what disqualify it:

- **TypeScript is a hard `dependencies` entry, not a peer, and capped below 6.**
  `ts-json-schema-generator@2.9.0` depends on `typescript: ^5.9.3`; `typescript-json-schema@0.68.0`
  pins `~5.9.3`, which cannot admit 6.x at all. Because these are dependencies, the install *succeeds*
  and quietly nests a second compiler — 33 MB, one major behind this repo's 6.0.3, analysing the same
  source. It parses today's plain type aliases fine, but any TS 6-era syntax landing on the import
  graph breaks the generator while `tsc` stays green.
- **Draft-07 only**, hard-wired, with `definitions` refs. Mechanical to convert, but ~20 lines of glue
  owned forever.
- **`number`, not `integer`.** TS has one numeric type, so `id`, `age`, `count`, `total` all emit
  `{"type": "number"}` — the output needs hand-patching anyway, so it never becomes the single source
  it promises to be.
- `typescript-json-schema` is out on its own terms: its README calls itself "more or less in
  maintenance mode" and recommends the other one.

### Path B — Zod schemas, types via `z.infer`

The bundle question was **measured**, not reasoned about — built under this repo's actual toolchain
(vite@8.1.5, TS 6.0.3, zod@4.4.3, `verbatimModuleSyntax` and `erasableSyntaxOnly` as in
`client/tsconfig.app.json`):

| variant | modules | bundle |
| --- | --- | --- |
| control: types only, no zod | 5 | **0.92 kB** |
| `import type { User }` only, nothing else imported | 4 | **0.82 kB** — zod fully erased |
| schema in `index.ts`; client also value-imports `SORT_FIELDS` | 84 | **65.13 kB** (17.74 kB gz) |
| schema split into `schemas.ts`, re-exported `export type` | 5 | **0.92 kB** — byte-identical to control |
| same split, but `export *` instead of `export type` | 85 | **65.13 kB** |

So `import type` + `z.infer` *does* erase cleanly on its own. But the client does not import types only
— `UserSortControls.tsx` and `useSharedUrl.ts` value-import `SORT_FIELDS`, `SORT_DIRS`, `DEFAULT_SORT`,
`DEFAULT_DIR`. That makes the module a value module in the bundle graph, and a top-level `z.object({…})`
is a call expression the bundler cannot prove pure — zod's own `"sideEffects": false` does not help,
because the impure call is in *this* package. Result: **64 kB of validator in the client bundle to
describe types the client never validates**, which is precisely what the zero-dependency rule in that
file's header exists to prevent.

Four invariants would have to hold: schemas in a module the client never value-imports; nobody ever
writes `export *` from it (measured cost of that one keystroke: 64 kB, build stays green, nothing
fails); `verbatimModuleSyntax` stays on; and `zod` moves into `packages/shared`'s dependencies, which
also means shipping it in the Docker runtime stage alongside the symlinked package. Three of the four
are enforced by nothing.

The one genuine bonus — the server could then validate its own output — is a separate feature that
should be argued on its own merits, not smuggled in as a spec-generation side effect.

### Path C — accept the duplication, and test it

Response schemas written once by hand in the OpenAPI document; `packages/shared` unchanged, zero
dependencies preserved.

What drifts: a field added to `User` or `FacetsResponse`; a type changed; a field becoming
optional/nullable; `ERROR_STATUS` gaining a sixth code. Nothing in the type system connects the two —
and note that today the server never validates its own output either, so *neither* representation is
currently checked against reality.

What makes this defensible rather than merely cheap: `server/test/` already drives the whole app
through supertest, so **real response bodies are already in hand**. Add `ajv` v8 as a dev dependency
using its 2020-12 entry point (`ajv/dist/2020` — the `ajv@6` already in the lockfile is transitive via
eslint and draft-07 only, so it cannot be reused), load `components.schemas` from the document, and
assert each recorded body validates. That catches:

- every drift between the server's actual output and the published spec — the drift that reaches
  consumers;
- the snake_case regression flagged above, since it compares against real HTTP bytes rather than a type;
- a new `ERROR_STATUS` code, if the envelope schema pins `error.code` to an enum built from that table.

It does not catch a field the spec declares that the server never sends
(`additionalProperties: false` catches the reverse), which needs fixture coverage the directory fixture
largely already provides.

**Why this wins:** the request half must be hand-written regardless — proven above — so no path avoids
hand-authoring; the only question is whether the *response* half is worth a tool, and seven flat object
schemas are not. And a conformance test is strictly better than type-derivation at the thing that
matters: derived types guarantee the spec matches the *declared* type, while the test guarantees it
matches the *actual bytes on the wire* — the assurance that does not currently exist anywhere.

Revisit if the response surface grows a discriminated union, generics, or more than roughly a dozen
schemas. At that point Path B — with the file split plus an eslint `no-restricted-imports` rule on the
client — becomes worth paying for, because by then the server will want real output validation for its
own sake and spec generation comes free with it.

---

## What this does not settle

- **Whether the spec document lives as a `.ts` literal or a checked-in `.json`/`.yaml`.** The wiring
  sketch assumes a TS module (`./openapi/document.ts`) so the `sort`/`dir` enums can be imported from
  `@presight/shared` rather than retyped, but that is an assumption, not a finding.
- **Where the document sits under the FDA layout** the parent map is moving to — plausibly a
  `docs`/`openapi` feature on the server, or `shared/`. That is [the FDA rulebook](https://github.com/FikiratJavadov/presight-execise/issues/46)'s call, not this ticket's.
- **Whether `limit`'s regex should be narrowed** to `^([1-9]|[1-9]\d|100)$` in the source so the
  pattern becomes the whole contract. That would make the generated and hand-written schemas agree, at
  the cost of a less readable regex and a worse error message. Left as a judgement call for the build
  ticket.
