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
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
describeLine (Refused (MkNonEmpty r rs)) = "REFUSED " ++ formatRefusal r ++ concatMap (\x => "; " ++ formatRefusal x) rs
describeLine (Internal ice) = "INTERNAL " ++ formatIce ice
=======
describeLine (Refused (MkNonEmpty r rs)) = "REFUSED " ++ renderDoc (refusalMessage r) ++ concatMap (\x => "; " ++ renderDoc (refusalMessage x)) rs
describeLine (Internal ice) = "INTERNAL " ++ renderDoc (iceDoc ice)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
describeLine (Refused (MkNonEmpty r rs)) = "REFUSED " ++ renderDoc (refusalMessage r) ++ concatMap (\x => "; " ++ renderDoc (refusalMessage x)) rs
describeLine (Internal ice) = "INTERNAL " ++ renderDoc (iceDoc ice)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4

main : IO ()
main = putStrLn (describeLine (emitDesc installation))
