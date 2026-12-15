#!/bin/bash
# shadowing.sh <build log>: no module the build checked binds a global's name implicitly. Idris warns "x is shadowing
# <global>" when it binds a lowercase name of a type as a fresh implicit while a global of that name is in scope: a
# type that meant the global (`Heading emptyRoster`) silently means any value instead. Each module the log shows
# Idris building holds exactly the warnings compiler/test/shadowing.bounds states for it (none for a module it does
# not name): one more fails the build (rename the binder, or the field it collides with), and one fewer fails it
# until the bound is lowered in the same commit, so the count only falls. A module taken from the content-addressed
# cache is not checked again: its source is the one checked when it was built.
set -euo pipefail
log=$1
bounds="$(dirname "${BASH_SOURCE[0]}")/shadowing.bounds"
declare -A bound counted
while read -r module n; do bound[$module]=$n; done < <(sed -e 's/#.*//' -e '/^[[:space:]]*$/d' "$bounds")
built=$( (grep -oE '^[0-9]+/[0-9]+: Building [A-Za-z0-9_.]+' "$log" || true) | awk '{print $3}' | sort -u)
# Every warning's module: the location line after its "is shadowing" lines, one count per shadowed name.
while read -r module; do counted[$module]=$(( ${counted[$module]:-0} + 1 )); done < <(
	awk '/ is shadowing /{n++} /^[A-Za-z0-9_.]+:[0-9]+:[0-9]+--[0-9]+:[0-9]+/{if(n){split($1,a,":"); for(i=0;i<n;i++) print a[1]; n=0}}' "$log")
status=0
for module in $built; do
	have=${counted[$module]:-0}
	may=${bound[$module]:-0}
	if [ "$have" -gt "$may" ]; then
		echo "idris: $module binds $have global names implicitly, past its bound of $may (compiler/test/shadowing.bounds): rename the binder" >&2
		grep -B4 "^$module:" "$log" | grep -E " is shadowing |^$module:" >&2 || true
		status=1
	elif [ "$have" -lt "$may" ]; then
		echo "idris: $module binds $have global names implicitly, below its bound of $may: lower it in compiler/test/shadowing.bounds" >&2
		status=1
	fi
done
exit $status
