# Den reference model

The model replays commands as facts. It checks task and task group invariants against the resulting trace independently of Grizzle’s compiler, SQL and worker runtime. The tests cover generated programs, concurrent workers and both workload families. The QTI sync workload checks that a failed page never advances the collection frontier.

From the workspace root, run `node_modules/.bin/toolchain-test run packages/den-model/test/*.test.ts`.

Adapted from `packages/den-model` in Bjorn Pagen's Den at `f8b62025b5c100e79a41867541804f5fcbbf72af`. Copyright © 2026 Bjorn Pagen. The [workspace 0BSD license](../../LICENSE) applies.
