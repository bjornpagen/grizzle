/**
 * The layout of a migration folder's name, `<ordinal>_<name>`: the separator after its ordinal, and the one file name
 * the whole name must fit. A module of constants alone, so what states a name's bound (the command line's usage and the
 * migrations ledger's file name domain, deploy/ledger/ledger.ts fileNameDomainDdl) reads it without loading anything.
 */

/**
 * The longest file name the operating system states, NAME_MAX: a migration folder is one directory entry, created where
 * it is drafted and wherever its repository is checked out. Darwin's NAME_MAX, whose comment reads "max bytes in a file
 * name", is Linux's too (https://github.com/torvalds/linux/blob/v7.3/include/uapi/linux/limits.h#L12, "#define
 * NAME_MAX         255"). A file system may admit a longer name (pathconf's _PC_NAME_MAX); grizzle writes none longer.
 *
 * @limitKind published
 * @owner Darwin (xnu 12377.121.6), and Linux alike
 * @unit bytes
 * @scope one file name, a single path component such as a migration folder's name
 * @constraint compile-time constant
 * @source https://github.com/apple-oss-distributions/xnu/blob/xnu-12377.121.6/bsd/sys/syslimits.h#L103
 * @quote #define NAME_MAX 255
 * @verified 2026-11-05
 */
export const fileNameMaxBytes = 255

/** What separates a migration folder's ordinal from its name. */
export const folderSeparator = "_"
