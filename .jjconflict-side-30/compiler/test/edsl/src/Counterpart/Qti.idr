||| The architecture's example schema (architecture.md section 2.8) in the Idris API: the counterpart of NEXT-API's Qti
||| fixture (qti.schema.ts), declaration for declaration. Its description text must be byte-identical to
||| the TypeScript fixture's (the counterparts test).
module Counterpart.Qti

import Language.Reflection
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Regex.Ir
import Grizzle.Regex.Automata
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Regex
import Grizzle.Edsl.Type
import Grizzle.Edsl.Expr
import Grizzle.Edsl.Schema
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

export
Qti : Layer QtiName
Qti = layer "Qti" []

-- Refinement types

public export
userIdPattern : Pattern
userIdPattern = regexLit noFlags "^user_[0-9A-Za-z]{1,32}$"

public export
itemIdPattern : Pattern
itemIdPattern = regexLit noFlags "^i_[0-9a-z]{1,32}$"

public export
standardIdPattern : Pattern
standardIdPattern = regexLit noFlags "^[A-Z0-9.]{1,64}$"

public export
UserIdR : RegexRefinement
UserIdR = MkRegexRefinement (qti "UserId") (MkNonEmpty userIdPattern []) NoMaxBytes

public export
ItemIdR : RegexRefinement
ItemIdR = MkRegexRefinement (qti "ItemId") (MkNonEmpty itemIdPattern []) NoMaxBytes

public export
StandardIdR : RegexRefinement
StandardIdR = MkRegexRefinement (qti "StandardId") (MkNonEmpty standardIdPattern []) NoMaxBytes

export
UserId : Refinement QtiName (qti "UserId")
UserId = textRefinement UserIdR Qti

export
ItemId : Refinement QtiName (qti "ItemId")
ItemId = textRefinement ItemIdR Qti

export
StandardId : Refinement QtiName (qti "StandardId")
StandardId = textRefinement StandardIdR Qti

-- Relations

public export
FeaturedH : Heading
FeaturedH = MkHeading (qti "Featured") [MkAttribute "standard" (TyRefinement (qti "StandardId"))] Refl

||| The standards the fixture's constant relation fixes, its literals checked against StandardId's pattern here.
export
Featured : Relation QtiName Derived NoSelf FeaturedH
Featured =
  constant FeaturedH Qti (refinementType StandardId &&: NoTypes) (cols FeaturedH "standard" [])
    [ refinedValue (refinementLit StandardIdR "CCSS.MATH.1") &. EndTuple
    , refinedValue (refinementLit StandardIdR "NGSS.2") &. EndTuple ]

public export
ItemH : Heading
ItemH = MkHeading (qti "Item")
  [ MkAttribute "author" (TyRefinement (qti "UserId"))
  , MkAttribute "id" (TyRefinement (qti "ItemId"))
  , MkAttribute "title" TyText ] Refl

||| An item, keyed by its id.
export
Item : Relation QtiName InsertOnly NoSelf ItemH
Item =
  relation ItemH Qti
    (Given (refinementType UserId) &: Given (refinementType ItemId) &: Given (textBytes 200) &: NoMore)
    (cols ItemH "id" [])

public export
AlignmentH : Heading
AlignmentH = MkHeading (qti "Alignment")
  [ MkAttribute "item" (TyRefinement (qti "ItemId"))
  , MkAttribute "standard" (TyRefinement (qti "StandardId")) ] Refl

||| An item's alignment to a standard, keyed by both.
export
Alignment : Relation QtiName InsertOnly NoSelf AlignmentH
Alignment =
  relation AlignmentH Qti (Given (refinementType ItemId) &: Given (refinementType StandardId) &: NoMore)
    (cols AlignmentH "item" ["standard"])

export
alignedItem : Constraint QtiName
alignedItem =
  inclusion Qti "alignedItem" Hidden (MkColumns Alignment (cols AlignmentH "item" [])) (MkColumns Item (cols ItemH "id" []))

-- A prompt's text; its trigrams, declared as a set-returning function; the postings and sharded counts they route by

