||| The Idris counterpart of the TypeScript fixture test/unit/schema/fixtures/qti.schema.ts, declaration for
||| declaration in the same vocabulary. Its description text must be byte-identical to the TypeScript writer's (the
||| counterparts test). TrigramCount (a count and a computed shard in a derived relation's head) waits for the
||| description to state a derived relation's inferred heading, on both sides.
module Counterpart.Qti

import Language.Reflection
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Regex
import Grizzle.Edsl.Type
import Grizzle.Edsl.Expr
import Grizzle.Edsl.Schema
import Grizzle.Edsl.Rule
import Grizzle.Edsl.Query
import Grizzle.Edsl.Constraint
import Grizzle.Edsl.Write
import Grizzle.Edsl.Access
import Grizzle.Edsl.Install

%language ElabReflection
%hide Language.Reflection.TT.Name
%default total

public export
QtiName : SchemaName
QtiName = MkSchemaName "Qti"

public export
qti : String -> QualName
qti = MkQualName QtiName

-- Refinement types

public export
UserId : Refinement (qti "UserId") TyText
UserId = refinement "UserId" (Str.matching (regex "^user_[0-9A-Za-z]{1,32}$"))

public export
ItemId : Refinement (qti "ItemId") TyText
ItemId = refinement "ItemId" (Str.matching (regex "^i_[0-9a-z]{1,32}$"))

public export
StandardId : Refinement (qti "StandardId") TyText
StandardId = refinement "StandardId" (Str.matching (regex "^[A-Z0-9.]{1,64}$"))

-- Relations

public export
FeaturedH : Heading
FeaturedH = MkHeading (qti "Featured") [MkAttribute "standard" (TyRefinement (qti "StandardId"))] Refl

||| The standards the fixture's constant relation fixes, its literals checked against StandardId's pattern here.
export
Featured : Relation Derived FeaturedH
Featured =
  constant FeaturedH [refined StandardId] (\r => [col r "standard"])
    [[ofText StandardId "CCSS.MATH.1"], [ofText StandardId "NGSS.2"]]

public export
ItemH : Heading
ItemH = MkHeading (qti "Item")
  [ MkAttribute "author" (TyRefinement (qti "UserId"))
  , MkAttribute "id" (TyRefinement (qti "ItemId"))
  , MkAttribute "title" TyText ] Refl

||| An item, keyed by its id; an item's alignment to a standard, keyed by both.
export
Item : Relation InsertOnly ItemH
Item = relation ItemH [refined UserId, refined ItemId, Str.bytes 200] (\r => [col r "id"])

public export
AlignmentH : Heading
AlignmentH = MkHeading (qti "Alignment")
  [ MkAttribute "item" (TyRefinement (qti "ItemId"))
  , MkAttribute "standard" (TyRefinement (qti "StandardId")) ] Refl

export
Alignment : Relation InsertOnly AlignmentH
Alignment = relation AlignmentH [refined ItemId, refined StandardId] (\r => [col r "item", col r "standard"])

export
alignedItem : Constraint QtiName
alignedItem = inclusion "alignedItem" hidden (on Alignment (\a => [col a "item"])) (on Item (\i => [col i "id"]))

-- A prompt's text; its trigrams, declared as a set-returning function; the postings they route by

public export
PromptH : Heading
PromptH = MkHeading (qti "Prompt")
  [ MkAttribute "id" (TyRefinement (qti "ItemId")), MkAttribute "text" TyText
  , MkAttribute "tokens" (TyNumeric NumericIntegral) ] Refl

export
Prompt : Relation InsertOnly PromptH
Prompt = relation PromptH [refined ItemId, Str.bytes 2000, integral] (\r => [col r "id"])

public export
TrigramsArgsH : Heading
TrigramsArgsH = MkHeading (qti "trigrams.args") [MkAttribute "text" TyText] Refl

public export
TrigramH : Heading
TrigramH = MkHeading (qti "trigrams") [MkAttribute "trigram" TyText] Refl

export
trigrams : Fn QtiName TrigramsArgsH (TuplesOf TrigramH)
trigrams =
  relationFn "trigrams" TrigramsArgsH [Str.bytes 2000] TrigramH [Str.bytes 12] 1998 sql immutable
    "select distinct unnest(show_trgm(text))"

public export
TrigramPostingH : Heading
TrigramPostingH = MkHeading (qti "TrigramPosting")
  [ MkAttribute "prompt" (TyRefinement (qti "ItemId")), MkAttribute "trigram" TyText ] Refl

export
TrigramPosting : Relation Derived TrigramPostingH
TrigramPosting =
  derivedRelationKeyed TrigramPostingH
    (rule TrigramPostingH (\_ => do
      p <- vars Prompt
      t <- varsOf (callRows trigrams [v p "text"])
      atom Prompt (\r => [col r "id" .= v p "id", col r "text" .= v p "text"])
      atomOf (callRows trigrams [v p "text"]) (\r => [col r "trigram" .= v t "trigram"])
      project ["prompt" ~> v p "id", "trigram" ~> v t "trigram"]))
    (\r => [col r "trigram", col r "prompt"])

-- Claims

public export
SessionH : Heading
SessionH = MkHeading (qti "Session") [MkAttribute "sub" (TyRefinement (qti "UserId"))] Refl

export
Session : Claims QtiName SessionH
Session = claims SessionH [refined UserId] fromToken

public export
StaffH : Heading
StaffH = MkHeading (qti "Staff") [MkAttribute "role" TyText] Refl

||| The server's attested staff role, beside the token's subject: a request with no attestation holds no Staff tuple.
export
Staff : Claims QtiName StaffH
Staff = claims StaffH [Str.bytes 32] attested

export
Qti : Layer QtiName
Qti = schema "Qti" [Featured, Item, Alignment, Prompt, TrigramPosting] [alignedItem, trigrams, Session, Staff]

-- The items aligned to one standard

public export
ByStandardH : Heading
ByStandardH = MkHeading (qti "itemsByStandard.params") [MkAttribute "standard" (TyRefinement (qti "StandardId"))] Refl

public export
ItemsH : Heading
ItemsH = MkHeading (qti "itemsByStandard") [MkAttribute "id" (TyRefinement (qti "ItemId")), MkAttribute "title" TyText] Refl

export
itemsByStandard : Query QtiName ByStandardH ItemsH
itemsByStandard =
  query "itemsByStandard" Qti (params ByStandardH [refined StandardId] [])
    (rules (rule ItemsH (\p => do
      a <- vars Alignment
      i <- vars Item
      atom Alignment (\r => [col r "item" .= v a "item", col r "standard" .= v a "standard"])
      atom Item (\r => [col r "id" .= v a "item", col r "title" .= v i "title"])
      select (eq (v a "standard") (param p "standard"))
      project ["id" ~> v a "item", "title" ~> v i "title"])) [])

-- An author aligns their own item to a standard

export
alignTuples : RelationParam AlignmentH
alignTuples = tuplesOf "tuples" Alignment

export
align : UpdateProgram QtiName NoParams
align =
  updateProgram "align" Qti call (params NoParams [] [MkAnyRelationParam alignTuples])
    [insert Alignment alignTuples (\t, _ =>
      [semijoin Item (\i => [col i "id" .= field t "item", col i "author" .= claim Session (\c => col c "sub")])])]
    [expected alignedItem "unknownItem"]

export
author : Principal QtiName
author = principal "author" Qti [Session, Staff] [itemsByStandard] [align] [] []

export
authorReadsItems : Policy QtiName
authorReadsItems = readPolicy author Item (\r => [col r "id", col r "title"]) allTuples

export
authorReadsAlignments : Policy QtiName
authorReadsAlignments = readPolicy author Alignment (\r => [col r "item", col r "standard"]) allTuples

export
authorAligns : Policy QtiName
authorAligns =
  insertPolicy author Alignment
    (tuplesWhere (\t => semijoin Item (\i => [col i "id" .= field t "item", col i "author" .= claim Session (\c => col c "sub")])))

export
Web : LoginRole QtiName
Web = loginRole "web" Qti [author] 20 2000

export
QtiMcp : Endpoint QtiName
QtiMcp =
  mcp "qti" Qti "QTI items" Web author "Find QTI items by standard and align your own items." appsReadAndWrite
    [ tool itemsByStandard "Items by standard" unconfirmed noView
    , tool align "Align an item"
        (Elicit "Align this item to the standard?"
          [ChoiceField "reason" "Reason" "Why the item is aligned"
            (MkNonEmpty (MkConfirmOption "teaches" "It teaches the standard")
              [MkConfirmOption "assesses" "It assesses the standard"])])
        noView ]
    []

||| The installation: its layer, and every reader the TypeScript fixture exports.
export
installation : Installation
installation =
  MkInstallation Qti
    [itemsByStandard, align, author, authorReadsItems, authorReadsAlignments, authorAligns, Web, QtiMcp]
