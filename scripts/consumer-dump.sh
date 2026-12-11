#!/bin/bash
# Consumer compare: qti-pie's generated migrations under grizzle at two revisions, diffed.
# usage: scripts/consumer-dump.sh side <name> <grizzle-sha> <workdir> <qti-pie-sha>
#                                                                  a copy of qti-pie <qti-pie-sha> at grizzle <sha>,
#                                                                  installed (the cutover's base: REPIN-5 44fb5e6d)
#        consumer-dump.sh clone <from> <to> <to-sha> <workdir>     <to> as <from>, its grizzle moved to <to-sha>
#        consumer-dump.sh generate <name> <workdir>                every grizzle config's migrations, generated anew
#        consumer-dump.sh diff <workdir>                           base's against new's
# Each side is a plain copy (ext4 on both sides, so no reflink: `cp -a`); never git or jj in ~/Documents/qti-pie or
# the copies, qti-pie's revision read from its .git files alone. A side's vendor/grizzle is set aside and replaced by
# grizzle's tree at one revision (`git archive` of the grizzle store), its own vendor/toolchain kept, and installed
# once online at qti-pie's lockfile (`--frozen-lockfile`, its release-age policy kept); a clone copies an installed
# side and rewrites only the files grizzle changes between the two revisions, so no package manifest moves. Generating
# sets each config's migrations folder aside first, so each is generated from nothing.
#
# A side's copy of qti-pie's sources is restated to its grizzle's public API (restate, below): qti-pie's checkout is
# pinned to an older grizzle, so a side at a grizzle that changed a spelling qti-pie writes holds the new spelling, and
# its configs load, and one at a grizzle that refuses a key qti-pie's checkout states holds the bound qti-pie declares
# at its repin (SET_FIELD_KEY). Restating only rewrites the copy, never ~/Documents/qti-pie.
#
# Fails loudly: generate exits 1 and prints <config>-FAILED with its log's tail when a config does not load or
# generate, and diff compares a config only when both sides generated it (their <side>-<config>.ok markers), printing
# <CONFIG>-NOT-COMPARED and exiting 1 otherwise, never a diff of two missing folders.
#
# Its helpers (the restate-* rewriters and qti-pie-cat-total.diff) are committed beside it, in scripts/consumer-dump/,
# read from the folder this script runs from. The grizzle revisions are read from the grizzle object store every
# workspace shares (G, read only, never its working copy); the qti-pie and toolchain mirrors and the qti-pie source
# trees under ~/.cache/grizzle are caches it makes again when they are missing.
# Every variable is a sha, a name, or a path under $HOME or a lane's workdir, none holding a blank, so they stand unquoted.
# shellcheck disable=SC2086
set -u
H=$(dirname "$(readlink -f "$0")")/consumer-dump
G=$HOME/Documents/grizzle
# qti-pie's sources come from consumer-dump's own mirror of its origin at the sha a side names, never from
# ~/Documents/qti-pie, whose checkout another session may hold at any revision: a side's tree is the sha's archive
# (QSRC/<sha>) with vendor/toolchain the toolchain mirror's archive at qti-pie's gitlink; vendor/grizzle is the side's.
# Q is the tree of the side's qti-pie sha, set per command below (a clone and a generate read it from <workdir>/<side>.qti).
QMIRROR=$HOME/.cache/grizzle/qti-pie.git
TMIRROR=$HOME/.cache/grizzle/toolchain.git
QSRC=$HOME/.cache/grizzle/qti-pie-src
Q=
# qtiTree <sha>: the qti-pie source tree at <sha> (fetched into the mirrors first if either lacks it), its path printed.
qtiTree() {
	q=$1
	[ -d $QMIRROR ] || git clone -q --bare https://github.com/superbuilders/qti-pie.git $QMIRROR || return 1
	[ -d $TMIRROR ] || git clone -q --bare https://github.com/bjornpagen/toolchain.git $TMIRROR || return 1
	# A sha on origin under any ref, a pin ref included, is fetched by itself (the full sha), else origin's branches are.
	git -C $QMIRROR cat-file -e "$q^{commit}" 2>/dev/null || git -C $QMIRROR fetch -q origin "$q" 2>/dev/null || git -C $QMIRROR fetch -q origin '+refs/heads/*:refs/heads/*' || return 1
	q=$(git -C $QMIRROR rev-parse --verify "$q^{commit}") || return 1
	if [ ! -e $QSRC/$q.ok ]; then
		[ -e $QSRC/$q ] && rm -r -- "${QSRC:?}/$q"
		mkdir -p $QSRC/$q
		git -C $QMIRROR archive $q | tar -x -C $QSRC/$q || return 1
		t=$(git -C $QMIRROR ls-tree $q vendor/toolchain | awk '{print $3}')
		git -C $TMIRROR cat-file -e "$t^{commit}" 2>/dev/null || git -C $TMIRROR fetch -q origin '+refs/heads/*:refs/heads/*' || return 1
		mkdir -p $QSRC/$q/vendor/toolchain
		git -C $TMIRROR archive $t | tar -x -C $QSRC/$q/vendor/toolchain || return 1
		echo $q > $QSRC/$q.ok
	fi
	echo $QSRC/$q
}

# grizzle 13066664 (fields.1 finding 2): domain takes its key as a value, domain(key, name, base, ...), where
# qti-pie's checkout writes domain<typeof key>()(name, base, ...).
DOMAIN_KEY=130666642e2ea55e586c4d7ae08826b87edb0ae5

# grizzle b178d293 (neon-r2 laws-model #9): a stored relation's key is judged as every UNIQUE the law model plans, so
# SetFieldName's key over (package, path, set, identifier), identifier an attribute's value of no byte bound, is refused
# (UnrepresentableKey) where qti-pie's checkout keys it as the attribute's text. qti-pie bounds it at its repin as it
# bounds every identifier a view keys: keyedIdentifier (pantry qti/limits.ts), identifierBytes, 503, its derived bound
# for a key of up to three identifiers beside a name and a path (the longest identifier its data holds is 83 bytes).
SET_FIELD_KEY=b178d293cdca36d7bfa82020d32d70732260147f
SET_FIELD_SOURCE=packages/pantry/src/qti/overlay-queries/declaration.ts

