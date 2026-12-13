import { dictionary, word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { computeKeptItems } from "#test/support/agreement/compute.ts"

/**
 * The kept cases, each a construct and what it reaches by construction, which a drawn case may miss: a closed relation
 * read, a translate whose image names no domain and one over a map typed string, an arithmetic and a pattern the engine
 * once disagreed on, a digest, a byte guard, one no text of its subject is within, a match's overlap, a branch reading
 * its subject outside its parameter, a guard's bounds of more digits than the term they are compared with holds, a
 * constant as a match's pattern, refused by both, alone and beside a branch's own fault, a fractional otherwise beside
 * a least scale, whose integrality the engine decides, a CASE and a LEAST or GREATEST of an exact value beside a plain
 * value of its family, each order, the facts a cast and Type.base carry of a constant and those a cast into a numeric
 * or a domain keeps of a divisor, a comparison of exact money beside plain money, each first, a literal first beside a
 * quotient TypeScript refuses in no Refusal's words, a literal first and a boolean listed in a branch beside a pattern
 * the engine refuses first, a read of Time.wall, a domain's lexical form, refused by both, a boolean high bound beside
 * a low bound of another type, refused for the boolean, and a match's branch reading its parameter beside its subject's
 * base.
 * A box of the source's own cases, each checked on every run.
 */
export const computeKept = finite(word(dictionary(computeKeptItems)))
