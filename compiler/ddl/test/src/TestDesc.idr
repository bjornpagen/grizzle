||| What a test's migration target holds beside the objects it states itself: the description it was compiled from (one
||| empty layer, so two of a test's targets differ only in what the test varies), the proved lock plan of its
||| catalogue, and the committed generation's plan, its own catalogue's (an installed generation of the same programs,
||| which runs beside itself).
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
  MkSemanticDesc layer (MkNonEmpty (MkSchema layer [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] []) [])

||| The proved lock plan of a test's catalogue: one the planner refuses is the test's own fault.
export
plannedOf : (cat : Catalogue) -> RobustPlan cat
plannedOf cat = case planLocks cat of
  Done rp => rp
  _ => assert_total (idris_crash "TestDesc: a test catalogue the lock planner refuses")

||| The committed generation's plan as a generation of the same catalogue.
export
committedOwn : Catalogue -> Committed
committedOwn cat = CommittedPlan cat (plannedOf cat)

||| A fixture's login name as a catalog name (each fixture's literal is one; any other reads as g_0).
export
testLogin : String -> CatalogName
testLogin t = lookupElim (catalogName (spell (Alias 0))) id (readCatalogName t)
