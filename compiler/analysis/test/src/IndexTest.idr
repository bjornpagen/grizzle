||| Index planning's checks. Each states the rule it holds and the plan or refusal it forces, on a
||| schema small enough to read; each fails if the rule it states is dropped.
module IndexTest

import Data.List
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Index

%default total

record Failure where
  constructor MkFailure
  check : String

-- Item(id, title, sku): key (id), a second key (sku); title is a text of no byte bound.
item : QualName
item = MkQualName (MkSchemaName "s") "Item"

deps : Dependencies
deps = MkDependencies
  (mapFromList [(item, MkRelDeps ["id", "title", "sku"] (MkNonEmpty (MkNonEmpty 0 []) [MkNonEmpty 2 []]) [1])])
  []

nodeAt : JsonPath
nodeAt = [AtKey "queries", AtIndex 0]

origin : DeclPath
origin = MkDeclPath DeclQuery item

demand : List Bits32 -> SeekDemand
demand eqs = MkSeekDemand item eqs [] (ReadsColumns [0, 1, 2]) origin nodeAt

isUndigested : Refusal -> Bool
isUndigested r = case (r.at, r.kind) of
  (InDescription p, UndigestedText q a) => p == nodeAt && q == item && a == "title"
  _ => False

-- No planned index holds title, the column of no byte bound.
noTitleIndex : Planned ds -> Bool
noTitleIndex p = all (\ix => not (elem 1 (neToList ix.indexCols))) p.plan.indexes

-- A read binding a text of no byte bound by equality, with no key among its other
-- equalities, is refused UndigestedText at its node (no btree entry holds the text).
undigestedRefused : List Failure
undigestedRefused = case planIndexes deps [demand [1]] of
  Refused (MkNonEmpty r []) => if isUndigested r then [] else [MkFailure "title = $1 refused, but not as UndigestedText title"]
  _ => [MkFailure "title = $1 alone was planned or refused more than once: it must be refused UndigestedText"]

-- The exception: the read's other equalities bind a key (sku), so the text is a filter after a keyed seek.
keyedTextPlanned : List Failure
keyedTextPlanned = case planIndexes deps [demand [1, 2]] of
  Done p => if noTitleIndex p then [] else [MkFailure "title = $1 and sku = $2 planned an index holding title"]
  _ => [MkFailure "title = $1 and sku = $2 binds the key sku: it must be planned, not refused"]

-- Ordering by the unbounded text needs a btree over it: refused the same way.
orderedTextRefused : List Failure
orderedTextRefused = case planIndexes deps [MkSeekDemand item [] [1] (ReadsColumns [0, 1, 2]) origin nodeAt] of
  Refused (MkNonEmpty r []) => if isUndigested r then [] else [MkFailure "ORDER BY title refused, but not as UndigestedText title"]
  _ => [MkFailure "ORDER BY title alone must be refused UndigestedText"]

-- Regions as Logical.Rel builds them. Item(id int8, sku text, title text) keyed by id and by sku, title of no byte
-- bound; Tag(item int8, tid int8) keyed by tid. (A heading's attributes ascend by name.)
tag : QualName
tag = MkQualName (MkSchemaName "s") "Tag"

relDeps : Dependencies
relDeps = MkDependencies
  (mapFromList [ (item, MkRelDeps ["id", "sku", "title"] (MkNonEmpty (MkNonEmpty 0 []) [MkNonEmpty 1 []]) [2])
               , (tag, MkRelDeps ["item", "tid"] (MkNonEmpty (MkNonEmpty 1 []) []) []) ])
  []

HeadItem : Heading
HeadItem = MkHeading item [MkAttribute "id" TyInt8, MkAttribute "sku" TyText, MkAttribute "title" TyText] Refl

HeadTag : Heading
HeadTag = MkHeading tag [MkAttribute "item" TyInt8, MkAttribute "tid" TyInt8] Refl

RefItem : RelRef HeadItem
RefItem = MkRelRef item HeadItem (MkNonEmpty (MkNonEmpty 0 []) [MkNonEmpty 1 []])

RefTag : RelRef HeadTag
RefTag = MkRelRef tag HeadTag (MkNonEmpty (MkNonEmpty 1 []) [])

eqOf : (t : ScalarTy) -> Expr ctx t -> Expr ctx t -> Expr ctx TyBool
eqOf t a b = case applyFn (FnCompare CmpEq t) [MkAnyExpr t a, MkAnyExpr t b] of
  Found x => case asTyped TyBool x of
    IsTyped e => e
    NotTyped _ => ELit TyBool (LitBool False)
  Missing => ELit TyBool (LitBool False)

-- Item's columns at row 0.
itemId : Expr (HeadItem :: ctx) TyInt8
itemId = ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)

