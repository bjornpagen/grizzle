/**
 * grizzle's library: the SQL functions of its own that a scalar operation's SQL or a split's calls, each a constant of
 * parameters (sql/ast.ts CreateConstant) named by its definition's digest (physical/ddl/library.ts), which an
 * installation installs where its schema's persistent expressions call it: cutBefore and cutFrom, a text cut at the first of a set of characters (scalar/compute/registry.ts textCut); decodedPath, the path a percent-encoded URI path
 * spells, as an array of it or of none, which a decoded path's split reads (ir/physical.ts splitLibrary); enUsAl2Key, Aurora's en_US.UTF-8 key of a text (glibc 2.26-59.amzn2's order as bytes); isXsdPattern, whether a
 * text is an XML Schema 1.0 pattern (textIsXsdPattern); resolveReference, RFC 3986's resolution of a reference
 * against a base (textResolveReference); resolvedWithin, the same resolution as an array of its target where no `..`
 * climbs past the root of the path it walks, or of none, which a target within a base's split reads; textDigest, a text's SHA-256 (textSha256); and wall, a zone's wall clock at an
 * instant by PostgreSQL's tzdata (zoneWall), which an installation installs where a program of its served workload
 * calls it.
 */
export const libraryFns = [
	"cutBefore",
	"cutFrom",
	"decodedPath",
	"enUsAl2Key",
	"isXsdPattern",
	"resolveReference",
	"resolvedWithin",
	"textDigest",
	"wall"
] as const
export type LibraryFn = (typeof libraryFns)[number]
