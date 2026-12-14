# shellcheck shell=bash
# scripts/tree.sh, sourced by the scripts that check or land a lane's tree (scripts/gate.sh, scripts/land-push.sh).
# laneTree <script>: sets `top`, the toplevel of the repository of the current directory, and prints, as the script's
# first line, the tree it checks: that toplevel and its HEAD, whose working tree's changes it checks with it. It refuses
# (exit 2) the store checkout, a repository's main worktree while lane workspaces are linked to it (jj's default
# workspace, colocated, whose lanes are git's linked worktrees): lanes land without moving it, so its tree is no lane's
# and goes stale. A run from it checked that stale tree in the lane's name: on 2026-12-11 a lane's `systemd-run -d pnpm
# check` started in ~/Documents/grizzle, an agent's shell having returned there, and replayed that checkout's pass of
# 2026-12-07 as its own workspace's (CONTAIN-DISTINCT), where its workspace failed to typecheck.
laneTree() {
	top=$(git rev-parse --show-toplevel)
	local own common
	own=$(git -C "$top" rev-parse --path-format=absolute --git-dir)
	common=$(git -C "$top" rev-parse --path-format=absolute --git-common-dir)
	if [ "$own" = "$common" ] && [ -n "$(ls -A "$common/worktrees" 2> /dev/null)" ]; then
		echo "$1: $top is the store checkout its lane workspaces are linked to, which no landing moves, so it holds no lane's tree: run $1 from your own workspace (a unit: systemd-run --working-directory=<the workspace's absolute path>)" >&2
		exit 2
	fi
	echo "$1: checking $top at $(git -C "$top" rev-parse --short=12 HEAD) and its working tree's changes" >&2
}
