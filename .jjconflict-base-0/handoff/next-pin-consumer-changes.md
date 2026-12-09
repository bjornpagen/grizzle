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
