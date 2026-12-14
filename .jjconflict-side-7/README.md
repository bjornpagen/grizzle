# grizzle

A relational compiler and Effect runtime for PostgreSQL 19. Branch `next` is grizzle v2: a schema is plain TypeScript
values; `grizzle generate` runs it, hands its `Desc` to the compiler (Idris 2, `compiler/`), and writes the
installation's migrations, snapshot and documents and, beside each schema module, its generated `<m>.schema.g.js` and
`<m>.schema.g.d.ts`, which an application imports and runs on the runtime over node-postgres (`packages/run`).

What branch `next` kept of v1, and why, is docs/next-cut.md; how the repository is laid out and how a change lands is
CONTRIBUTING.md.
