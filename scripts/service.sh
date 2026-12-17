# shellcheck shell=bash
# runService <name> <slice> <working directory> <command> [args...]: the command run as a transient service of the
# account's manager (--wait --pipe --collect), its exit status the one the service's own shell writes to a file.
# systemd-run's status is never taken: it has answered 0 for a service that failed when it could not query the service
# under a loaded manager (its query of the service timed out, KILLS' K-GATE-11). A run that writes no
# status fails (status 125). Extra systemd-run properties are passed in the array RUN_SERVICE_PROPERTIES (each
# element one argument).
runService() {
	local name=$1 slice=$2 dir=$3 status ran
	shift 3
	if ! command -v systemd-run > /dev/null 2>&1; then
		local -a envs=()
		local expect_env=0 prop
		for prop in "${RUN_SERVICE_PROPERTIES[@]}"; do
			if [ "$expect_env" -eq 1 ]; then
				envs+=("$prop")
				expect_env=0
			elif [ "$prop" = "-E" ]; then
				expect_env=1
			elif [[ "$prop" == -E* ]]; then
				envs+=("${prop#-E}")
			fi
		done
		(
			cd "$dir"
			if [ "${#envs[@]}" -gt 0 ]; then
				exec env "${envs[@]}" "$@" < /dev/null
			else
				exec "$@" < /dev/null
			fi
		)
		return $?
	fi
	status=$(mktemp "${TMPDIR:-/tmp}/run-service.XXXXXX")
	systemd-run --user --collect --wait --pipe --quiet --slice="$slice" -u "$name" "${RUN_SERVICE_PROPERTIES[@]}" \
		--working-directory="$dir" /bin/sh -c 'status=$1; shift; "$@"; echo "$?" > "$status"' runService "$status" "$@" \
		< /dev/null || true
	ran=$(cat "$status")
	rm -f "$status"
	return "${ran:-125}"
}
