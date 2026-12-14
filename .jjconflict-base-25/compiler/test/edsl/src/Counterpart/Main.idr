||| Writes each counterpart installation's description text, one line per installation in order, for the counterparts
||| test to compare with the TypeScript API's text of the same declarations; a refusal or an internal error is written
||| on its line instead, so the test fails naming it.
module Counterpart.Main

import Grizzle.Base.Prelude
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Edsl.Install
import Counterpart.Qti

describeLine : Outcome String -> String
describeLine (Done text) = text
describeLine (Refused (MkNonEmpty r rs)) = "REFUSED " ++ formatRefusal r ++ concatMap (\x => "; " ++ formatRefusal x) rs
describeLine (Internal ice) = "INTERNAL " ++ formatIce ice

main : IO ()
main = putStrLn (describeLine (emitDesc installation))
