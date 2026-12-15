||| The checker's decisions on metis's real schemas (metis 2d2ed40e, NEXT-ORACLE's audit), run: the bound of analytics'
||| ReadingAttempt key text by the product of its two patterns, an inclusion of a text whose language lies inside its target's,
||| an enumeration subset inside its full enumeration, and an index probing a non-key target. Exits 1 on any failure.
module CheckRun

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import System
import Grizzle.Base.Prelude
import Grizzle.Desc.Ast
import Grizzle.Check.Schema
import ElabRun
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.UserName.Literal
import Grizzle.PgAxiom
import System
import Grizzle.Base.Prelude
import Grizzle.Desc.Ast
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Check.Schema
import Grizzle.Check.Schema.Verdict
import Grizzle.Base.Bytes
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Logical.Rel
import Grizzle.Desc.Interface
import Grizzle.Check.Published
import Grizzle.Check.Projection
import Grizzle.Check.Schema.Resolved
import Grizzle.Check.Schema.Publication
import Grizzle.TypeSpelling
import ElabRun
import BundleRun
import SideRun
import DerivedRun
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

%default total

su : PatternFlags
su = MkPatternFlags True

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
-- A pattern under `s`, its source read as the description's reader reads it; one it refuses is left out, so the
-- checks over it fail.
pat : String -> List PatternDesc
pat src = case checkBool (isSourceText src) of
  IsTrue p => [MkPattern (MkPatternSource src p) su]
  IsFalse _ => []
=======
pat : String -> PatternDesc
pat src = MkPattern src su
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
pat : String -> PatternDesc
pat src = MkPattern src su
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

partKind : Name
partKind = MkName "PartKind" Refl

testKind : Name
testKind = MkName "test" Refl

-- analytics-database ReadingAttempt's second key text: each pattern alone is unbounded; v1 proves 245 bytes for the two together.
attemptPatterns : List PatternDesc
attemptPatterns =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  pat "^(fleet(/[^/]*){0,2}|fleet/[^/]*/[^/]*/app:[a-z0-9-]{1,80}(/.*)?|org:.*)$"
  ++ pat "^(fleet|fleet/(math|reading|language|writing|vocabulary|science)|fleet/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8)|fleet/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8)/app:[a-z0-9]+(-[a-z0-9]+)*|fleet/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8)/app:[a-z0-9]+(-[a-z0-9]+)*/unit:[0-9a-f]{64}|fleet/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8)/app:[a-z0-9]+(-[a-z0-9]+)*/unit:[0-9a-f]{64}/lesson:[0-9a-f]{64}|org:[0-9a-f]{64}|org:[0-9a-f]{64}/(math|reading|language|writing|vocabulary|science)|org:[0-9a-f]{64}/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8))$"

<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  [ pat "^(fleet(/[^/]*){0,2}|fleet/[^/]*/[^/]*/app:[a-z0-9-]{1,80}(/.*)?|org:.*)$"
  , pat "^(fleet|fleet/(math|reading|language|writing|vocabulary|science)|fleet/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8)|fleet/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8)/app:[a-z0-9]+(-[a-z0-9]+)*|fleet/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8)/app:[a-z0-9]+(-[a-z0-9]+)*/unit:[0-9a-f]{64}|fleet/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8)/app:[a-z0-9]+(-[a-z0-9]+)*/unit:[0-9a-f]{64}/lesson:[0-9a-f]{64}|org:[0-9a-f]{64}|org:[0-9a-f]{64}/(math|reading|language|writing|vocabulary|science)|org:[0-9a-f]{64}/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8))$"
  ]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A name the rule admits, or Missing (the fixture's names are all admitted, so a Missing fails the checks).
un : String -> Lookup UserName
un n = case userName n of
  IsUserName u => Found u
  NotUserName _ _ => Missing

-- QTI publishes Item(id, title) to metis's principal `reader`, keyed by id; metis reads Item.title.
itemName : QualName
itemName = MkQualName (MkSchemaName "qti") "Item"

record Names where
  constructor MkNames
  metis : UserName
  qti : UserName
  reader : UserName
  writer : UserName

names : Lookup Names
names = case (un "metis", un "qti", un "reader", un "writer") of
  (Found m, Found q, Found r, Found w) => Found (MkNames m q r w)
  _ => Missing

-- A published column of a built-in type: its name, its spelling and the spelling's pin (Check.Catalogue.typePin).
col : UserName -> TypeSpelling -> PublishedColumn
col n t = MkPublishedColumn (Authored n) t (builtinPin (spellingText t))

-- QTI's offer of Item(id, title) keyed by id.
publications : Names -> TypeSpelling -> List PublishedRelation
publications ns titleTy = [Publish ns.metis ns.reader (sha256 emptyBytes) (MkPublishedRef itemName [col (userNameLit "id") SpellText, col (userNameLit "title") titleTy] (MkNonEmpty (MkNonEmpty 0 []) []))]

readTitle : Names -> Occurrence
readTitle ns = MkOccurrence (MkDeclPath DeclQuery (MkQualName (MkSchemaName "metis") "titles")) ns.metis ns.reader
                 ns.qti itemName (MkNonEmpty (col (userNameLit "title") SpellText) []) UnkeyedScan

-- The read resolved against a publisher's catalog of these offers (False when the offers repeat, which the fixture's
-- do not).
resolvedBy : RootName -> List PublishedRelation -> Occurrence -> (Verdict ResolvedRead -> Bool) -> Bool
resolvedBy root ps o f = case targetCatalog root ps of
  Right c => f (resolveRead [] c o)
  Left _ => False

resolves : Verdict ResolvedRead -> Bool
resolves (Accepted _) = True
resolves (Declined _) = False

refusedWith : (RefusalKind -> Bool) -> Verdict ResolvedRead -> Bool
refusedWith f (Declined (MkNonEmpty (MkRefusal _ k) _)) = f k
refusedWith _ (Accepted _) = False

isDomainChanged : RefusalKind -> Bool
isDomainChanged (PublishedDomainChanged "metis" "qti" _ "title") = True
isDomainChanged _ = False

isPrivate : RefusalKind -> Bool
isPrivate (PrivateAcrossInstallations "metis" "qti" _) = True
isPrivate _ = False

isNotRecipient : RefusalKind -> Bool
isNotRecipient (NotARecipient "metis" "writer" "qti" _) = True
isNotRecipient _ = False

-- A reader's read resolves against the one catalog its publisher publishes, and an incompatible publisher change (the
-- published attribute's domain) fails to check while the read depends on it; a private relation and a principal the
-- relation is not published to are refused, naming both installations.
publishedChecks : List (String, Bool)
publishedChecks = case names of
  Missing => [("the fixture's names are names", False)]
  Found ns =>
    let read = readTitle ns
        v1 = publications ns SpellText
        v2 = publications ns SpellInt8 in
    [ ("metis's read of QTI's published Item.title resolves", resolvedBy ns.qti v1 read resolves)
    , ("QTI changing Item.title's domain fails metis's read that depends on it", resolvedBy ns.qti v2 read (refusedWith isDomainChanged))
    , ("a read of a relation QTI does not publish is refused as private",
        resolvedBy ns.qti [] read (refusedWith isPrivate))
    , ("a principal the relation is not published to is refused",
        resolvedBy ns.qti v1 ({ principal := ns.writer } read) (refusedWith isNotRecipient))
    , ("a read binding no key of the publication is refused",
        resolvedBy ns.qti v1 ({ binding := KeyedBy (MkNonEmpty (col (userNameLit "title") SpellText) []) } read) (not . resolves))
    , ("a read binding the publication's key resolves", resolvedBy ns.qti v1 ({ binding := KeyedBy (MkNonEmpty (col (userNameLit "id") SpellText) []) } read) resolves)
    , ("the right key name at a different domain is refused",
        resolvedBy ns.qti v1 ({ binding := KeyedBy (MkNonEmpty (col (userNameLit "id") SpellInt8) []) } read) (not . resolves))
    , ("a repeated key column cannot stand for one occurrence",
        let k = col (userNameLit "id") SpellText in
        resolvedBy ns.qti v1 ({ binding := KeyedBy (MkNonEmpty k [k]) } read) (not . resolves))
    , ("the same publication granted to another principal cannot witness this projection",
        case v1 of
          [p@(Publish r _ d ref)] => case project p (Publish r ns.writer d ref) of
            Differs WrongRecipient => True
            _ => False
          _ => False)
    , ("the same principal in another installation cannot witness this projection",
        case v1 of
          [p@(Publish _ u d ref)] => case project p (Publish ns.qti u d ref) of
            Differs WrongRecipient => True
            _ => False
          _ => False)
    , ("an imported key may be a secondary key of the publication",
        case v1 of
          [p@(Publish r u d (MkPublishedRef n h ks))] => case project p (Publish r u d (MkPublishedRef n h (MkNonEmpty (neSingleton 1) (neToList ks)))) of
            Fits _ => True
            _ => False
          _ => False)
    , ("a catalog of another publisher resolves no read of QTI's", resolvedBy ns.metis v1 read (refusedWith isPrivate))
    , ("a catalog offering one publication twice to one recipient is no catalog",
        case targetCatalog ns.qti (v1 ++ v1) of { Left _ => True; Right _ => False }) ]

-- A plain side of a mutable relation (what SetWise receives): its columns, each a name and a type.
mutableSide : String -> NonEmpty (String, TypeDesc) -> ResolvedSide
mutableSide rel cols =
  let attr : (String, TypeDesc) -> BaseAttributeDesc
      attr (a, t) = MkBaseAttribute (nameOf a) t WritingCaller
      r = MkRelation (nameOf rel) (DefinitionBase (neMap (\(a, _) => nameOf a) cols) (WriteMutable (nameOf "G")) (neMap attr cols))
  in MkResolvedSide (MkQualName (MkSchemaName "s") rel) r
       (neMap (\(a, t) => MkSideColumn a 0 t) cols) AllRows AttributesOnly
  where
    nameOf : String -> Name
    nameOf n = case mkName n of
      IsName x => x
      EmptyName => MkName "x" Refl

int8 : TypeDesc
int8 = TypeScalar ScalarInt8

-- Whether the refusals are exactly one, of the kind the predicate names.
oneOf : (RefusalKind -> Bool) -> List Refusal -> Bool
oneOf f [MkRefusal _ k] = f k
oneOf _ _ = False

isArity : RefusalKind -> Bool
isArity (InclusionDependencyArity 2 1) = True
isArity _ = False

isTypes : RefusalKind -> Bool
isTypes (InclusionDependencyTypes _ _ "a") = True
isTypes _ = False

-- Both sides of a set-wise inclusion agree in arity and attribute types before Check.Schema routes it to SetWise.
setWiseAlignChecks : List (String, Bool)
setWiseAlignChecks =
  [ ("a set-wise inclusion of two attributes into one is refused by its arity",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      oneOf isArity (sidesAlignRefusals [] [] (mutableSide "C" (MkNonEmpty ("a", int8) [("b", int8)])) (mutableSide "P" (MkNonEmpty ("k", int8) []))))
  , ("a set-wise inclusion of a text into an int8 is refused by its types",
      oneOf isTypes (sidesAlignRefusals [] [] (mutableSide "C" (MkNonEmpty ("a", TypeText [] BytesUnbounded) [])) (mutableSide "P" (MkNonEmpty ("k", int8) []))))
  , ("aligned set-wise sides pass", null (sidesAlignRefusals [] [] (mutableSide "C" (MkNonEmpty ("a", int8) [])) (mutableSide "P" (MkNonEmpty ("k", int8) []))))
  , ("a natural lies within an int8 (checks' PullDone.tests into TestTally.n)", typeWithin [] (TypeScalar ScalarNatural) int8)
  , ("an int8 does not lie within a natural", not (typeWithin [] int8 (TypeScalar ScalarNatural)))
  , ("a natural does not lie within a predicated refinement of int8 (read as itself, never as its base)",
      not (typeWithin [positive] (TypeScalar ScalarNatural) (TypeRefinement (MkName "Positive" Refl))))
  , ("a natural lies within a refinement of int8 of no predicate",
      typeWithin [plain] (TypeScalar ScalarNatural) (TypeRefinement (MkName "Plain" Refl))) ]
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      oneOf isArity (sidesAlignRefusals (MkKeyTypes [] []) [] (mutableSide "C" (MkNonEmpty ("a", int8) [("b", int8)])) (mutableSide "P" (MkNonEmpty ("k", int8) []))))
  , ("a set-wise inclusion of a text into an int8 is refused by its types",
      oneOf isTypes (sidesAlignRefusals (MkKeyTypes [] []) [] (mutableSide "C" (MkNonEmpty ("a", TypeText [] BytesUnbounded) [])) (mutableSide "P" (MkNonEmpty ("k", int8) []))))
  , ("aligned set-wise sides pass", null (sidesAlignRefusals (MkKeyTypes [] []) [] (mutableSide "C" (MkNonEmpty ("a", int8) [])) (mutableSide "P" (MkNonEmpty ("k", int8) []))))
  , ("a natural lies within an int8 (checks' PullDone.tests into TestTally.n)", typeWithin (MkKeyTypes [] []) (TypeScalar ScalarNatural) int8)
  , ("an int8 does not lie within a natural", not (typeWithin (MkKeyTypes [] []) int8 (TypeScalar ScalarNatural)))
  , ("a natural does not lie within a predicated refinement of int8 (read as itself, never as its base)",
      not (typeWithin (MkKeyTypes [positive] []) (TypeScalar ScalarNatural) (TypeRefinement (MkName "Positive" Refl))))
  , ("a natural lies within a refinement of int8 of no predicate",
      typeWithin (MkKeyTypes [plain] []) (TypeScalar ScalarNatural) (TypeRefinement (MkName "Plain" Refl))) ]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    positive : RefinementDesc
    positive = MkRefinement (MkName "Positive" Refl) int8 (CheckPredicate (ExprLiteral (ValueBoolean True)))
    plain : RefinementDesc
    plain = MkRefinement (MkName "Plain" Refl) int8 CheckNone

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
check : String -> Bool -> IO Bool
check what ok = do
  putStrLn ((if ok then "ok   " else "FAIL ") ++ what)
  pure ok

