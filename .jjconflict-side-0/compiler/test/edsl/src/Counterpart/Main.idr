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
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
describeLine (Refused (MkNonEmpty r rs)) = "REFUSED " ++ formatRefusal r ++ concatMap (\x => "; " ++ formatRefusal x) rs
describeLine (Internal ice) = "INTERNAL " ++ formatIce ice
=======
describeLine (Refused (MkNonEmpty r rs)) = "REFUSED " ++ renderDoc (refusalMessage r) ++ concatMap (\x => "; " ++ renderDoc (refusalMessage x)) rs
describeLine (Internal ice) = "INTERNAL " ++ renderDoc (iceDoc ice)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9

main : IO ()
main = putStrLn (describeLine (emitDesc installation))
