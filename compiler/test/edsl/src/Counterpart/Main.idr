||| Writes each counterpart installation's description text, one line per installation in order, for the counterparts
||| test to compare with the TypeScript API's text of the same declarations: the description beside its format and
||| version (`{"description":...,"format":"grizzle.desc","version":N}`, members in canonical order), so the committed
||| text states the format version it is at and every Desc bump's crossing finds it (scripts/dev/desc-embeds.ts);
||| a refusal or an internal error is written on its line instead, so the test fails naming it.
module Counterpart.Main

import Grizzle.Base.Prelude
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Edsl.Install
import Grizzle.Desc.Encode
import Counterpart.Qti

describeLine : Outcome String -> String
describeLine (Done text) = text
describeLine (Refused (MkNonEmpty r rs)) = "REFUSED " ++ renderDoc (refusalMessage r) ++ concatMap (\x => "; " ++ renderDoc (refusalMessage x)) rs
describeLine (Internal ice) = "INTERNAL " ++ renderDoc (iceDoc ice)

-- The description the Idris API emits (emitDesc: its text NFC, checked), written beside its format and version.
main : IO ()
main = putStrLn (describeLine (andThen (emitDesc installation) (\_ => mapOutcome encodeVersionedDesc (describe installation))))