itemSku : Expr (HeadItem :: ctx) TyText
itemSku = ECol (MkRowIx 0 Refl) (MkColIx 1 TyText Refl)

itemTitle : Expr (HeadItem :: ctx) TyText
itemTitle = ECol (MkRowIx 0 Refl) (MkColIx 2 TyText Refl)

itemHead : Proj (HeadItem :: ctx) (attributes HeadItem)
itemHead = ProjCons (itemId) (ProjCons (itemSku) (ProjCons (itemTitle) ProjNil))

-- Item alone, read under the given selection.
itemRead : List (Expr [HeadItem] TyBool) -> Rel [] [] HeadItem
itemRead sel = mkJoin HeadItem (AtomsSnoc AtomsNil (AtomRel RefItem)) sel itemHead SetHead

planRel : Rel [] [] h -> Outcome (Planned [])
planRel r = andThen (demandsOfRel relDeps origin nodeAt r) (\ds => mapOutcome (\p => MkPlanned p.plan []) (planIndexes relDeps ds))

-- The same rule through a region: Item.title = $1 alone is refused at the read's node.
regionUndigestedRefused : List Failure
regionUndigestedRefused = case demandsOfRel relDeps origin nodeAt (itemRead [eqOf TyText (itemTitle) (EParam "title" TyText)]) of
  Refused (MkNonEmpty r []) => if isUndigested r then [] else [MkFailure "a region binding Item.title alone was refused, but not as UndigestedText title"]
  _ => [MkFailure "a region binding Item.title alone must be refused UndigestedText"]

-- Tag joined to Item on Tag.item = Item.id, with Tag.tid = $1 and Item.title = $2: Item is reached by its key from
-- Tag's row, so the title is a filter after a keyed seek; nothing is refused and no index holds title.
joinRead : Rel [] [] HeadItem
joinRead =
  mkJoin HeadItem (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel RefTag)) (AtomRel RefItem))
    [ eqOf TyInt8 (ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl)) (itemId)
    , eqOf TyInt8 (ECol (MkRowIx 1 Refl) (MkColIx 1 TyInt8 Refl)) (EParam "tid" TyInt8)
    , eqOf TyText (itemTitle) (EParam "title" TyText) ]
    itemHead SetHead

joinPlanned : List Failure
joinPlanned = case planRel joinRead of
  Done p => if noTitleIndex' p then [] else [MkFailure "the join planned an index holding Item.title"]
  _ => [MkFailure "Item reached by its key from Tag must not be refused UndigestedText"]
  where
    noTitleIndex' : Planned [] -> Bool
    noTitleIndex' p = all (\ix => not (ix.indexRel == item && elem 2 (neToList ix.indexCols))) p.plan.indexes

-- A region proved empty (Item.id = 1 and Item.id = 2) still runs: Item is walked, one demand binding no column.
emptyWalked : List Failure
emptyWalked =
  case demandsOfRel relDeps origin nodeAt
         (itemRead [ eqOf TyInt8 (itemId) (ELit TyInt8 (LitInteger 1))
                   , eqOf TyInt8 (itemId) (ELit TyInt8 (LitInteger 2)) ]) of
    Done [d] => if d.demandRel == item && isNil d.eqCols then [] else [MkFailure "the empty region's demand is not a walk of Item"]
    Done _ => [MkFailure "the empty region must ask exactly one walk of Item"]
    _ => [MkFailure "the empty region's walk must not be refused"]

-- Kept case (metis W-TEXT-IDX, namedByLearners): learners(learner) joins LearnerNameWord(learner, word) and
-- ComponentTitleWord(component, course, word) on the word, under EXISTS LearnerFactCourse(course, fact, learner) on
-- (learner, course). The title side is reached by the name's word alone, so the plan must earn an index of
-- ComponentTitleWord that leads with word: O(w log n) from the name's words, never a walk of the learner's facts.
-- The EXISTS side is probed by (learner, course).
lnw : QualName
lnw = MkQualName (MkSchemaName "t") "LearnerNameWord"

ctw : QualName
ctw = MkQualName (MkSchemaName "t") "ComponentTitleWord"

lfc : QualName
lfc = MkQualName (MkSchemaName "t") "LearnerFactCourse"

told : QualName
told = MkQualName (MkSchemaName "t") "learners"

textDeps : Dependencies
textDeps = MkDependencies
  (mapFromList [ (lnw, MkRelDeps ["learner", "word"] (MkNonEmpty (MkNonEmpty 0 [1]) []) [])
               , (ctw, MkRelDeps ["component", "course", "word"] (MkNonEmpty (MkNonEmpty 1 [0, 2]) []) [])
               , (lfc, MkRelDeps ["course", "fact", "learner"] (MkNonEmpty (MkNonEmpty 2 [1]) []) []) ])
  []

