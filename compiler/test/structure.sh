#!/usr/bin/env bash
# A single package still has a direction. The named sections of its manifest
# put the foundation first, so a lower layer never imports a later one.
set -euo pipefail
cd "$(dirname "$0")/.."
source test/snapshot.sh
failed=0
if ! grep -q '^opts *= *"--total"$' grizzle.ipkg || ! grep -q '^sourcedir *= *"src"$' grizzle.ipkg; then
	echo 'structure: grizzle.ipkg must build src with --total' >&2
	exit 1
fi
if ! diff -u <(find src -name '*.idr' | sed -e 's|^src/||' -e 's|\.idr$||' -e 's|/|.|g' | sort) \
	<(modules_of grizzle.ipkg | sort); then
	echo "structure: list each module of src once in grizzle.ipkg" >&2
	failed=1
fi
awk '
	FNR == NR {
		if ($1 == "--" && $2 == "layer") { layer++; name[layer]=$3 }
		if ($1 == "modules" || $1 == ",") level[$NF]=layer
		next
	}
	$1 == "module" { here=$2 }
	$1 == "import" {
		there=($2=="public" ? $3 : $2)
		if (level[there] > level[here]) {
			print "structure: " here " (" name[level[here]] ") imports " there " (" name[level[there]] ")"
			bad=1
		}
	}
	END {
		if (name[1] != "core" || name[layer] != "compile" || !level["Main"]) {
			print "structure: missing layer boundaries in grizzle.ipkg"
			bad=1
		}
		exit bad
	}
' grizzle.ipkg $(find src -name '*.idr') || failed=1

# The tests are clients. Each executable has one owner, and no client source
# can fall out of the gate when a target is removed.
awk '
	/^#/ || !NF {next}
	NF < 4 || $1 !~ /^[a-z]+$/ || $2 !~ /^(run|built|proved)$/ ||
	($2 == "proved" ? $3 != "-" : ($3 !~ /^[a-z0-9-]+$/ || seen[$3]++)) {
		print "structure: invalid or duplicate target: " $0
		bad=1
	}
	END {exit bad}
' test/tests.list || failed=1
if ! diff -u <(find test/*/src -name '*.idr' ! -path 'test/edsl/*' | sort) \
	<(awk '!/^#/ {for (i=4;i<=NF;i++) {gsub(/\./,"/",$i);print "test/"$1"/src/"$i".idr"}}' test/tests.list | sort -u); then
	echo "structure: list all test modules in test/tests.list" >&2
	failed=1
fi
# Unary Nat division: each named function recurses once per unit of its dividend. Divide in Integer (`div`/`mod` on
# Integer, a machine operation) and cast back.
unary='\b(divNatNZ|modNatNZ|divCeilNZ|divCeil|divNat|modNat|divmodNatNZ)\b'
if hits=$(grep --include="*.idr" -rnE "$unary" src test/oracle/src); then
	echo "structure: unary Nat arithmetic, one step per unit of the dividend; divide in Integer and cast back:" >&2
	echo "$hits" >&2
	failed=1
fi

# A declaration count is the roster's (Schema.Env declarationCount, O(1)), never the length of a list of every
# declaration of the kind, built per call.
if hits=$(grep --include="*.idr" -rnE 'length \(?\$? ?\(?declarations ' src test/oracle/src); then
	echo "structure: a declaration count built as a list's length; read declarationCount (the roster's count) instead:" >&2
	echo "$hits" >&2
	failed=1
fi

# Soundness ratchet (F32): no escape hatches from totality or type soundness in compiler/src/.
# Strips line comments (-- / |||), block comments ({- ... -}) and string/char literals before scanning.
if hits=$(awk '
	BEGIN { in_block = 0 }
	FNR == 1 { in_block = 0 }
	{
		raw = $0
		line = $0
		out = ""
		i = 1
		n = length(line)
		in_str = 0
		while (i <= n) {
			c = substr(line, i, 1)
			c2 = (i < n) ? substr(line, i, 2) : ""
			if (in_block > 0) {
				if (c2 == "{-") { in_block++; i += 2; continue }
				if (c2 == "-}") { in_block--; i += 2; continue }
				i++; continue
			}
			if (in_str) {
				if (c == "\\" && i < n) { i += 2; continue }
				if (c == "\"") { in_str = 0 }
				i++; continue
			}
			if (c2 == "--" || substr(line, i, 3) == "|||") { break }
			if (c2 == "{-") { in_block++; i += 2; continue }
			if (substr(line, i, 3) == "\047\"\047") { i += 3; continue }
			if (substr(line, i, 4) == "\047\\\"\047") { i += 4; continue }
			if (c == "\"") { in_str = 1; i++; continue }
			out = out c
			i++
		}
		if (out ~ /(^|[^[:alnum:]_])(believe_me|prim__believe_me|unsafePerformIO|assert_total|assert_smaller)([^[:alnum:]_]|$)/ ||
		    out ~ /^[[:space:]]*%default[[:space:]]+partial([^[:alnum:]_]|$)/ ||
		    out ~ /^[[:space:]]*((public[[:space:]]+)?export[[:space:]]+)?(partial|postulate)([^[:alnum:]_]|$)/) {
			print FILENAME ":" FNR ":" raw
			bad = 1
		}
	}
	END { exit bad }
' $(find src -name '*.idr' | sort)); then
	:
else
	echo "structure: soundness or termination escape hatch forbidden in compiler/src/:" >&2
	echo "$hits" >&2
	failed=1
fi

# NO_SERIALIZABLE ratchet (S0): TxIsolation must stay singleton ReadCommitted, and no SQL literal in compiler/src/
# may emit ISOLATION LEVEL SERIALIZABLE.
if ! grep -q '^data TxIsolation = ReadCommitted$' src/Grizzle/Sql/Ast.idr; then
	echo "structure: Grizzle.Sql.Ast.TxIsolation must remain singleton ReadCommitted (SERIALIZABLE is banned)" >&2
	failed=1
fi
if hits=$(grep --include="*.idr" -rnE '"[^"]*ISOLATION LEVEL SERIALIZABLE[^"]*"' src); then
	echo "structure: ISOLATION LEVEL SERIALIZABLE is forbidden in compiler/src/:" >&2
	echo "$hits" >&2
	failed=1
fi

exit $failed
