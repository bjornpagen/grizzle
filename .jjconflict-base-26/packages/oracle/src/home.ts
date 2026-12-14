/**
 * Where the oracle keeps what it lays out and what it reports, all under the account's cache (~/.cache/grizzle/oracle),
 * each made again from its commit when the cache is wiped:
 * - `tools/<commit>/` the reference commit's own scripts (consumer-copy.sh and the restater), the one way any checkout is
 *   laid out;
 * - `checkouts/<commit>/` a grizzle commit's checkout with its toolchain, installed at its own lockfile;
 * - `runs/<UTC stamp>-<tier>-<entry>/` one run's preparations, outputs and report.
 */
export interface Home {
	/** The account's home directory. */
	readonly user: string
	/** The oracle's own directory. */
	readonly root: string
	/** The checkout the oracle runs from: its git store holds the candidate's commit. */
	readonly checkout: string
	/** The account's runtime directory, where the PostgreSQL clusters' sockets are. */
	readonly runtime: string
	/** The oracle's process id, which every run's stamp carries, so two runs started in one second never meet. */
	readonly pid: number
}

export const toolsOf = (home: Home, commit: string): string => `${home.root}/tools/${commit}`

export const checkoutOf = (home: Home, commit: string): string => `${home.root}/checkouts/${commit}`

export const runOf = (home: Home, stamp: string, tier: string, entry: string): string =>
	`${home.root}/runs/${stamp}-${tier}-${entry}`
