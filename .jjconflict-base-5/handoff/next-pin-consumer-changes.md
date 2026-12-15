# Consumer changes at the next pin

## A generated field always has a value: its law, its refusal and its NULL are gone

`C.at(field, k…)` compiles only at a key its closed relation is proved to hold, so a generated field's term has a value
at every row. Everything that stood for "a generated field with no value" is deleted:

- `Law` / `StatedLaw` / `OwnLaw` kind `"generated"`: gone. `lawsOf(schema)` no longer lists a law for each generated
  field. Drop any `case "generated":` from a `switch` over `law.kind`; an exhaustive switch that keeps it no longer
  compiles.
- `GeneratedLawId` (from `@bjornpagen/grizzle` changeset exports): gone. `IdentifiedLaw["id"]` and `lawIdOf`'s result
  are `LawId`.
- `RefusingObject` kind `"notNull"`: gone. A refusal's `by` is `constraint`, `domain` or `statement`.
- `law({ name, source }, generated(type, term))`: refused (`MalformedDescription`), as a generated field states no law.
  Its type no longer admits a generated field. Remove the `law(...)` wrapper and keep the field.
- `PreviewRefusal` `GeneratedNull`: gone. `insertPreview` refuses with `InputRefused`, `KeyConflict`, `OwnerAbsent` or
  `Uncompiled`.
- `rowEvaluator(schema)(R, row).generated[field]` is `Result<Fact<R>[field], Unevaluated>`, never `null`. Drop any
  `=== null` test on it.
- A 23502 a write meets is grizzle's defect (the write's flight dies of it), never an `invariant-rejected` outcome and
  never an `ExecutionFailure`.

A generated field whose term reads a closed relation at a key the relation might lack now fails to compile as
`PartialOperation` (`held`). Guard it, `Logic.when(C.has(k…), () => C.at(f, k…), otherwise)`, or make the relation hold
every key the term can reach.

Consumers checked at this pin: metis 3df2facee and qti-pie d0b91de24 name no generated law in their refusal handling,
use no `GeneratedLawId`, `notNull` or `GeneratedNull`, and wrap no generated field in `law(...)`. Neither needs a code
change for this cut beyond the `C.at` refusals its own compile reports.

## Field refusals are preconditions; variant arms, variant checks and bind arguments are required records

Calls are unchanged. What changes is a few type spellings and one error message:

- `NoWriting` is generic. A type of yours that bounded a field by it, `F extends FieldBase & NoWriting`, states it over
  the argument: `<F extends FieldBase>(field: F & NoWriting<F>)`.
- A field of a writing of its own (drawn, accumulated, generated, a place) passed as a domain's base, a range's
  endpoint, generated's type, a context's field or a variant arm's field is refused with the named refusal "a value
  type, which no field of a writing of its own is", where it was a `writing: never` mismatch.
- `VariantArms<C>` is a record of an arm for every handle of C. A record of some arms is `VariantArms<C, H>`, H its
  handles.
- `variant(name, roster, arms, checks)`: `checks` is the record of the arms it checks, each required. A checks object
  built of optional members (a spread of conditionals) is refused: call `variant` with the record of the arms you check.
- `ChangeSet.bind(arg)`: `arg` is a record of the parameters it binds, each required. An argument whose own type has an
  optional member (`{ p?: X }`) is refused: bind the parameters it holds.

Consumers checked: metis and qti-pie name none of `NoWriting`, `NotRoster`, `VariantArms`, `ArmChecks`, and bind
ChangeSets only with required-member records (metis delivery/programs.ts); neither needs a code change for this cut.

## A rule over a query refuses at COMMIT or at a checkpoint, never inside a statement

A direct SQL writer that sets `SET CONSTRAINTS ALL IMMEDIATE` at the start of a transaction no longer meets a judged
law's refusal (23503, 23505, 23514, named by the rule) at the statement that breaks it: the judge would have fired at
the end of the statement's first capture, over that table's rows alone, so it now defers itself and judges at COMMIT,
over every table the statement wrote. To be refused before COMMIT, send `SET CONSTRAINTS ALL IMMEDIATE` after the write:
it runs the judge at once over every row written so far. Served writes and laws PostgreSQL holds itself (foreign keys
into closed relations, UNIQUE, CHECK) are unchanged.
