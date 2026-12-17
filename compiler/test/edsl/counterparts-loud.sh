#!/bin/bash
# compiler/test/edsl/counterparts.sh never exits silently: against a stub idris2 that fails at each of its steps (the
# counterpart program, the comparison, the compile-fail corpus), the script exits non-zero and its standard error names
# the step and shows what Idris printed (Idris prints its errors to standard output, which the script keeps). No real
# build: the stub stands for idris2.
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
t=$(mktemp -d)
trap 'rm -rf "$t"' EXIT
failed=0
fail() {
	echo "counterparts-loud: $*" >&2
	failed=1
}
# stub <mode>: an idris2 that, for --exec, fails (exec) or writes a description no counterpart matches (differs), or
# writes the committed one; and for --check, fails (check) or builds the module's binary.
stub() {
	cat > "$t/idris2" <<STUB
#!/bin/bash
mode=$1
case "\$*" in
	*--exec*)
		[ "\$mode" = exec ] && { echo "Error: stub could not build Counterpart.Main"; exit 1; }
		[ "\$mode" = differs ] && { echo '{"root":"Other"}'; exit 0; }
		cat "$here/counterparts/qti.desc.json"; echo
		[ "\$mode" = extra ] && echo "unexpected second answer"
		exit 0 ;;
	*--check*)
		[ "\$mode" = check ] && { echo "Error: stub refused Diagnostics.Edsl"; exit 1; }
		[ "\$mode" = missing ] && exit 0
		build=\$(echo "\$*" | sed 's/.*--build-dir \([^ ]*\).*/\1/')
		mkdir -p "\$build/ttc/v/Diagnostics" && : > "\$build/ttc/v/Diagnostics/Edsl.ttc"; exit 0 ;;
esac
STUB
	chmod +x "$t/idris2"
}
for mode in exec differs extra check missing; do
	stub "$mode"
	status=0
	"$here/counterparts.sh" "$t/idris2" > "$t/$mode.out" 2> "$t/$mode.err" || status=$?
	[ "$status" != 0 ] || fail "$mode: the script exited 0"
	grep -q "FAILED at step" "$t/$mode.err" || fail "$mode: the failure did not name its step: $(cat "$t/$mode.err")"
done
grep -q "stub could not build Counterpart.Main" "$t/exec.err" || fail "exec: Idris's output was not shown"
grep -q "not the TypeScript writer's" "$t/differs.err" || fail "differs: the mismatch was not said"
grep -q "not the TypeScript writer's" "$t/extra.err" || fail "extra: the extra line was not detected"
grep -q "stub refused Diagnostics.Edsl" "$t/check.err" || fail "check: Idris's output was not shown"
grep -q "Diagnostics.Edsl was not built" "$t/missing.err" || fail "missing: no compiled corpus was required"
stub pass
"$here/counterparts.sh" "$t/idris2" > "$t/pass.out" 2>&1 || fail "pass: the script failed against a passing stub: $(cat "$t/pass.out")"
[ "$failed" = 0 ] && echo "counterparts-loud: every failing step of counterparts.sh says what failed"
exit "$failed"
