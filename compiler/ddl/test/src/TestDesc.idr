||| What a test's migration target holds beside the objects it states itself: the description it was compiled from (one
||| empty layer, so two of a test's targets differ only in what the test varies), the proved lock plan of its
||| catalogue, and the recorded generation of no programs for a snapshot built by hand.
module TestDesc

import Grizzle.Base.Prelude
import Grizzle.Name
import Grizzle.Ddl.Key
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Migrate.Draft

%default total

export
testDesc : SemanticDesc
testDesc =
  let layer = MkName "Test" Refl in
  oneLayer (MkSchema layer noNames [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [])

||| The proved lock plan of a test's catalogue: one the planner refuses is the test's own fault.
export
plannedOf : (cat : Catalogue) -> RobustPlan cat
plannedOf cat = case planLocks cat of
  Done rp => rp
  _ => assert_total (idris_crash "TestDesc: a test catalogue the lock planner refuses")

||| The recorded generation of no programs, for a test snapshot built by hand.
export
<<<<<<< 2c6f02ae12882b53de8400a4cf6bd15d420f330c
emptyRecorded : RecordedGeneration
emptyRecorded = recordGeneration (plannedOf (MkCatalogue [] []))
=======
committedOwn : Catalogue -> Committed
committedOwn cat = CommittedPlan cat (plannedOf cat) [] []
>>>>>>> 91611bd80bbb85e04c2578227cddf0026e7cb64e

||| A fixture's login name as a catalog name (each fixture's literal is one; any other reads as g_0).
export
testLogin : String -> CatalogName
testLogin t = lookupElim (catalogName (spell (Alias 0))) id (readCatalogName t)
