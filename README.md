# grizzle

A relational compiler and Effect runtime for PostgreSQL 19. Schema modules describe relations as TypeScript
values. The Idris compiler checks their descriptions and produces SQL and typed clients.

1. Run `grizzle migrate new grizzle.config.ts <name>` to draft a change. Review and commit the entire
   `migrations/<key>/<n>_<name>/` folder. It holds the SQL, the resulting `snapshot.json` and any exported
   `interface.json`. Even a change with no SQL has a snapshot, so Git preserves every generation.
2. Run `grizzle generate grizzle.config.ts` to write the client modules, administration statements and documents.
   Applications import the generated `<m>.schema.g.js` beside each schema. The runtime uses node-postgres.
3. Run `grizzle check grizzle.config.ts` to verify generated files and that every installation's committed
   migration folder covers the current schema and compiled objects. Use `grizzle migrate grizzle.config.ts
   --lock-wait <seconds>` to apply the committed folders to the selected database in order, and run
   `grizzle ready grizzle.config.ts` before deploying a build to prove the target database already accepts its
   compiled contract.

Each installation advances independently. A generation serves its own contract and may retain its immediate
predecessor. A migration refuses a change that would strand a leased login. The command commits one folder at
a time and checks the database's accepted contracts and their login fingerprints before advancing.

Dropping a table, a type, a program or a principal that the previous generation still serves takes two folders.
Draft the first without the drop: delete the programs and principals that use the table and keep the table. It
drops nothing, so deployments of the previous generation keep calling. Draft the second with `grizzle migrate new
grizzle.config.ts <name> --contract --drop <schema>.<table>`: it retires the kept generation and drops the table
and whatever only it used. `grizzle migrate` applies it once the previous generation's deployments are gone and
their leases are drained, and refuses it (GZ0918) before. One folder that does both is refused (GZ0090) and names
this route.

A lease has no lifetime: it ends only when `grizzle drain grizzle.config.ts <deployment>...` ends it. Run it for
each deployment that is gone. PostgreSQL records nothing that tells a deployment that still serves from one that
is gone, so the command does not refuse one that still serves: that deployment leases again at its next cold
start, and once the folder that retires its generation is applied each of its calls is refused as stale.

This layout requires the snapshot for every folder. Preserve older histories and their backups. A single head
snapshot cannot recover the contracts of earlier generations. For a v1 installation, draft a separate format migration with
`grizzle migrate cross grizzle.config.ts <root> --from <v1 migrations directory>`. Review the generated SQL and
verify it on a populated copy before applying the folder. An ordinary draft cannot reconstruct earlier snapshots.

See [the cutover decisions](docs/next-cut.md) and [the contribution guide](CONTRIBUTING.md).