# grizzle 9391fc2d (O-VARIANT): a variant is a declaration a schema level lists, as a roster is, where qti-pie's
# checkout lists none, so the ledger's config is refused (MalformedDescription: variant QtiValue listed in a level of
# the schema, as a roster is; no level lists it). qti-pie lists it at its repin in the level whose relations store it:
# the Ledger level (ledger.ts), whose list opens with its rosters.
LISTED_VARIANTS=9391fc2d107de5f6c9352b35b6a7dff14ce199b9
# The commit at which attach delivers "array" | "one" and its "option" delivery is gone (O-PURGE2).
OPTION_GONE=27120fa41ae22ac213a25bbaa1fcc128cdd37740
LISTED_VARIANTS_SOURCE=packages/ledger/src/ledger.ts

# grizzle R3-COMPUTE (neon-r3 pub-compute#6): Num.numeric is deleted, Type.cast(x, g.numeric) the one door of a number's
# conversion into numeric, where qti-pie's checkout writes g.Num.numeric(x). Keyed by the tree: a grizzle whose public
# compute module has no Num.numeric takes the cast.
numNumericGone() {
	! git -C $G show $1:packages/engine/src/public/compute.ts | grep -q 'numeric: (a) => C.numeric(a)'
}

# The qti-pie sources that write g.Num.numeric, relative to its root.
numNumericSources() {
	(cd $Q && grep -rl --include=*.ts --exclude-dir=node_modules --exclude-dir=vendor 'g\.Num\.numeric(' .)
}

# The qti-pie sources that deliver an attachment "option", relative to its root.
optionSources() {
	(cd $Q && grep -rlE --include=*.ts --exclude-dir=node_modules --exclude-dir=vendor '\.attach\(' . | xargs grep -l '"option"')
}

# grizzle R3-RECORDS-FAMILIES (neon-r3 pub-units-families#7, pub-schema-api#9): tree(T, parent, at, children) takes T
# once, its root fields read off T's primary key, where qti-pie's checkout writes
# g.tree(g.on(T, parent, at), g.fin(T, children), { root: [...] }). Keyed by the tree: a grizzle whose tree builder
# takes the relation itself takes the new spelling.
treeSelf() {
	git -C $G show $1:packages/engine/src/schema/statements.ts | grep -q 'export const treeBuilder = <T, P extends string'
}

# The qti-pie sources that build a tree, relative to its root.
treeSources() {
	(cd $Q && grep -rl --include=*.ts --exclude-dir=node_modules --exclude-dir=vendor 'g\.tree(' .)
}

# grizzle R3-TEXT (neon-r3 pub-text-fields#1, #4): str.bytes(N) is a text of its own, a pattern's text within N is
# str.and(str.bytes(N), x), lexical(T) is str.matches(lexicalForm(T)), and numericTextMaxBytes leaves the public surface,
# where qti-pie's checkout writes g.str.bytes(N, x), g.lexical(T) and g.numericTextMaxBytes. Keyed by the tree: a grizzle
# whose text fields have str.matches takes the new spellings (restate-text.py).
textFieldsCut() {
	git -C $G show $1:packages/engine/src/text/field.ts | grep -q 'const matchesConstructor'
}

# The qti-pie sources that write g.str.bytes, g.lexical or g.numericTextMaxBytes, relative to its root.
textSources() {
	(cd $Q && grep -rlE --include=*.ts --exclude-dir=node_modules --exclude-dir=vendor 'g\.str\.bytes\(|g\.lexical\(|g\.numericTextMaxBytes' .)
}

# grizzle O-NULL 211ecc7e (C.at total): a generated field always holds its value, so it states no law and law(...) of it
# is refused, where qti-pie's checkout writes g.law(entry, g.generated(type, term)). Keyed by the tree: a grizzle whose
# law(...) takes no generated field (relation.ts holds no generatedFieldCopy) takes g.generated(type, term) alone.
generatedLawGone() {
	! git -C $G show $1:packages/engine/src/schema/relation.ts | grep -q 'export const generatedFieldCopy'
}

# The qti-pie sources that may state a law of a generated field: those writing both g.law( or the ledger's wrapper
# named( (ledger laws.ts, g.law of a catalog entry by name) and g.generated(.
generatedLawSources() {
	(cd $Q && grep -rlE --include=*.ts --exclude-dir=node_modules --exclude-dir=vendor 'g\.law\(|\bnamed\(' . | xargs grep -l 'g\.generated(')
}

# grizzle 211ecc7e (O-NULL): C.at is total, a closed read compiled only at a key proved held, else refused
# (PartialOperation held). qti-pie's own conversions (lane O-NULL-QTI's branch, Logic.when / Logic.whenHolds over
# C.has at 49 pantry sites) are semantic rewrites no pattern restates, so the restate applies that branch's diff, kept
# beside this script. Keyed by the tree: a grizzle whose typing proves a closed read's key (heldKey) takes the diff.
CAT_TOTAL_DIFF=$H/qti-pie-cat-total.diff
catTotal() {
	git -C $G show $1:packages/engine/src/scalar/compute/typing.ts | grep -q 'this.heldKey(desc.relation, key, heading)'
}

# The qti-pie sources the C.at diff rewrites, relative to its root; none while no diff is kept.
catTotalSources() {
	[ -f $CAT_TOTAL_DIFF ] && sed -n 's|^+++ b/||p' $CAT_TOTAL_DIFF
	true
}

# grizzle R3-TEXT b260f280 (neon-r3 docs-limits#b13): a counted repetition takes any bound, and 255 lives in the ARE
# printer alone (grizzle-text regex/print.ts areMaxRepeat), where qti-pie's checkout imports regexMaxRepeat from
# regex/parse to split its counts. Keyed by the tree: a grizzle-text whose print.ts exports areMaxRepeat and whose parse.ts
# exports no regexMaxRepeat reads it from print under the checkout's name, so qti-pie's split stays as written.
repeatCapMoved() {
	git -C $G show $1:packages/text/src/regex/print.ts | grep -q '^export const areMaxRepeat' &&
		! git -C $G show $1:packages/text/src/regex/parse.ts | grep -q 'export const regexMaxRepeat'
}

