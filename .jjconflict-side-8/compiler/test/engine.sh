#!/bin/bash
# The engine alone: every package of compiler/ built in dependency order and grizzle-compile answering, as the gate
# builds them (compiler/test/lib.sh), its test packages neither built nor run; what the oracle builds of a candidate
# commit before it packs its engine. compiler/compile/build/exec/grizzle-compile is the engine it leaves.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
build_engine
