<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The architecture's example schema (architecture.md section 2.8) in the Idris API: the counterpart of NEXT-API's Qti
||| fixture (qti.schema.ts), declaration for declaration. Its description text must be byte-identical to
||| the TypeScript fixture's (the counterparts test).
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The Idris counterpart of the TypeScript fixture test/unit/schema/fixtures/qti.schema.ts, declaration for
||| declaration in the same vocabulary. Its description text must be byte-identical to the TypeScript writer's (the
||| counterparts test). TrigramCount (a count and a computed shard in a derived relation's head) waits for the
||| description to state a derived relation's inferred heading, on both sides.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
module Counterpart.Qti

import Language.Reflection
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Regex.Ir
import Grizzle.Regex.Automata
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Regex
import Grizzle.Edsl.Type
import Grizzle.Edsl.Expr
import Grizzle.Edsl.Schema
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Edsl.Rule
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Edsl.Rule
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Edsl.Rule
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Edsl.Rule
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Refinement types

public export
UserId : Refinement (qti "UserId") EText
UserId = refinement (Str.matching (regex "^user_[0-9A-Za-z]{1,32}$"))

public export
ItemId : Refinement (qti "ItemId") EText
ItemId = refinement (Str.matching (regex "^i_[0-9a-z]{1,32}$"))

public export
StandardId : Refinement (qti "StandardId") EText
StandardId = refinement (Str.matching (regex "^[A-Z0-9.]{1,64}$"))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Relations

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
FeaturedH : RelHeading
FeaturedH = MkRelHeading (qti "Featured") [MkAttr "standard" (ERefinement (qti "StandardId"))] Refl

||| The standards the fixture's constant relation fixes, its literals checked against StandardId's pattern here.
export
Featured : Relation Derived FeaturedH
Featured =
  constant FeaturedH [refined StandardId] (\r => [col r "standard"])
    [[ofText StandardId "CCSS.MATH.1"], [ofText StandardId "NGSS.2"]]

public export
ItemH : RelHeading
ItemH = MkRelHeading (qti "Item")
  [ MkAttr "author" (ERefinement (qti "UserId"))
  , MkAttr "id" (ERefinement (qti "ItemId"))
  , MkAttr "title" EText ] Refl

||| An item, keyed by its id; an item's alignment to a standard, keyed by both.
export
Item : Relation InsertOnly ItemH
Item = relation ItemH [refined UserId, refined ItemId, Str.bytes 200] (\r => [col r "id"])

public export
AlignmentH : RelHeading
AlignmentH = MkRelHeading (qti "Alignment")
  [ MkAttr "item" (ERefinement (qti "ItemId"))
  , MkAttr "standard" (ERefinement (qti "StandardId")) ] Refl

export
Alignment : Relation InsertOnly AlignmentH
Alignment = relation AlignmentH [refined ItemId, refined StandardId] (\r => [col r "item", col r "standard"])

export
alignedItem : Constraint (qti "alignedItem")
alignedItem = inclusion hidden (on Alignment (\a => [col a "item"])) (on Item (\i => [col i "id"]))

-- A prompt's text; its trigrams, declared as a set-returning function; the postings they route by

public export
PromptH : RelHeading
PromptH = MkRelHeading (qti "Prompt")
  [ MkAttr "id" (ERefinement (qti "ItemId")), MkAttr "text" EText
  , MkAttr "tokens" (ENumeric NumericIntegral) ] Refl

export
Prompt : Relation InsertOnly PromptH
Prompt = relation PromptH [refined ItemId, Str.bytes 2000, integral] (\r => [col r "id"])

public export
TrigramsArgsH : RelHeading
TrigramsArgsH = MkRelHeading (qti "trigrams.args") [MkAttr "text" EText] Refl

public export
TrigramH : RelHeading
TrigramH = MkRelHeading (qti "trigrams") [MkAttr "trigram" EText] Refl

export
trigrams : Fn (qti "trigrams") TrigramsArgsH (TuplesOf TrigramH)
trigrams =
  relationFn TrigramsArgsH [Str.bytes 2000] TrigramH [Str.bytes 12] 1998 sql immutable
    "select distinct unnest(show_trgm(text))"

public export
TrigramPostingH : RelHeading
TrigramPostingH = MkRelHeading (qti "TrigramPosting")
  [ MkAttr "prompt" (ERefinement (qti "ItemId")), MkAttr "trigram" EText ] Refl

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
SessionH : RelHeading
SessionH = MkRelHeading (qti "Session") [MkAttr "sub" (ERefinement (qti "UserId"))] Refl

export
Session : Claims QtiName SessionH
Session = claims SessionH [refined UserId] fromToken

public export
StaffH : RelHeading
StaffH = MkRelHeading (qti "Staff") [MkAttr "role" EText] Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The server's attested staff role, beside the token's subject: a request with no attestation holds no Staff tuple.
export
Staff : Claims QtiName StaffH
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
Staff = claims StaffH [Str.bytes 32] attested

export
Qti : Layer QtiName
Qti = schema [Featured, Item, Alignment, Prompt, TrigramPosting] [alignedItem, trigrams, Session, Staff]

-- The items aligned to one standard

public export
ByStandardH : RelHeading
ByStandardH = MkRelHeading (qti "itemsByStandard.params") [MkAttr "standard" (ERefinement (qti "StandardId"))] Refl

public export
ItemsH : RelHeading
ItemsH = MkRelHeading (qti "itemsByStandard") [MkAttr "id" (ERefinement (qti "ItemId")), MkAttr "title" EText] Refl

export
itemsByStandard : Query (qti "itemsByStandard") ByStandardH ItemsH
itemsByStandard =
  query Qti (params ByStandardH [refined StandardId] [])
    (rules (rule ItemsH (\p => do
      a <- vars Alignment
      i <- vars Item
      atom Alignment (\r => [col r "item" .= v a "item", col r "standard" .= v a "standard"])
      atom Item (\r => [col r "id" .= v a "item", col r "title" .= v i "title"])
      select (eq (v a "standard") (param p (\ps => col ps "standard")))
      project ["id" ~> v a "item", "title" ~> v i "title"])) [])

-- An author aligns their own item to a standard

export
alignTuples : RelationParam AlignmentH
alignTuples = tuplesOf "tuples" Alignment

export
align : UpdateProgram (qti "align") NoParams
align =
  updateProgram Qti call (params NoParams [] [MkAnyRelationParam alignTuples])
    [insert Alignment alignTuples (\t, _ =>
      [semijoin Item (\i => [col i "id" .= field t "item", col i "author" .= claim Session (\c => col c "sub")])])]
    [expected alignedItem "unknownItem"]

export
author : Principal (qti "author")
author = principal Qti [Session, Staff] [itemsByStandard] [align] [] []

export
authorReadsItems : Policy QtiName
authorReadsItems = policy author Item allTuples
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
authorAligns : Policy QtiName
authorAligns =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  policy author Alignment
    (tuplesWhere (\t => semijoin Item (\i => [col i "id" .= field t "item", col i "author" .= claim Session (\c => col c "sub")])))

export
Web : LoginRole (qti "web")
Web = loginRole Qti [author] 20 2000

export
QtiMcp : Endpoint (qti "qti")
QtiMcp =
  mcp Qti "QTI items" "Find QTI items by standard and align your own items." appsReadAndWrite
    [ tool itemsByStandard "Items by standard" unconfirmed noView
    , tool align "Align an item"
        (Elicit "Align this item to the standard?"
          [ChoiceField "reason" "Reason" "Why the item is aligned"
            (MkNonEmpty (MkConfirmOption "teaches" "It teaches the standard")
              [MkConfirmOption "assesses" "It assesses the standard"])])
        noView ]
    []
    []

||| The installation: its layer, and every reader the TypeScript fixture exports.
export
installation : Installation
installation =
  MkInstallation Qti
    [itemsByStandard, align, author, authorReadsItems, authorAligns, Web, QtiMcp]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
