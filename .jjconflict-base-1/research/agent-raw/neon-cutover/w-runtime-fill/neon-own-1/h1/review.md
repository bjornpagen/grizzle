**Holds**

- `column`: `generationOver` returns `terms.get(e.column.name)`, the term the call computes for that field (whose type is the field's type or a domain over it), which evaluates to the same value as reading that field from a row whose read fields hold the call's computed values.
- `value`, `param`, `literal`: `mapArgs` yields no arguments and returns the original spec, so `sameArgs(e, spec)` keeps the node unchanged; none reads a row field (`value` is the value a domain's `CHECK` reads, never a row field), and each leaf's value is determined solely by its kind's fields and empty arguments, so its value equals the generation's value over the row.

**Also seen**
None.