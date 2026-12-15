#!/bin/bash
# The retirement probe's output is exactly migrate/retire.expected (run from compiler/ddl/test after the gate built it).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
diff <("$here/../build/exec/grizzle-ddl-retire") "$here/retire.expected" && echo "retire: every diff holds"