# The qti-pie sources that import regexMaxRepeat from grizzle-text's regex parser, relative to its root.
repeatSources() {
	(cd $Q && grep -rl --include=*.ts --exclude-dir=node_modules --exclude-dir=vendor 'import { regexMaxRepeat } from "@bjornpagen/grizzle-text/regex/parse"' .)
}

# The qti-pie sources that build a role or seal a unit, relative to its root.
roleSources() {
	(cd $Q && grep -rlE --include=*.ts --exclude-dir=node_modules --exclude-dir=vendor 'g\.role\(|g\.sealed\(' .)
}

# The qti-pie sources that write the old domain spelling, relative to its root.
domainSources() {
	(cd $Q && grep -rl --include=*.ts --include=*.mts --include=*.cts --include=*.tsx --exclude-dir=node_modules --exclude-dir=vendor 'domain<typeof ' .)
}

# grizzle R3-WORKLOAD (neon-r3 pub-workload#6.b): a clock binding's entry is a unit or { unit, keys }, and clocked takes
# two arguments, where qti-pie's checkout writes clocked(X, { n: "unit" }, { n: key }). Keyed by the tree: a grizzle whose
# clockedMember refuses a third argument takes clocked(X, { n: { unit: "unit", keys: [key] } }).
clockEntries() {
	git -C $G show $1:packages/engine/src/program/workload/value.ts | grep -q 'clocked(program, binding): two arguments'
}

# The qti-pie sources that pass a clocked member a keys record, relative to its root.
clockSources() {
	(cd $Q && grep -rlzP --include=*.ts --exclude-dir=node_modules --exclude-dir=vendor '\{\s*\w+:\s*"(?:micros|millis)"\s*\},\s*\{\s*\w+:\s*\w+\s*,?\s*\},?\s*\)' .)
}

# grizzle FOLD-REDESIGN (neon-r3 pub-schema-api#8): fold takes what its family does not fix,
# fold(family, Monoid.m, members, { value, running, ends }), where qti-pie's checkout writes
# fold(family, Monoid.m, on(member, ...group, value, ...pairs), on(owner, ...key, ...ends)). No text rewrite knows a
# family's group, so restate-fold.mjs reads each call's syntax (TypeScript 5's parser, qti-pie's own, read only): the
# group is as long as the owner's key, the end side's terms less one per plane, the family's kind (a counted family
# names no running values) is read off its declaration, and the members off the step's select(...). Keyed by the tree: a
# grizzle whose fold builder takes members takes the new spelling.
foldParts() {
	git -C $G show $1:packages/engine/src/schema/statements.ts | grep -q 'export const foldBuilder = <Fa, M, Mm, P>('
}

# The qti-pie sources that fold a family, relative to its root.
foldSources() {
	(cd $Q && grep -rl --include=*.ts --exclude-dir=node_modules --exclude-dir=vendor 'g\.fold(' .)
}

# grizzle R3-RULES (neon-r3 pub-laws#1 + pub-laws#6): Logic is the one spelling of a comparison and a connective and
# param the free one, where qti-pie's checkout writes r.eq(..), r.param(..) and a row check's row.eq(..). Keyed by the
# tree: a grizzle with query/build/logic.ts takes g.Logic.eq(..), g.param(..) and g.Text.charLength(..)
# (restate-logic.mjs, TypeScript 5's parser, qti-pie's own, read only).
logicOnly() {
	git -C $G cat-file -e $1:packages/engine/src/query/build/logic.ts 2>/dev/null
}

# The qti-pie sources that compare, connect or take a parameter on a callback's parameter, relative to its root.
logicSources() {
	(cd $Q && grep -rlE --include=*.ts --exclude-dir=node_modules --exclude-dir=vendor '\b[a-z][A-Za-z0-9_]*\.(eq|ne|lt|le|gt|ge|between|in|and|or|not|param|charLength|octetLength|utf16Length)\(' packages apps 2>/dev/null)
}

# restate <copy> <grizzle-sha>: the copy's sources in the spelling grizzle <sha> takes: at or after DOMAIN_KEY each
# domain<typeof k>()( is domain(k, ; before it, the checkout's own file.
# Every qti-pie source some restate rewrites, relative to its root, each once (`./` stripped, so one file is one path).
# grizzle CONN-LIMIT (06bc763c): a login's options are required and state its connection limit, login(base, name,
# roles, { connections, workload }). Keyed by the tree: a grizzle whose login module exports loginConnections takes it.
# qti-pie states its limits at its repin; the copy states 20 for each.
loginLimits() {
	git -C $G show $1:packages/engine/src/program/workload/login.ts | grep -q 'export const loginConnections'
}

# grizzle d9f6874d (CONN-SLA): every login states its sla, login(base, name, roles, { connections, sla, workload }),
# where qti-pie's checkout states none. restate-sla.mjs (TypeScript 5's parser) gives each login of the copy its own
# row of SLAS by declared name, right after its connections; a login of no row fails the restate. Keyed by the tree: at
# or after LOGIN_SLA.
LOGIN_SLA=d9f6874d

