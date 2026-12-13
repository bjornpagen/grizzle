#!/usr/bin/env bash
# grizzle-core's acceptance run: fetches its vectors (pinned by SHA-256) into ~/.cache/grizzle/vectors, builds
# grizzle-core and test/CoreTest.idr with the given idris2, and runs SHA-256 against NIST's CAVS byte vectors and NFC
# against Unicode 17.0's NormalizationTest.txt (PostgreSQL 19.0's Unicode version).
# Usage: compiler/core/test/run.sh <idris2>
set -euo pipefail
idris2=${1:?usage: run.sh <idris2>}
core=$(cd "$(dirname "$0")/.." && pwd)
vectors=${XDG_CACHE_HOME:-$HOME/.cache}/grizzle/vectors
mkdir -p "$vectors"

fetch() { # fetch <url> <file> <sha256>
	if ! echo "$3  $vectors/$2" | sha256sum --check --status 2>/dev/null; then
		curl -sSfL "$1" -o "$vectors/$2.part"
		echo "$3  $vectors/$2.part" | sha256sum --check --status || { echo "$2: digest mismatch" >&2; exit 1; }
		mv "$vectors/$2.part" "$vectors/$2"
	fi
}
fetch https://csrc.nist.gov/CSRC/media/Projects/Cryptographic-Algorithm-Validation-Program/documents/shs/shabytetestvectors.zip \
	shabytetestvectors.zip 929ef80b7b3418aca026643f6f248815913b60e01741a44bba9e118067f4c9b8
fetch https://www.unicode.org/Public/17.0.0/ucd/NormalizationTest.txt \
	NormalizationTest.txt 5019ffd530751a741900c849c0e010332f142a3612234639bd200b82138a87db
unzip -o -q "$vectors/shabytetestvectors.zip" -d "$vectors"

cd "$core"
"$idris2" --build grizzle-core.ipkg
cd test
IDRIS2_PATH="$core/build/ttc" "$idris2" CoreTest.idr -o core-test
./build/exec/core-test "$vectors/shabytetestvectors" "$vectors/NormalizationTest.txt"