covering
main : IO ()
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
main = do
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- keyTextBytes over a key's other fields: their room, and whether a key of the text beside them stands.
uuidT : TypeDesc
uuidT = TypeScalar ScalarUuid

int8T : TypeDesc
int8T = TypeScalar ScalarInt8

besideOf : NonEmpty TypeDesc -> TypeDesc
besideOf fs = TypeText [] (BytesBeside fs)

roomOf : NonEmpty TypeDesc -> Integer
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
roomOf fs = either (const (-1)) natToInteger (besideRoom [] fs)
=======
roomOf fs = either (const (-1)) natToInteger (besideRoom (MkKeyTypes [] []) fs)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
roomOf fs = either (const (-1)) natToInteger (besideRoom (MkKeyTypes [] []) fs)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
roomOf fs = either (const (-1)) natToInteger (besideRoom (MkKeyTypes [] []) fs)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

codes : QualName
codes = MkQualName (MkSchemaName "S") "Codes"

-- The key's refusals over its columns in order: a text first, then `rest`.
keyRefused : (0 pg : Pg19Assumed) -> TypeDesc -> List TypeDesc -> List Refusal
keyRefused pg text rest =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  keyRefusals (keyLimits pg) [] codes [] (MkNonEmpty ("code", Found text) (named 0 rest))
=======
  keyRefusals (keyLimits pg) (MkKeyTypes [] []) codes [] (MkNonEmpty ("code", Found text) (named 0 rest))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  keyRefusals (keyLimits pg) (MkKeyTypes [] []) codes [] (MkNonEmpty ("code", Found text) (named 0 rest))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  keyRefusals (keyLimits pg) (MkKeyTypes [] []) codes [] (MkNonEmpty ("code", Found text) (named 0 rest))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    named : Nat -> List TypeDesc -> List (String, Lookup TypeDesc)
    named _ [] = []
    named j (ty :: tys) = ("f" ++ show j, Found ty) :: named (S j) tys

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A key over a sum (QTI's ObjectiveRef in metis analytics): the cell keyed as itself, its tag and its arm's fields,
-- sized at its widest arm; `field` the type of its first arm's field.
nameOf : String -> Name
nameOf s = case mkName s of
  IsName n => n
  EmptyName => assert_total (idris_crash "a test's name is not empty")

refSum : TypeDesc -> SumTypeDesc
refSum field = MkSumType (nameOf "Ref") (nameOf "RefKind")
  (MkNonEmpty (MkSumArm (nameOf "course") [MkAttribute (nameOf "id") field] CheckNone)
    [ MkSumArm (nameOf "unit") [MkAttribute (nameOf "course") (TypeText [] (BytesAtMost (MkSafeInt 64 Refl))), MkAttribute (nameOf "n") (TypeScalar ScalarInt4)] CheckNone
    , MkSumArm (nameOf "none") [] CheckNone ])

sumKeyRefused : (0 pg : Pg19Assumed) -> TypeDesc -> List Refusal
sumKeyRefused pg field =
  keyRefusals (keyLimits pg) (MkKeyTypes [] [refSum field]) codes []
    (MkNonEmpty ("ref", Found (TypeSum (nameOf "Ref"))) [("day", Found (TypeScalar ScalarDate))])

-- metis analytics' ObjectiveResolution: its key [stream, alignmentSource, objective] ends in a sum, ObjectiveRef, of a
-- code arm (a text of 256 bytes) and a guid arm (CfItemId, a uuid); stream is SourceStreamName, a text of 63 bytes. Each
-- refinement stands at its base, the one size a key reads of it.
objectiveRef : SumTypeDesc
objectiveRef = MkSumType (nameOf "ObjectiveRef") (nameOf "ObjectiveRefTag")
  (MkNonEmpty (MkSumArm (nameOf "code") [MkAttribute (nameOf "code") (TypeText [] (BytesAtMost (MkSafeInt 256 Refl)))] CheckNone)
    [ MkSumArm (nameOf "guid") [MkAttribute (nameOf "item") (TypeScalar ScalarUuid)] CheckNone ])

objectiveResolutionRefused : (0 pg : Pg19Assumed) -> List Refusal
objectiveResolutionRefused pg =
  keyRefusals (keyLimits pg) (MkKeyTypes [] [objectiveRef]) codes []
    (MkNonEmpty ("stream", Found (TypeText [] (BytesAtMost (MkSafeInt 63 Refl))))
      [ ("alignmentSource", Found (TypeText [] (BytesAtMost (MkSafeInt 256 Refl))))
      , ("objective", Found (TypeSum (nameOf "ObjectiveRef"))) ])

unboundedText : Refusal -> Bool
unboundedText r = case r.kind of
  UnboundedKeyText _ _ => True
  _ => False

floatKey : Refusal -> Bool
floatKey r = case r.kind of
  NotImplemented (KeyOverFloat _) => True
  _ => False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
tooWide : Refusal -> Bool
tooWide r = case r.kind of
  KeyTooWide _ _ _ _ _ => True
  _ => False

main = do
  pg <- assumePg19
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
  b <- check "ReadingAttempt key text: two patterns, unbounded alone, bound 245 together" (case patternsBound attemptPatterns of
         PatternsAtMost n => n == 245
         _ => False)
  case patternsBound attemptPatterns of
    PatternsAtMost n => putStrLn ("     bound " ++ show n)
    PatternsUnbounded => putStrLn "     unbounded"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  t1 <- check "Assignment.child (^.+$, 69 bytes) within Person.person (^.{1,255}$)"
<<<<<<< 54e92009e35794fd20c088d53537146b011776c1:.jjconflict-side-0/compiler/ir/test/src/CheckRun.idr
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
          (typeWithin [] (TypeText [pat "^.+$"] (BytesAtMost (MkSafeInt 69 Refl))) (TypeText [pat "^.{1,255}$"] BytesUnbounded))
  t2 <- check "Person.person (^.{1,255}$) not within ^.+$ of 69 bytes"
          (not (typeWithin [] (TypeText [pat "^.{1,255}$"] BytesUnbounded) (TypeText [pat "^.+$"] (BytesAtMost (MkSafeInt 69 Refl)))))
  e1 <- check "an enumeration subset (some) within its full enumeration (every)"
          (typeWithin [] (TypeEnum partKind (SubsetSome (MkNonEmpty testKind []))) (TypeEnum partKind SubsetEvery))
  e2 <- check "a full enumeration not within a subset of it"
          (not (typeWithin [] (TypeEnum partKind SubsetEvery) (TypeEnum partKind (SubsetSome (MkNonEmpty testKind [])))))
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  i1 <- check "an index can probe a non-key target of ^.{1,255}$" (probeIndexFits [] [TypeText [pat "^.{1,255}$"] BytesUnbounded])
  i2 <- check "no index can probe an unbounded text" (not (probeIndexFits [] [TypeText [] BytesUnbounded]))
  el <- elabChecks
  if all id [b, t1, t2, e1, e2, i1, i2, el] then exitSuccess else exitWith (ExitFailure 1)
=======
  i1 <- check "an index can probe a non-key target of ^.{1,255}$" (probeIndexFits (keyLimits pg) [] [TypeText [pat "^.{1,255}$"] BytesUnbounded])
  i2 <- check "no index can probe an unbounded text" (not (probeIndexFits (keyLimits pg) [] [TypeText [] BytesUnbounded]))
=======
          (typeWithin (MkKeyTypes [] []) (TypeText [pat "^.+$"] (BytesAtMost (MkSafeInt 69 Refl))) (TypeText [pat "^.{1,255}$"] BytesUnbounded))
=======
          (typeWithin (MkKeyTypes [] []) (TypeText (pat "^.+$") (BytesAtMost (MkSafeInt 69 Refl))) (TypeText (pat "^.{1,255}$") BytesUnbounded))
>>>>>>> 11c448151cafbcaf08ee0862f5bf6e790b593101:compiler/ir/test/src/CheckRun.idr
  t2 <- check "Person.person (^.{1,255}$) not within ^.+$ of 69 bytes"
          (not (typeWithin (MkKeyTypes [] []) (TypeText (pat "^.{1,255}$") BytesUnbounded) (TypeText (pat "^.+$") (BytesAtMost (MkSafeInt 69 Refl)))))
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    PatternsRefused => putStrLn "     refused"
  t1 <- check "Assignment.child (^.+$, 69 bytes) within Person.person (^.{1,255}$)"
          (typeWithin (MkKeyTypes [] []) (TypeText [pat "^.+$"] (BytesAtMost (MkSafeInt 69 Refl))) (TypeText [pat "^.{1,255}$"] BytesUnbounded))
  t2 <- check "Person.person (^.{1,255}$) not within ^.+$ of 69 bytes"
          (not (typeWithin (MkKeyTypes [] []) (TypeText [pat "^.{1,255}$"] BytesUnbounded) (TypeText [pat "^.+$"] (BytesAtMost (MkSafeInt 69 Refl)))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  e1 <- check "an enumeration subset (some) within its full enumeration (every)"
          (typeWithin (MkKeyTypes [] []) (TypeEnum partKind (SubsetSome (MkNonEmpty testKind []))) (TypeEnum partKind SubsetEvery))
  e2 <- check "a full enumeration not within a subset of it"
          (not (typeWithin (MkKeyTypes [] []) (TypeEnum partKind SubsetEvery) (TypeEnum partKind (SubsetSome (MkNonEmpty testKind [])))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  i1 <- check "an index can probe a non-key target of ^.{1,255}$" (probeIndexFits (keyLimits pg) (MkKeyTypes [] []) [TypeText (pat "^.{1,255}$") BytesUnbounded])
  i2 <- check "no index can probe an unbounded text" (not (probeIndexFits (keyLimits pg) (MkKeyTypes [] []) [TypeText [] BytesUnbounded]))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  i1 <- check "an index can probe a non-key target of ^.{1,255}$" (probeIndexFits (keyLimits pg) (MkKeyTypes [] []) [TypeText [pat "^.{1,255}$"] BytesUnbounded])
  i2 <- check "no index can probe an unbounded text" (not (probeIndexFits (keyLimits pg) (MkKeyTypes [] []) [TypeText [] BytesUnbounded]))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  i1 <- check "an index can probe a non-key target of ^.{1,255}$" (probeIndexFits (keyLimits pg) (MkKeyTypes [] []) [TypeText [pat "^.{1,255}$"] BytesUnbounded])
  i2 <- check "no index can probe an unbounded text" (not (probeIndexFits (keyLimits pg) (MkKeyTypes [] []) [TypeText [] BytesUnbounded]))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let oneUuid = roomOf (MkNonEmpty uuidT [])
      uuidInt8 = roomOf (MkNonEmpty uuidT [int8T])
  k1 <- check ("keyTextBytes beside a uuid: " ++ show oneUuid ++ " bytes, the most a btree entry leaves") (oneUuid == 2704 - 8 - 16 - 7)
  k2 <- check ("keyTextBytes beside a uuid and an int8 lowers it: " ++ show uuidInt8) (uuidInt8 == oneUuid - 15)
  k3 <- check "a key of the text beside the fields it was sized by stands" (null (keyRefused pg (besideOf (MkNonEmpty uuidT [])) [uuidT]))
  k4 <- check "a key of it beside one more field is too wide (KeyTooWide)" (any tooWide (keyRefused pg (besideOf (MkNonEmpty uuidT [])) [uuidT, int8T]))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  k5 <- check "a field of no byte bound sizes no text" (case besideRoom [] (MkNonEmpty (TypeText [] BytesUnbounded) []) of { Left (BesideFieldUnsized 0) => True; _ => False })
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  k5 <- check "a field of no byte bound sizes no text" (case besideRoom (MkKeyTypes [] []) (MkNonEmpty (TypeText [] BytesUnbounded) []) of { Left (BesideFieldUnsized 0) => True; _ => False })
  s1 <- check "a key over a sum of bounded fields beside a date stands (the cell keyed as itself)" (null (sumKeyRefused pg (TypeText [] (BytesAtMost (MkSafeInt 64 Refl)))))
  s2 <- check "a key over a sum holding an unbounded text is refused UnboundedKeyText" (any unboundedText (sumKeyRefused pg (TypeText [] BytesUnbounded)))
  s3 <- check "a key over a sum holding a float is refused KeyOverFloat (-0 = 0)" (any floatKey (sumKeyRefused pg (TypeScalar ScalarFloat8)))
  s4 <- check "a key over a sum whose widest arm passes the btree entry is refused KeyTooWide" (any tooWide (sumKeyRefused pg (TypeText [] (BytesAtMost (MkSafeInt 2600 Refl)))))
  s5 <- check "ObjectiveResolution's key [stream, alignmentSource, objective], a sum last, stands (the cell keyed as itself)" (null (objectiveResolutionRefused pg))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  sw <- traverse (\(what, ok) => check what ok) setWiseAlignChecks
  pb <- traverse (\(what, ok) => check what ok) publishedChecks
  el <- elabChecks
  bu <- bundleChecks
  sd <- sideChecks
  dr <- derivedChecks
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  if all id ([b, t1, t2, e1, e2, i1, i2, k1, k2, k3, k4, k5, el, bu, sd, dr] ++ pb ++ sw) then exitSuccess else exitWith (ExitFailure 1)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  if all id ([b, t1, t2, e1, e2, i1, i2, k1, k2, k3, k4, k5, s1, s2, s3, s4, s5, el, bu, sd, dr] ++ pb ++ sw) then exitSuccess else exitWith (ExitFailure 1)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  if all id ([b, t1, t2, e1, e2, i1, i2, k1, k2, k3, k4, k5, s1, s2, s3, s4, s5, el, bu, sd, dr] ++ pb ++ sw) then exitSuccess else exitWith (ExitFailure 1)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  if all id ([b, t1, t2, e1, e2, i1, i2, k1, k2, k3, k4, k5, s1, s2, s3, s4, s5, el, bu, sd, dr] ++ pb ++ sw) then exitSuccess else exitWith (ExitFailure 1)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
