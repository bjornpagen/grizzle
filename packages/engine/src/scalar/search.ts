import type { Brand } from "effect"
import { type Column, convertColumn } from "#compiler/core/decoder.ts"
import { malformedBy } from "#compiler/core/errors.ts"
import { captureLoc, SourceLoc } from "#compiler/core/loc.ts"
import type { Built, Phantom } from "#compiler/core/phantom.ts"
import {
	isTextSearchConfiguration,
	type TextQueryParser,
	type TextSearchConfiguration,
	textSearchConfigurations
} from "#compiler/ir/search.ts"
import { bareEnv, carrierSql, type Descriptor, defineField } from "#compiler/scalar/registry.ts"

/**
 * A search document as the host holds it: the text PostgreSQL prints for its tsvector (tsvectorout), its lexemes in
 * their one order, each with its positions and weights, under the brand "SearchDocument" and the configuration C it was
 * parsed under, an equality-only tag, so documents of two configurations are two types. The host reads one and never
 * makes one: a document is PostgreSQL's parse of a row's texts where it writes the row (ir/search.ts), stored only by a
 * generated field (searchDocument), and the brand is minted by a read's column alone, so no value a caller holds is
 * written as one.
 */
export type SearchDocument<C extends TextSearchConfiguration = TextSearchConfiguration> = string &
	Brand.Brand<"SearchDocument"> &
	Phantom<{ readonly configuration: C }>

/** A search document's descriptor: its configuration, and its column, which delivers the document's printed text. */
export interface SearchDescriptor<
	C extends TextSearchConfiguration
> extends Descriptor<"tsvector"> {
	readonly configuration: C
	readonly column: Column<SearchDocument<C>>
}

/**
 * The descriptor of a search document parsed under `configuration`, one of pg_catalog's (ir/search.ts): the type of
 * the generated field searchDocument makes, which PostgreSQL parses from its row's texts (public/fields.ts), whose
 * values a read delivers (SearchDocument). No parameter carries one, and no write states one. A JavaScript caller's
 * configuration outside the roster is MalformedDescription.
 */
export const searchDescriptor = <C extends TextSearchConfiguration>(
	configuration: C
): SearchDescriptor<C> => {
	if (!isTextSearchConfiguration(configuration)) {
		throw malformedBy(captureLoc("searchDocument", []), {
			kind: "declaration",
			fault: { kind: "searchConfiguration", configurations: textSearchConfigurations }
		})
	}
	return defineField(
		{},
		carrierSql.tsvector,
		{ kind: "search", configuration },
		{ configuration, column: convertColumn<SearchDocument<C>>({ carrier: "tsvector" }) },
		SourceLoc(`searchDocument(${configuration})`, []),
		bareEnv
	)
}

/**
 * A query of full text search as a builder makes it (scalar/compute/builders.ts textQueryOf): the parser that reads its
 * text into a tsquery under the configuration of the document a match or a rank meets (ir/search.ts TextQueryParser).
 * It is no term: no position but a match's or a rank's takes one, so no query is parsed where nothing reads it, and
 * none under another document's configuration. Its public type, with its text's parameters and origin, is types/search
 * TextQuery.
 */
export interface TextQueryValue extends Built {
	readonly parser: TextQueryParser
}