public export
PromptH : Heading
PromptH = MkHeading (qti "Prompt")
  [ MkAttribute "id" (TyRefinement (qti "ItemId")), MkAttribute "text" TyText
  , MkAttribute "tokens" (TyNumeric NumericIntegral) ] Refl

export
Prompt : Relation QtiName InsertOnly NoSelf PromptH
Prompt =
  relation PromptH Qti
    (Given (refinementType ItemId) &: Given (textBytes 2000) &: Given FIntegral &: NoMore) (cols PromptH "id" [])

public export
TrigramsArgsH : Heading
TrigramsArgsH = MkHeading (qti "trigrams.args") [MkAttribute "text" TyText] Refl

public export
TrigramH : Heading
TrigramH = MkHeading (qti "trigrams") [MkAttribute "trigram" TyText] Refl

export
trigrams : Fn QtiName TrigramsArgsH (TuplesOf TrigramH)
trigrams =
  fn Qti "trigrams" TrigramsArgsH (textBytes 2000 &&: NoTypes) (ReturnsTuples TrigramH (textBytes 12 &&: NoTypes) (MkPositiveInt 1998 Refl))
    LanguageSql VolatilityImmutable "select distinct unnest(show_trgm(text))"

public export
TrigramPostingH : Heading
TrigramPostingH = MkHeading (qti "TrigramPosting")
  [ MkAttribute "prompt" (TyRefinement (qti "ItemId")), MkAttribute "trigram" TyText ] Refl

export
TrigramPosting : Relation QtiName Derived NoSelf TrigramPostingH
TrigramPosting =
  derived TrigramPostingH Qti (refinementType ItemId &&: textBytes 12 &&: NoTypes) (cols TrigramPostingH "trigram" ["prompt"])
    (rules (MkNonEmpty (rule TrigramPostingH body) []))
  where
    body : RuleM NoParams (Projection NoParams (headingAttributes TrigramPostingH))
    body = do
      p <- atom Prompt []
      t <- callAtom trigrams (col p "text" &$ NoArgs)
      pure (Term (col p "id") |: Term (col t "trigram") |: Projected)

public export
TrigramCountH : Heading
TrigramCountH = MkHeading (qti "TrigramCount")
  [ MkAttribute "prompts" TyInt8, MkAttribute "shard" TyInt4, MkAttribute "trigram" TyText ] Refl

export
TrigramCount : Relation QtiName Derived NoSelf TrigramCountH
TrigramCount =
  derived TrigramCountH Qti (FInt8 &&: FInt4 &&: textBytes 12 &&: NoTypes) (cols TrigramCountH "trigram" ["shard"])
    (rules (MkNonEmpty (rule TrigramCountH body) []))
  where
    body : RuleM NoParams (Projection NoParams (headingAttributes TrigramCountH))
    body = do
      t <- atom TrigramPosting []
      pure (Count
        |: Term (compute TyInt4 FnShard
                  [MkAnyExpr (lit (int4Value 16)), MkAnyExpr (col t "trigram"), MkAnyExpr (col t "prompt")])
        |: Term (col t "trigram") |: Projected)

-- The items aligned to one standard

public export
ByStandardH : Heading
ByStandardH = MkHeading (qti "itemsByStandard.params") [MkAttribute "standard" (TyRefinement (qti "StandardId"))] Refl

public export
ItemsH : Heading
ItemsH = MkHeading (qti "itemsByStandard")
  [ MkAttribute "id" (TyRefinement (qti "ItemId")), MkAttribute "title" TyText ] Refl

export
itemsByStandard : Query QtiName ByStandardH ItemsH Many
itemsByStandard =
  query Qti "itemsByStandard" Many ByStandardH (refinementType StandardId &&: NoTypes) $
    rules (MkNonEmpty (rule ItemsH body) [])
  where
    body : RuleM ByStandardH (Projection ByStandardH (headingAttributes ItemsH))
    body = do
      a <- atom Alignment []
      i <- atom Item [resolveCol ItemH "id" .== col a "item"]
      select (eq (col a "standard") (paramOf ByStandardH "standard"))
      pure (Term (col i "id") |: Term (col i "title") |: Projected)

