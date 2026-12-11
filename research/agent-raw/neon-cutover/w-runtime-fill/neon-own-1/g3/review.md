**Holds**

Because `generations` passes `written.filter((f) => carries(f) || stamped(f))` as the excluded set to `uncarriedKeyGenerations`, no carried or stamped key generation in `written` enters `generations`, and stamps only fill fields the rows leave out; thus `carries`, `stamped`, and `generations` partition the key generations in `fields` into three mutually exclusive sets, and no stamped key generation is ever computed in `keyGeneratedRead` over carried fields alone.

**Also seen**
- `packages/engine/src/write/insert/protocol.ts :: buildInsert`: the doc comment on `stamped` is stale, still describing it as only "The instant fields the rows leave out" even though stamps now also fill places, values from the call's computed record, and key generations over computed fields.
- `packages/engine/src/write/insert/protocol.ts :: buildInsert`: if a primary-key key generation depends on both a carried field and a stamped field, neither `carries` nor `stamped` holds for it, so `generations` still sends it to `keyGeneratedRead` to be computed over carried fields alone before any stamp runs.