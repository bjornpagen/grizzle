**Holds**

For all seven arms (`cond`, `cases`, `closedAt`, `closedHas`, `closedRow`, `call`, `variant`), every sub-expression appears only in `args`. `generationOver` delegates non-`column` nodes to `mapArgs` (and `mapVariantArgs` for `variant`), which yields every element of `args` in operand order (including empty `args` for `closedRow`, `call`, and `variant` `make`) and preserves every kind-specific field:
- `cond`: keeps `type`, `kind`, `nonNull`, maps `[args[0], args[1], args[2]]`.
- `cases`: keeps `type`, `kind`, `handles`, `nonNull`, maps `[subject, first, ...rest]` in handle order.
- `closedAt` / `closedHas`: keeps `type`, `kind`, `relation`, `field` (for `closedAt`), `nonNull`, maps `[first, ...rest]`.
- `closedRow` / `call`: keeps `type`, `kind`, `relation` (for `closedRow`), `function` and `params` (for `call`), `nonNull`, maps all `args`.
- `variant`: keeps `kind`, `type`, `op`, and `nonNull` (`"strict"` for `tag`, `digest`, `make`; `"arm"` for `field`), maps `[args[0]]` or all `args` (for `make`).

Unchanged nodes are kept as-is and changed nodes are rebuilt from the preserved spec with the mapped arguments. Because an expression's value is determined by its kind's fields and its arguments' values, structural induction from the replaced `column` leaves (each term computing its field's value at the field's type or a domain over it) gives value equality for every such call.

**Also seen**
None.