-- Access

public export
SessionH : Heading
SessionH = MkHeading (qti "Session") [MkAttribute "sub" (TyRefinement (qti "UserId"))] Refl

export
Session : Claims QtiName SessionH
Session = claims SessionH Qti (refinementType UserId &&: NoTypes) (SourceToken AtPayload)

||| An author aligns their own item to a standard.
export
align : UpdateProgram QtiName NoParams
align =
  updateProgram Qti "align" ModeCall NoParams NoTypes
    (MkNonEmpty
      (insert Alignment InsertsInsertOnly (FromInput "tuples")
        [ semijoin Item
            [ resolveCol ItemH "id" .== rowOf AlignmentH "item"
            , resolveCol ItemH "author" .== guardClaim Session (resolveCol SessionH "sub") ] ])
      [])
    [] [Expects alignedItem "unknownItem"]

public export
StaffH : Heading
StaffH = MkHeading (qti "Staff") [MkAttribute "role" TyText] Refl

||| The server's attested staff role, beside the token's subject: a request with no attestation holds no Staff tuple.
export
Staff : Claims QtiName StaffH
Staff = claims StaffH Qti (textBytes 32 &&: NoTypes) SourceAttested

export
Author : Principal QtiName
Author = principal Qti "author" [ReadsClaims Session, ReadsClaims Staff] [ReadsQuery itemsByStandard] [MkUpdates align] [] []

export
authorReadsItems : Policy QtiName
authorReadsItems = readPolicy Qti Author Item (cols ItemH "id" ["title"]) AllTuples

export
authorReadsAlignments : Policy QtiName
authorReadsAlignments = readPolicy Qti Author Alignment (cols AlignmentH "item" ["standard"]) AllTuples

export
authorAligns : Policy QtiName
authorAligns =
  insertPolicy Qti Author Alignment InsertsInsertOnly
    (TuplesWhere (semijoin Item
      [ resolveCol ItemH "id" .== policyField (resolveCol AlignmentH "item")
      , resolveCol ItemH "author" .== policyClaim Session (resolveCol SessionH "sub") ]))

export
Web : LoginRole QtiName
Web = loginRole Qti "web" (MkNonEmpty (MkAnyPrincipal Author) []) 20 2000

export
QtiMcp : Endpoint QtiName
QtiMcp =
  mcp Qti "qti" "QTI items" Web Author "Find QTI items by standard and align your own items." AppsReadsAndWrites
    (MkNonEmpty (MkToolOf (QueryProgram itemsByStandard) "Items by standard" Unconfirmed UiNone)
      [MkToolOf (UpdateProgramOf align) "Align an item"
         (Elicit "Align this item to the standard?"
           [ChoiceField "reason" "Reason" "Why the item is aligned"
             (MkNonEmpty (MkConfirmOption "teaches" "It teaches the standard")
               [MkConfirmOption "assesses" "It assesses the standard"])])
         UiNone])
    []

||| The installation: one layer, every declaration of the fixture.
export
installation : Installation
installation =
  MkInstallation (MkLayerOf Qti
    [ DeclaresRefinement UserId, DeclaresRefinement ItemId, DeclaresRefinement StandardId
    , DeclaresRelation Featured, DeclaresRelation Item, DeclaresRelation Alignment
    , DeclaresRelation Prompt, DeclaresFunction trigrams, DeclaresRelation TrigramPosting, DeclaresRelation TrigramCount
    , DeclaresConstraint alignedItem
    , DeclaresQuery itemsByStandard
    , DeclaresClaims Session, DeclaresClaims Staff
    , DeclaresUpdateProgram align
    , DeclaresPrincipal Author
    , DeclaresPolicy authorReadsItems, DeclaresPolicy authorReadsAlignments, DeclaresPolicy authorAligns
    , DeclaresLoginRole Web
    , DeclaresEndpoint QtiMcp ]) []
