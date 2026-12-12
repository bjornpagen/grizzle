**Holds**

For `op` (`fixed` | `common`, `native`, `proved`, `match`), `cast` (`defined`, `native`, `proved`), and `domainCast`, `mapArgs` yields every argument in operand order and spreads `spec` to preserve every kind field (`type`, `form`, `op`/`cast`, `nonNull`, `volatility`, `native`, `proof`, `patterns`), and `generationOver` either keeps the original node when its arguments are unchanged or rebuilds it from that same spec with the mapped arguments. Since each replaced `column` leaf evaluates on the call to the field's value in that row and a node's value is determined by its kind's fields and its arguments' values, the returned expression has the same value as the generation over the row for every such call.

**Also seen**
None.