HeadTold : Heading
HeadTold = MkHeading told [MkAttribute "learner" TyText] Refl

HeadLnw : Heading
HeadLnw = MkHeading lnw [MkAttribute "learner" TyText, MkAttribute "word" TyText] Refl

HeadCtw : Heading
HeadCtw = MkHeading ctw [MkAttribute "component" TyText, MkAttribute "course" TyText, MkAttribute "word" TyText] Refl

HeadLfc : Heading
HeadLfc = MkHeading lfc [MkAttribute "course" TyText, MkAttribute "fact" TyText, MkAttribute "learner" TyText] Refl

HeadNamed : Heading
HeadNamed = MkHeading told [MkAttribute "component" TyText, MkAttribute "course" TyText, MkAttribute "learner" TyText] Refl

-- learners, LearnerNameWord, ComponentTitleWord: rows 2, 1, 0 of the region's context.
namedRegion : Rel [] [] HeadNamed
namedRegion =
  mkJoin HeadNamed
    (AtomsSnoc (AtomsSnoc (AtomsSnoc AtomsNil (AtomRows "learners" HeadTold))
                          (AtomRel (MkRelRef lnw HeadLnw (MkNonEmpty (MkNonEmpty 0 [1]) []))))
               (AtomRel (MkRelRef ctw HeadCtw (MkNonEmpty (MkNonEmpty 1 [0, 2]) []))))
    [ eqOf TyText (ECol (MkRowIx 2 Refl) (MkColIx 0 TyText Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 0 TyText Refl))
    , eqOf TyText (ECol (MkRowIx 1 Refl) (MkColIx 1 TyText Refl)) (ECol (MkRowIx 0 Refl) (MkColIx 2 TyText Refl)) ]
    (ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 0 TyText Refl))
      (ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 1 TyText Refl))
        (ProjCons (ECol (MkRowIx 1 Refl) (MkColIx 0 TyText Refl)) ProjNil)))
    SetHead

-- EXISTS LearnerFactCourse at the left row's (learner, course).
factExists : Rel [] [HeadNamed] HeadLfc
factExists =
  mkJoin HeadLfc (AtomsSnoc AtomsNil (AtomRel (MkRelRef lfc HeadLfc (MkNonEmpty (MkNonEmpty 2 [1]) []))))
    [ eqOf TyText (ECol (MkRowIx 0 Refl) (MkColIx 2 TyText Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 2 TyText Refl))
    , eqOf TyText (ECol (MkRowIx 0 Refl) (MkColIx 0 TyText Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 1 TyText Refl)) ]
    (ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 0 TyText Refl))
      (ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 1 TyText Refl))
        (ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 2 TyText Refl)) ProjNil)))
    SetHead

namedByLearners : Rel [] [] HeadNamed
namedByLearners = mkDJoin DSemi namedRegion factExists SemiOut

titleWordLeads : List Failure
titleWordLeads =
  case andThen (demandsOfRel textDeps origin nodeAt namedByLearners)
                (\ds => mapOutcome (\p => p.plan.indexes) (planIndexes textDeps ds)) of
    Done ixs =>
      let
          leadsWith : QualName -> List Bits32 -> Index -> Bool
          leadsWith rel cols ix = ix.indexRel == rel
                                  && sort (take (length cols) (neToList ix.indexCols)) == sort cols
       in (if any (leadsWith ctw [2]) ixs then []
             else [MkFailure "namedByLearners: no ComponentTitleWord index leads with word (the title side is walked)"])
          ++ (if any (leadsWith lfc [0, 2]) ixs then []
                else [MkFailure "namedByLearners: no LearnerFactCourse index leads with (learner, course)"])
    _ => [MkFailure "namedByLearners must plan, not be refused"]

-- A bounded column is never refused.
boundedPlanned : List Failure
boundedPlanned = case planIndexes deps [demand [0]] of
  Done _ => []
  _ => [MkFailure "id = $1 is a bounded key: it must be planned"]

allChecks : List Failure
allChecks = undigestedRefused ++ keyedTextPlanned ++ orderedTextRefused ++ regionUndigestedRefused ++ joinPlanned ++ emptyWalked
         ++ titleWordLeads ++ boundedPlanned

main : IO ()
main = case allChecks of
  [] => putStrLn "IndexTest: every check held"
  fs => do
    putStrLn ("IndexTest: " ++ show (length fs) ++ " checks failed")
    traverse_ (\f => putStrLn ("  " ++ check f)) fs
    exitWith (ExitFailure 1)