# configsOf <tree>: every grizzle config of a qti-pie tree, a package's grizzle.config.ts or grizzle.<name>.config.ts,
# relative to the tree's root, in one order.
configsOf() {
	(cd $1 && find packages -mindepth 2 -maxdepth 2 \( -name 'grizzle.config.ts' -o -name 'grizzle.*.config.ts' \) | sort)
}
# configName <config>: its package's name, and for grizzle.<name>.config.ts that name after a dash (ledger-result).
configName() {
	local pkg file
	pkg=$(basename $(dirname $1))
	file=$(basename $1)
	if [ $file = grizzle.config.ts ]; then echo $pkg; else file=${file#grizzle.}; echo $pkg-${file%.config.ts}; fi
}
# migrationsOf <tree> <config>: the migrations folder the config states, relative to the tree's root, read by loading the
# config as grizzle generate does (its default export's `migrations`, relative to its package or absolute).
migrationsOf() {
	local dir
	dir=$(cd $1/$(dirname $2) && node -e 'import(process.argv[1]).then((m) => { const d = m.default.migrations; if (typeof d !== "string" || d === "") process.exit(1); console.log(require("node:path").resolve(d)) }, () => process.exit(1))' $1/$2 2>/dev/null) || return 1
	case $dir in
	$1/*) echo ${dir#$1/} ;;
	*) return 1 ;;
	esac
}

# The qti-pie sources that declare a login, relative to its root.
loginSources() {
	(cd $Q && grep -rl --include=*.ts --exclude-dir=node_modules --exclude-dir=vendor 'g\.login(' .)
}

# grizzle e693c56f (BUILDER-ARITY): every builder refuses an argument count its types forbid, where qti-pie's checkout
# writes g.Range.lower/upper(range, Endpoint), the endpoint type an argument the builder never read: the copy drops it,
# so the restate is meaning-preserving. Keyed by the tree: at or after BUILDER_ARITY.
BUILDER_ARITY=e693c56f97
rangeEndpointSources() {
	(cd $Q && grep -rlE --include=*.ts --exclude-dir=node_modules --exclude-dir=vendor 'g\.Range\.(lower|upper)\(' packages 2>/dev/null)
}

# grizzle 8e80e2d2: a password transport states its routing, where qti-pie REPIN-5's pantry connection states none:
# the copy routes it direct, as qti-pie states it at its repin. Keyed by the tree: a grizzle whose transport types name
# routing; applied only to a transport that carries its credential and states no routing.
ROUTING_SOURCE=packages/pantry/src/db/connection.ts
routingRequired() {
	git -C $G merge-base --is-ancestor 8e80e2d2 $1 2>/dev/null
}

# grizzle 7626caab (pub-fields-scalars#3): a variant arm field of g.instant is refused, where qti-pie's ledger writes
# Submission's save arm `at: g.instant`, an arm's instant having always meant stored: the copy writes g.instant.stored.
INSTANT_ARM=7626caab
# The qti-pie sources whose g.variant(...) arms write a g.instant field (ledger's Submission, PriorGrade, part-clock).
instantArmSources() {
	(cd $Q && grep -rlE --include=*.ts --exclude-dir=node_modules --exclude-dir=vendor 'g\.variant\(' packages 2>/dev/null | xargs -r grep -l 'g\.instant\b')
}

# grizzle ADVICE-OFF: a configuration states whether its database has pg_plan_advice, planAdvice: "pinned" | "absent",
# required. qti-pie's configs state it at its repin; the copy states "pinned", today's advice. Keyed by the tree: a grizzle
# whose configuration settings name planAdvice takes it.
planAdviceSetting() {
	git -C $G show $1:packages/grizzle/src/cli/errors.ts | grep -q '^	"planAdvice",$'
}

# The qti-pie configurations, relative to its root: every source that states rolePrefixBytes in a configuration.
configSources() {
	(cd $Q && grep -rlE --include=*.ts --exclude-dir=node_modules --exclude-dir=vendor '^\s*rolePrefixBytes: ' packages apps 2>/dev/null)
}

# grizzle 2d5190d6 (UNIT-BORROW): every unit states how its calls borrow it, g.unit(name, heading, "keyed" | "bulk") and
# g.unit.sealed(name, heading, "keyed" | "bulk"), where qti-pie's checkout writes two arguments, which borrowed by key.
# restate-unit.mjs (TypeScript 5's parser, qti-pie's own, read only) gives each such call its third: "bulk" for the units
# qti-pie states bulk at its repin, by declared name (UNIT_BULK), "keyed", today's per-key borrow, for every other. A
# bulk name the side's qti-pie declares no unit of is reported, informational, but one of UNIT_BULK_REQUIRED fails the
# restate. Keyed by the tree: at or after UNIT_BORROW.
UNIT_BORROW=2d5190d6
UNIT_BULK="TimebackKey CatRegistration"
UNIT_BULK_REQUIRED="TimebackKey"
# The qti-pie sources that declare a unit, relative to its root.
unitSources() {
	(cd $Q && grep -rlE --include=*.ts --exclude-dir=node_modules --exclude-dir=vendor 'g\.unit(\.sealed)?\(' packages apps 2>/dev/null)
}

restatedSources() {
	{ unitSources; configSources; loginSources; domainSources; numNumericSources; roleSources; optionSources; treeSources; textSources; repeatSources; generatedLawSources; catTotalSources; clockSources; foldSources; logicSources; rangeEndpointSources; echo $SET_FIELD_SOURCE; echo $LISTED_VARIANTS_SOURCE; echo $ROUTING_SOURCE; instantArmSources; } | sed 's|^\./||' | sort -u
}

# newer <key> <sha>: grizzle <sha> holds <key> and the grizzle qti-pie pins (QG) does not.
newer() {
	git -C $G merge-base --is-ancestor $1 $2 && ! git -C $G merge-base --is-ancestor $1 $QG
}

# typescript5: a TypeScript 5 parser (typescript.js; 7 ships no JS API), which restate-fold.mjs and restate-logic.mjs
# read a copy's syntax with, its path printed. qti-pie installs TypeScript 7 alone, so it is installed once, 5.9.3, the
# last 5.x, exactly (the parser decides each restate, so a remade cache restates alike), into TS5: a cache, made beside
# its place and renamed into it whole, made again when it is missing; RESTATE-FAILED where no parser stands there after.
TS5=$HOME/.cache/grizzle/typescript5
typescript5() {
	if [ ! -e $TS5/node_modules/typescript/lib/typescript.js ]; then
		making=$TS5.making-$$
		if ! { mkdir -p $making && echo '{}' > $making/package.json && (cd $making && pnpm add --save-exact typescript@5.9.3 > install.log 2>&1); }; then
			echo "RESTATE-FAILED: TypeScript 5 could not be installed ($making/install.log)" >&2
			return 1
		fi
		mv -T $making $TS5 2>/dev/null || rm -r -- $making
	fi
	[ -f $TS5/node_modules/typescript/lib/typescript.js ] || { echo "RESTATE-FAILED: no TypeScript 5 parser at $TS5" >&2; return 1; }
	echo $TS5/node_modules/typescript/lib/typescript.js
}

restate() {
	C=$1
	sha=$2
	# QG: the grizzle qti-pie itself pins (its vendor/grizzle gitlink); a restate applies only where the side's grizzle
	# changed a spelling after QG, never one qti-pie's own repin already writes.
	QG=$(cut -d' ' -f5 $C.qti)
	{ [ -n "$QG" ] && git -C $G cat-file -e "$QG^{commit}"; } || { echo "RESTATE-FAILED: no qti-pie grizzle pin in $C.qti" >&2; return 1; }
	# Each source any restate rewrites, copied from the checkout once, first; every restate below then rewrites the copy
	# in place, so a file two restates touch (delivery.ts: a domain and a role) holds both, and a clone moving either
	# way across a restate starts from the checkout's own file. A source the checkout lacks (a fixed path or a kept diff's
	# file its layout moved) is no source of this tree: nothing is copied, and a restate of that path keeps it absent.
	restatedSources | while read -r path; do
		[ ! -e $Q/$path ] || cp $Q/$path $C/$path || exit 1
	done || return 1
	if newer $DOMAIN_KEY $sha; then
		domainSources | while read -r path; do
			sed -i -E 's/\bdomain<typeof ([A-Za-z_$][A-Za-z0-9_$]*)>\(\)\(/domain(\1, /g' $C/$path || exit 1
			if grep -q 'domain<typeof ' $C/$path; then
				echo "RESTATE-FAILED: $path still writes domain<typeof" >&2
				exit 1
			fi
			echo "restated $path: domain(key, ...)"
		done || return 1
	else
		domainSources | while read -r path; do
			echo "kept $path: domain<typeof key>()(...)"
		done || return 1
	fi
	# SetFieldName's identifier, keyed as qti-pie keys every identifier a view keys, at or after SET_FIELD_KEY; before it,
	# the checkout's own file.
	if [ ! -e $C/$SET_FIELD_SOURCE ]; then
		echo "kept $SET_FIELD_SOURCE: absent from this tree"
	elif grep -q 'keyedIdentifier(identifier)' $C/$SET_FIELD_SOURCE; then
		echo "kept $SET_FIELD_SOURCE: qti-pie keys SetFieldName's identifier itself"
	elif newer $SET_FIELD_KEY $sha; then
		sed -i -E 's/^( *)\.find\(\{ identifier, package: pkg, path, set, start \}\);$/\1.find({ identifier: keyedIdentifier(identifier), package: pkg, path, set, start });/' $C/$SET_FIELD_SOURCE || return 1
		sed -i -E '0,/^import \* as g from "@bjornpagen\/grizzle";$/s//import * as g from "@bjornpagen\/grizzle";\nimport { keyedIdentifier } from "#pantry\/qti\/limits.ts";/' $C/$SET_FIELD_SOURCE || return 1
		if ! grep -q 'identifier: keyedIdentifier(identifier), package: pkg, path, set, start' $C/$SET_FIELD_SOURCE || ! grep -q '^import { keyedIdentifier } from "#pantry/qti/limits.ts";$' $C/$SET_FIELD_SOURCE; then
			echo "RESTATE-FAILED: $SET_FIELD_SOURCE: SetFieldName's identifier not keyed" >&2
			return 1
		fi
		echo "restated $SET_FIELD_SOURCE: SetFieldName keys keyedIdentifier(identifier)"
	else
		echo "kept $SET_FIELD_SOURCE: SetFieldName keys identifier"
	fi
	if newer $BUILDER_ARITY $sha; then
		rangeEndpointSources | while read -r path; do
			perl -0pi -e 's/g\.Range\.(lower|upper)\(((?:[^(),]++|(\((?:[^()]++|(?3))*\)))+),\s*[A-Za-z_\$][A-Za-z0-9_\$.]*\s*\)/g.Range.$1($2)/g' $C/$path || exit 1
			if perl -0ne 'exit 1 if /g\.Range\.(?:lower|upper)\((?:[^(),]++|(\((?:[^()]++|(?1))*\)))+,/' $C/$path; then
				echo "restated $path: g.Range.lower/upper(range)"
			else
				echo "RESTATE-FAILED: $path still passes g.Range.lower/upper two arguments" >&2
				exit 1
			fi
		done || return 1
	fi
	# Only a transport that carries its credential (REPIN-5's shape) is routed; an older transport shape is kept as it
	# is, whatever the generate makes of it.
	if { routingRequired $sha && ! routingRequired $QG; } && [ -e $C/$ROUTING_SOURCE ] && grep -q 'credential: { kind: "password", password },' $C/$ROUTING_SOURCE && ! grep -q 'routing: { kind: ' $C/$ROUTING_SOURCE; then
		perl -0pi -e 's/(\n(\s*)credential: \{ kind: "password", password \},\n)/$1$2routing: { kind: "direct" },\n/' $C/$ROUTING_SOURCE || return 1
		grep -q 'routing: { kind: "direct" }' $C/$ROUTING_SOURCE || { echo "RESTATE-FAILED: $ROUTING_SOURCE: no password transport to route" >&2; return 1; }
		echo "restated $ROUTING_SOURCE: routing direct"
	fi
	if newer $INSTANT_ARM $sha; then
		instantArmSources | while read -r path; do
			perl -0pi -e 's{g\.variant(\(((?:[^()]++|(?1))*)\))}{my $a = $1; $a =~ s/g\.instant\b(?!\.)/g.instant.stored/g; "g.variant$a"}ge' $C/$path || exit 1
			if perl -0ne 'while (/g\.variant(\(((?:[^()]++|(?1))*)\))/g) { exit 1 if $1 =~ /g\.instant\b(?!\.)/ }' $C/$path; then
				echo "restated $path: a variant arm's g.instant as g.instant.stored"
			else
				echo "RESTATE-FAILED: $path still writes a variant arm g.instant" >&2
				exit 1
			fi
		done || return 1
	fi
	# g.Num.numeric(x) as g.Type.cast(x, g.numeric) where the grizzle has no Num.numeric; else the checkout's own file.
	numNumericSources | while read -r path; do
		if { numNumericGone $sha && ! numNumericGone $QG; }; then
			perl -0pi -e 's/g\.Num\.numeric(\(((?:[^()]++|(?1))*)\))/"g.Type.cast(" . ($2 =~ s{,\s*\z}{}r) . ", g.numeric)"/ge while /g\.Num\.numeric\(/' $C/$path || exit 1
			if grep -q 'g\.Num\.numeric(' $C/$path; then
				echo "RESTATE-FAILED: $path still writes g.Num.numeric" >&2
				exit 1
			fi
			echo "restated $path: g.Type.cast(x, g.numeric)"
		fi
	done || return 1
	# g.role's options record as its definition, { writes, contexts, scope }, and g.sealed(g.unit(...)) as
	# g.unit.sealed(...), where the grizzle's types state RoleDefinition and unit.sealed (R3-SCHEMA-API); else the
	# checkout's own files.
	roleSources | while read -r path; do
		if git -C $G show $sha:packages/engine/src/types/schema/world.ts | grep -q 'export interface RoleDefinition' && ! git -C $G show $QG:packages/engine/src/types/schema/world.ts 2>/dev/null | grep -q 'export interface RoleDefinition'; then
			node $H/restate-role.mjs $C/$path || exit 1
		fi
		if git -C $G show $sha:packages/engine/src/schema/api.ts | grep -q 'readonly sealed: typeof sealedUnit' && ! git -C $G show $QG:packages/engine/src/schema/api.ts 2>/dev/null | grep -q 'readonly sealed: typeof sealedUnit'; then
			perl -0pi -e 's/g\.sealed\(g\.unit\(((?:[^()]++|\((?1)\))*)\)\)/g.unit.sealed($1)/g' $C/$path || exit 1
			if grep -q 'g\.sealed(' $C/$path; then
				echo "RESTATE-FAILED: $path still writes g.sealed" >&2
				exit 1
			fi
		fi
	done || return 1
	# Each attachment delivered "option" delivered "array" at or after OPTION_GONE: the measure of byte-identity, whose
	# migrations O-PURGE2 showed unmoved by it; qti-pie's own sites become "one" or an enum when it repins.
	if newer $OPTION_GONE $sha; then
		optionSources | while read -r path; do
			# An attachment nested in another's arguments is restated too (fix and bad recur into each one's arguments).
			perl -0pi -e 'sub fix { my $s = shift; $s =~ s{\.attach(\(((?:[^()]++|(?1))*)\))}{my $a=fix($2); $a =~ s/,(\s*)"option"(\s*,?\s*)\z/,$1"array"$2/; ".attach($a)"}ge; $s } $_ = fix($_)' $C/$path || exit 1
			if perl -0ne 'sub bad { my $s = shift; while ($s =~ /\.attach(\(((?:[^()]++|(?1))*)\))/g) { my $a = $2; return 1 if $a =~ /,\s*"option"\s*,?\s*\z/ || bad($a) } 0 } exit 1 if bad($_)' $C/$path; then
				echo "restated $path: attach delivers \"array\""
			else
				echo "RESTATE-FAILED: $path still delivers an attachment \"option\"" >&2
				exit 1
			fi
		done || return 1
	fi
	# g.tree(g.on(T, p, a), g.fin(T, c), { root: [...] }) as g.tree(T, p, a, c) where the grizzle's tree takes T once.
	if { treeSelf $sha && ! treeSelf $QG; }; then
		treeSources | while read -r path; do
			perl -0pi -e 's/g\.tree\(\s*g\.on\(\s*([A-Za-z_\$][A-Za-z0-9_\$]*)\s*,\s*("[^"]+")\s*,\s*("[^"]+")\s*\)\s*,\s*g\.fin\(\s*\1\s*,\s*("[^"]+")\s*\)\s*,\s*\{\s*root:\s*\[[^\]]*\]\s*,?\s*\}\s*,?\s*\)/g.tree($1, $2, $3, $4)/g' $C/$path || exit 1
			if grep -q 'g\.tree(g\.on(' $C/$path || grep -Pzq 'g\.tree\(\s*g\.on\(' $C/$path; then
				echo "RESTATE-FAILED: $path still writes g.tree(g.on(...), ...)" >&2
				exit 1
			fi
			echo "restated $path: g.tree(T, parent, at, children)"
		done || return 1
	fi
	# str.and(str.bytes(N), x), str.matches(lexicalForm(T)) and 16384 where the grizzle's text fields have str.matches.
	if { textFieldsCut $sha && ! textFieldsCut $QG; }; then
		textSources | while read -r path; do
			python3 -I $H/restate-text.py $C/$path || exit 1
		done || return 1
	fi
	# g.law(entry, g.generated(type, term)) as g.generated(type, term) where the grizzle's law(...) takes no generated
	# field (generatedLawGone); else the checkout's own files.
	if { generatedLawGone $sha && ! generatedLawGone $QG; }; then
		generatedLawSources | while read -r path; do
			perl -0pi -e 's/(?:g\.law|\bnamed)\(\s*(?:[^(),]++|(?&p))+\s*,\s*(g\.generated(?&p))\s*,?\s*\)(?(DEFINE)(?<p>\((?:[^()]++|(?&p))*\)))/$1/g' $C/$path || exit 1
			if perl -0ne 'exit 1 if /(?:g\.law|\bnamed)\(\s*(?:[^(),]++|(?&p))+\s*,\s*g\.generated\((?(DEFINE)(?<p>\((?:[^()]++|(?&p))*\)))/' $C/$path; then
				echo "restated $path: g.generated(type, term), no law"
			else
				echo "RESTATE-FAILED: $path still states law(...) of a generated field" >&2
				exit 1
			fi
		done || return 1
	fi
	# qti-pie's C.at conversions where the grizzle's C.at is total (catTotal), applied last, over every restate above:
	# the diff must apply whole, or the side is not comparable.
	if { catTotal $sha && ! catTotal $QG; }; then
		if [ ! -f $CAT_TOTAL_DIFF ]; then
			echo "RESTATE-FAILED: C.at is total at $sha and no diff is kept at $CAT_TOTAL_DIFF" >&2
			return 1
		fi
		if ! patch -p1 -d $C --forward --batch --silent < $CAT_TOTAL_DIFF; then
			echo "RESTATE-FAILED: $CAT_TOTAL_DIFF does not apply" >&2
			return 1
		fi
		echo "restated $(catTotalSources | wc -l) sources: C.at under C.has (O-NULL-QTI)"
	fi
	# fold(family, Monoid.m, members, { value, running, ends }) where the grizzle's fold takes members; else the checkout's.
	# After the C.at diff, whose hunks read the checkout's fold calls.
	if { foldParts $sha && ! foldParts $QG; }; then
		ts=$(typescript5) || return 1
		foldSources | while read -r path; do
			RESTATE_TS=$ts node $H/restate-fold.mjs $C/$path > /dev/null || { echo "RESTATE-FAILED: $path: a fold restate-fold.mjs cannot read" >&2; exit 1; }
			if grep -Pzq 'g\.fold\(\s*[A-Za-z_$][A-Za-z0-9_$]*\s*,\s*g\.Monoid\.[a-z]+\s*,\s*g\.on\(' $C/$path; then
				echo "RESTATE-FAILED: $path still writes g.fold(family, monoid, g.on(...), g.on(...))" >&2
				exit 1
			fi
			echo "restated $path: g.fold(family, monoid, members, parts)"
		done || return 1
	fi
	# regexMaxRepeat read from grizzle-text's printer, areMaxRepeat, where the parser no longer exports it.
	if { repeatCapMoved $sha && ! repeatCapMoved $QG; }; then
		repeatSources | while read -r path; do
			sed -i 's|^import { regexMaxRepeat } from "@bjornpagen/grizzle-text/regex/parse";$|import { areMaxRepeat as regexMaxRepeat } from "@bjornpagen/grizzle-text/regex/print";|' $C/$path || exit 1
			if grep -q 'import { regexMaxRepeat } from "@bjornpagen/grizzle-text/regex/parse"' $C/$path; then
				echo "RESTATE-FAILED: $path still imports regexMaxRepeat from regex/parse" >&2
				exit 1
			fi
			echo "restated $path: areMaxRepeat as regexMaxRepeat"
		done || return 1
	fi
	# QtiValue listed in the Ledger level at or after LISTED_VARIANTS; before it, the checkout's own file.
	if [ ! -e $C/$LISTED_VARIANTS_SOURCE ]; then
		echo "kept $LISTED_VARIANTS_SOURCE: absent from this tree"
	elif newer $LISTED_VARIANTS $sha; then
		perl -0pi -e 's/(\n  return g\.schema\.extend\(\n    \[qti\],\n    "Ledger",\n    \[\n)/$1      QtiValue,\n/' $C/$LISTED_VARIANTS_SOURCE || return 1
		if ! grep -Pzq '"Ledger",\n    \[\n      QtiValue,\n' $C/$LISTED_VARIANTS_SOURCE; then
			echo "RESTATE-FAILED: $LISTED_VARIANTS_SOURCE: QtiValue not listed in the Ledger level" >&2
			return 1
		fi
		echo "restated $LISTED_VARIANTS_SOURCE: the Ledger level lists QtiValue"
	else
		echo "kept $LISTED_VARIANTS_SOURCE: no level lists a variant"
	fi
	# Each configuration states planAdvice "pinned" where the grizzle requires it (planAdviceSetting).
	if { planAdviceSetting $sha && ! planAdviceSetting $QG; }; then
		configSources | while read -r path; do
			grep -q 'planAdvice:' $C/$path && continue
			perl -pi -e 's/^(\s*)(rolePrefixBytes: .*,)$/$1$2\n$1planAdvice: "pinned",/' $C/$path || exit 1
			grep -q 'planAdvice: "pinned",' $C/$path || { echo "RESTATE-FAILED: $path states no planAdvice" >&2; exit 1; }
			echo "restated $path: planAdvice \"pinned\""
		done || return 1
	fi
	# Each login's options state its connection limit where the grizzle takes it (loginLimits); else the checkout's own.
	if { loginLimits $sha && ! loginLimits $QG; }; then
		loginSources | while read -r path; do
			python3 -I $H/restate-login.py $C/$path 20 || exit 1
			echo "restated $path: login(..., { connections: 20, workload })"
		done || return 1
	fi
	# Each login's options state its sla where the grizzle takes it (LOGIN_SLA); else the checkout's own files.
	if newer $LOGIN_SLA $sha; then
		ts=$(typescript5) || return 1
		(cd $C && RESTATE_TS=$ts RESTATE_SHA=$(basename $Q) node $H/restate-sla.mjs $(loginSources)) || { echo "RESTATE-FAILED: restate-sla.mjs" >&2; return 1; }
		echo "restated $(loginSources | wc -l) sources: login(..., { connections, sla, workload })"
	fi
	# Each clocked member's keys in its binding's entry, { unit, keys }, where the grizzle takes them so; else the
	# checkout's own files.
	if { clockEntries $sha && ! clockEntries $QG; }; then
		clockSources | while read -r path; do
			perl -0pi -e 's/\{\s*(\w+):\s*"(micros|millis)"\s*\},\s*\{\s*\1:\s*(\w+)\s*,?\s*\},?(\s*)\)/{ $1: { unit: "$2", keys: [$3] } },$4)/g' $C/$path || exit 1
			if grep -Pzq '\{\s*\w+:\s*"(?:micros|millis)"\s*\},\s*\{\s*\w+:\s*\w+\s*,?\s*\},?\s*\)' $C/$path; then
				echo "RESTATE-FAILED: $path still passes clocked a keys record" >&2
				exit 1
			fi
			echo "restated $path: clocked entry { unit, keys }"
		done || return 1
	fi
	# Each unit's borrow, "keyed" or "bulk", where the grizzle takes it (UNIT_BORROW); else the checkout's own files.
	if newer $UNIT_BORROW $sha; then
		ts=$(typescript5) || return 1
		(cd $C && RESTATE_TS=$ts RESTATE_BULK="$UNIT_BULK" RESTATE_REQUIRED="$UNIT_BULK_REQUIRED" RESTATE_SHA=$(basename $Q) node $H/restate-unit.mjs $(unitSources)) || { echo "RESTATE-FAILED: restate-unit.mjs" >&2; return 1; }
		echo "restated $(unitSources | wc -l) sources: g.unit(name, heading, \"keyed\" | \"bulk\")"
	fi
	# g.Logic.<op>(..), g.param(..) and g.Text's lengths where the grizzle's rules and rows hold none (logicOnly); else the
	# checkout's own files.
	if { logicOnly $sha && ! logicOnly $QG; }; then
		ts=$(typescript5) || return 1
		logicSources | while read -r path; do
			RESTATE_TS=$ts node $H/restate-logic.mjs $C/$path || { echo "RESTATE-FAILED: $path: restate-logic.mjs" >&2; exit 1; }
		done || return 1
	fi
}

case $1 in
side)
	side=$2
	sha=$3
	W=$4
	[ $# -eq 5 ] || { echo "consumer-dump.sh side <name> <grizzle-sha> <workdir> <qti-pie-sha>: the qti-pie sha is required" >&2; exit 2; }
	C=$W/${side:?}
	mkdir -p $W
	Q=$(qtiTree $5) || { echo "$side: QTI-PIE-FETCH-FAILED $5"; exit 1; }
	echo "$side: qti-pie $(basename $Q) grizzle $(git -C $QMIRROR ls-tree "$(basename $Q)" vendor/grizzle | awk '{print $3}')" | tee $W/$side.qti
	[ -e $C ] && rm -r -- $C
	cp -a $Q $C || exit 1
	[ -e $C/vendor/grizzle ] && rm -r -- $C/vendor/grizzle
	mkdir -p $C/vendor/grizzle
	git -C $G archive $sha | tar -x -C $C/vendor/grizzle || exit 1
	# Installed before the restates, which read the copy's own TypeScript; the restates move no manifest.
	(cd $C && pnpm install --frozen-lockfile > $W/$side-install.log 2>&1) || { echo "$side: INSTALL-FAILED"; exit 1; }
	echo "$side: installed"
	restate $C $sha || { echo "$side: RESTATE-FAILED"; exit 1; }
	echo "$side: grizzle $sha" | tee $C.grizzle
	;;
clone)
	from=$2
	to=$3
	sha=$4
	W=$5
	Q=$QSRC/$(cut -d' ' -f3 $W/$from.qti)
	[ -e $Q ] || { echo "$to: no qti-pie tree for $from ($W/$from.qti)"; exit 1; }
	cp $W/$from.qti $W/$to.qti
	[ -e $W/$to ] && rm -r -- "${W:?}/${to:?}"
	cp -a $W/$from $W/$to || exit 1
	was=$(cut -d' ' -f3 $W/$from.grizzle)
	git -C $G diff --name-status --no-renames $was $sha | while read -r st path; do
		if [ "$st" = D ]; then
			rm -r -- $W/$to/vendor/grizzle/$path
		else
			mkdir -p "$W/$to/vendor/grizzle/$(dirname $path)"
			git -C $G show $sha:$path > $W/$to/vendor/grizzle/$path
		fi
		echo "$to: $st $path"
	done
	restate $W/$to $sha || { echo "$to: RESTATE-FAILED"; exit 1; }
	echo "$to: grizzle $sha" | tee $W/$to.grizzle
	;;
generate)
	side=$2
	W=$3
	C=$W/${side:?}
	failed=0
	rm -f $W/$side-*.ok $W/$side-*.dir
	# Every grizzle config of the side's qti-pie, read from its tree (configsOf), each generated anew into the migrations
	# folder the config itself states (migrationsOf), which is set aside first, so a package that gains a config is
	# generated and compared without an edit here.
	for config in $(configsOf $C); do
		name=$(configName $config)
		NAME=${name^^}
		pkg=$(dirname $config)
		if ! dir=$(migrationsOf $C $config); then
			failed=1
			echo "$side: $NAME-FAILED, its config states no migrations folder it could read ($config)"
			continue
		fi
		[ -e $C/$dir ] && rm -r -- "${C:?}/$dir"
		if (cd $C/$pkg && node $C/vendor/grizzle/packages/grizzle/src/cli/bin.ts generate $(basename $config) --name cmp > $W/$side-$name.log 2>&1) && [ -n "$(find $C/$dir -type f 2>/dev/null | head -1)" ]; then
			echo $dir > $W/$side-$name.dir
			touch $W/$side-$name.ok
			echo "$side: $name generated"
		else
			failed=1
			echo "$side: $NAME-FAILED, no migrations generated ($W/$side-$name.log):"
			tail -20 $W/$side-$name.log | sed 's/^/    /'
		fi
	done
	exit $failed
	;;
diff)
	W=$2
	failed=0
	echo "qti-pie: base $(cut -d' ' -f3 $W/base.qti 2>/dev/null || echo UNKNOWN), new $(cut -d' ' -f3 $W/new.qti 2>/dev/null || echo UNKNOWN); grizzle: base $(cut -d' ' -f3 $W/base.grizzle 2>/dev/null), new $(cut -d' ' -f3 $W/new.grizzle 2>/dev/null)"
	# Every config either side's tree holds (configsOf), so a config one side lacks is reported, never skipped.
	for name in $({ configsOf $W/base; configsOf $W/new; } | while read -r config; do configName $config; done | sort -u); do
		NAME=${name^^}
		if [ ! -e $W/base-$name.ok ] || [ ! -e $W/new-$name.ok ]; then
			failed=1
			echo "$NAME-NOT-COMPARED: base generated: $([ -e $W/base-$name.ok ] && echo yes || echo NO), new generated: $([ -e $W/new-$name.ok ] && echo yes || echo NO); see $W/base-$name.log and $W/new-$name.log"
			continue
		fi
		{ echo "# qti-pie base $(cut -d' ' -f3 $W/base.qti) new $(cut -d' ' -f3 $W/new.qti); grizzle base $(cut -d' ' -f3 $W/base.grizzle) new $(cut -d' ' -f3 $W/new.grizzle)"; diff -r $W/base/$(cat $W/base-$name.dir) $W/new/$(cat $W/new-$name.dir); } > $W/$name.diff
		st=$?
		if [ $st -gt 1 ]; then
			failed=1
			echo "$NAME-NOT-COMPARED: diff exited $st"
			continue
		fi
		echo "$NAME-DIFF $st $(wc -l < $W/$name.diff) lines, $(find $W/new/$(cat $W/new-$name.dir) -type f | wc -l) files"
	done
	exit $failed
	;;
*)
	echo "consumer-dump.sh: side, clone, generate or diff" >&2
	exit 2
	;;
esac
