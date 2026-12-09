/** What the property of installation-map.test.ts reads: an installation of measure.fixtures.ts's schema, no live read. */

import { programsOf, schemaOf } from "#test/pg/served/measure.fixtures.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Generated, generatedTemplate } from "#test/support/install-migrate.ts"
import type { SubstrateTemplate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** The login's one program: measure.fixtures.ts's `grade`, a ChangeSet, so the installation holds no live source. */
const gradeOnly = (name: string) => ({ grade: programsOf(name).grade })

/** The installation, a template each case clones. */
export const mapTemplate: SubstrateTemplate<Generated> = generatedTemplate({
	declaredIn: import.meta,
	name: "installation_map",
	content: { programs: ["grade"] },
	build: (name) => {
		const base = schemaOf(name)
		return { schema: base, logins: [fullWorld(base, gradeOnly(name), []).server] }
	},
	ambient: ordinarySession
})

/** The served world over the installation's declared name. */
export const mappedWorldOf = (declared: string) =>
	fullWorld(schemaOf(declared), gradeOnly(declared), [])

/** The schema under `declared`. */
export const mappedSchemaOf = schemaOf
