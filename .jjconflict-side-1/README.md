# grizzle

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
A relational compiler and Effect runtime for PostgreSQL 19. Branch `next` is grizzle v2: a schema is plain TypeScript
values; `grizzle generate` runs it, hands its `Desc` to the compiler (Idris 2, `compiler/`), and writes the
installation's migrations, snapshot and documents and, beside each schema module, its generated `<m>.schema.g.js` and
`<m>.schema.g.d.ts`, which an application imports and runs on the runtime over node-postgres (`packages/run`).

What branch `next` kept of v1, and why, is docs/next-cut.md; how the repository is laid out and how a change lands is
CONTRIBUTING.md.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
A relational compiler and Effect runtime for PostgreSQL 19. On `next`, schema modules describe relations as
TypeScript values. The Idris compiler checks their descriptions and produces SQL and typed clients.

1. Run `grizzle migrate new grizzle.config.ts <name>` to draft a change. Review and commit the entire
   `migrations/<key>/<n>_<name>/` folder. It holds the SQL, the resulting `snapshot.json` and any exported
   `interface.json`. Even a change with no SQL has a snapshot, so Git preserves every generation.
2. Run `grizzle generate grizzle.config.ts` to write the client modules, administration statements and documents.
   Applications import the generated `<m>.schema.g.js` beside each schema. The runtime uses node-postgres.
3. Run `grizzle check grizzle.config.ts` to check generated files. Use `grizzle migrate grizzle.config.ts
   --lock-wait <seconds>` to apply the committed folders to the selected database in order.

Each installation advances independently. A generation serves its own contract and may retain its immediate
predecessor. A migration refuses a change that would strand a leased login. The command commits one folder at
a time and checks the database's accepted contracts and their login fingerprints before advancing.

This layout requires the snapshot for every folder. Preserve older histories and their backups. A single head
snapshot cannot recover the contracts of earlier generations. For a v1 installation, draft a separate format migration with
`grizzle migrate cross grizzle.config.ts <root> --from <v1 migrations directory>`. Review the generated SQL and
verify it on a populated copy before applying the folder. An ordinary draft cannot reconstruct earlier snapshots.

See [the cutover decisions](docs/next-cut.md) and [the contribution guide](CONTRIBUTING.md).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
