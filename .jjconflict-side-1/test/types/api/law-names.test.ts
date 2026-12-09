/**
 * A schema's law names (test/types/api/law-names.ts): at every site law({ name, source }, declaration) declares an
 * entry, a statement's, a relation's, a field's type's, a generated field's, a domain's, a listed fragment's and a
 * level below's, the schema's LawNameOf is exactly the name declared; law(...) over an unsealed unit or int4, which
 * state no law, is refused; refusedBy over a refusal of its laws refuses a
 * name it does not declare; and a Db over its role fails with refusals whose own laws its names name. Each site is a cell
 * of the box; a batch's cells are one program. Oracle: the box's own declarations.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { lawNamesBox } from "#test/types/api/law-names.dictionary.ts"
import { lawNamesProgram } from "#test/types/api/law-names.ts"

/** Every site law(...) declares an entry at names the schema's laws by that name, and a Db's refusals by its names. */
export const lawNames = boxAgreement(finite(word(lawNamesBox)), {
	box: "every site a law's entry is declared at (a key, a check, a containment, a counted family, a sealed unit, a relation, a field's type, a generated field, a domain, a fragment's statement, a level below's), the two declarations stating no law (an unsealed unit, int4) refused, refusedBy's name, and a Db's once",
	situations: [],
	notes: () => [],
	program: lawNamesProgram,
	oracle: { kind: "specification", name: "the box's own declarations, one name at each site" },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/schema/schema.ts",
			original: '\t| Stated<PhantomOf<S>, "laws">\n',
			replacement: "",
			why: "A level's own statements' names are dropped, so every statement site's cell fails."
		},
		{
			file: "packages/engine/src/types/schema/schema.ts",
			original:
				'\treadonly [K in keyof Rs]: LawNameAt<Rs[K]> | FieldLawNames<Stated<Rs[K], "fields">>',
			replacement: "\treadonly [K in keyof Rs]: LawNameAt<Rs[K]>",
			why: "A field's type's, a generated field's and a domain's names are dropped, so their cells fail."
		},
		{
			file: "packages/engine/src/schema/api.ts",
			original:
				'? Refusal<"an unsealed unit states no law: the seal is a sealed unit\'s, law(entry, unit.sealed(name, heading))">',
			replacement: "? unknown",
			why: "law(...) admits an unsealed unit, which states no law, so the unsealed cell's refusal is unused."
		},
		{
			file: "packages/engine/src/schema/api.ts",
			original: "\t| TextField<string>\n",
			replacement: "\t| TextField<string>\n\t| FieldBase\n",
			why: "law(...) admits any field type, int4 among them, which states no law, so the plain type cell's refusal is unused."
		},
		{
			file: "packages/grizzle/src/adapter/types/db.ts",
			original: "\treadonly [K in keyof P]: MemberHandle<P[K], LawNamesOfRole<R>> &",
			replacement: "\treadonly [K in keyof P]: MemberHandle<P[K]> &",
			why: "A Db's refusals name its own laws by any text, so the db cell's refusal is wider than its schema's names."
		}
	]
})
