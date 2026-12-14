||| The checker's decisions on metis's real schemas (metis 2d2ed40e, NEXT-ORACLE's audit), run: the bound of analytics'
||| ReadingAttempt key text by the product of its two patterns, an inclusion of a text whose language lies inside its target's,
||| an enumeration subset inside its full enumeration, and an index probing a non-key target. Exits 1 on any failure.
module CheckRun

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
import Grizzle.Check.Place
import Grizzle.Check.Schema.Publication
import Grizzle.TypeSpelling
import ElabRun
import BundleRun
import SideRun
import DerivedRun

%default total

su : PatternFlags
su = MkPatternFlags True

pat : String -> PatternDesc
pat src = MkPattern src su

partKind : Name
partKind = MkName "PartKind" Refl

testKind : Name
testKind = MkName "test" Refl

-- analytics-database ReadingAttempt's second key text: each pattern alone is unbounded; v1 proves 245 bytes for the two together.
attemptPatterns : List PatternDesc
attemptPatterns =
  [ pat "^(fleet(/[^/]*){0,2}|fleet/[^/]*/[^/]*/app:[a-z0-9-]{1,80}(/.*)?|org:.*)$"
  , pat "^(fleet|fleet/(math|reading|language|writing|vocabulary|science)|fleet/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8)|fleet/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8)/app:[a-z0-9]+(-[a-z0-9]+)*|fleet/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8)/app:[a-z0-9]+(-[a-z0-9]+)*/unit:[0-9a-f]{64}|fleet/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8)/app:[a-z0-9]+(-[a-z0-9]+)*/unit:[0-9a-f]{64}/lesson:[0-9a-f]{64}|org:[0-9a-f]{64}|org:[0-9a-f]{64}/(math|reading|language|writing|vocabulary|science)|org:[0-9a-f]{64}/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8))$"
  ]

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
  Right c => f (resolveRead (Spliced {x = ()} []) c o)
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

-- A mutable relation of these columns, each a name and a type.
mutableRelation : String -> NonEmpty (String, TypeDesc) -> RelationDesc
mutableRelation rel cols =
  MkRelation (nameOf rel) (DefinitionBase (neMap (\(a, _) => nameOf a) cols) (WriteMutable (nameOf "G")) (neMap attr cols))
  where
    nameOf : String -> Name
    nameOf n = case mkName n of
      IsName x => x
      EmptyName => MkName "x" Refl
    attr : (String, TypeDesc) -> BaseAttributeDesc
    attr (a, t) = MkBaseAttribute (nameOf a) t WritingCaller

-- An inclusion C(cols) into P(cols) of two mutable relations, as one layer, its two plain sides resolved at their places
-- (what SetWise receives), and the alignment's refusals at the rule.
sidesAlign : NonEmpty (String, TypeDesc) -> NonEmpty (String, TypeDesc) -> Lookup (List Refusal)
sidesAlign cs ps =
  let sideOf : String -> NonEmpty (String, TypeDesc) -> SideDesc
      sideOf r xs = MkSide (nameOf r) (neMap (\(a, _) => TermAttribute (nameOf a)) xs) []
      d = oneLayer (MkSchema (nameOf "s") noNames [] [] [] [mutableRelation "C" cs, mutableRelation "P" ps]
                     [MkConstraint (nameOf "I") Hidden (RuleInclusion (sideOf "C" cs) (sideOf "P" ps))] [] [] [] [] [] [] [] [] [] [] [] [] [] [])
  in case withPlaces1 _ (places1 (descriptionSchemas (rootAt d))) of
       MkNonEmpty (s ** sa) _ => case (withPlaces s.relations (places (schemaRelations sa)), withPlaces s.constraints (places (schemaConstraints sa))) of
         ([(c ** ca), (p ** pa)], [(k ** ka)]) => aligned c ca p pa k.rule (constraintRuleAt ka)
         _ => Missing
  where
    nameOf : String -> Name
    nameOf n = case mkName n of
      IsName x => x
      EmptyName => MkName "x" Refl
    resolved : (r : RelationDesc) -> At r -> (sd : SideDesc) -> At sd -> NonEmpty (String, TypeDesc) -> ResolvedSide
    resolved r ra sd sda cols = MkResolvedSide (MkQualName (MkSchemaName "s") r.name.text) r ra sd sda
                                  (neMap (\(a, t) => MkSideColumn a 0 t) cols) AllRows AttributesOnly
    aligned : (c : RelationDesc) -> At c -> (p : RelationDesc) -> At p -> (rule : ConstraintRuleDesc) -> At rule -> Lookup (List Refusal)
    aligned c ca p pa (RuleInclusion f t) ra =
      Found (sidesAlignRefusals [] ra (resolved c ca f (ruleInclusionFrom ra) cs) (resolved p pa t (ruleInclusionTo ra) ps))
    aligned _ _ _ _ _ _ = Missing

int8 : TypeDesc
int8 = TypeScalar ScalarInt8

-- Whether the refusals are exactly one, of the kind the predicate names.
oneOf : (RefusalKind -> Bool) -> List Refusal -> Bool
oneOf f [MkRefusal _ k] = f k
oneOf _ _ = False

-- Whether the sides resolved and their refusals are exactly one, of the kind the predicate names.
maybeOne : (RefusalKind -> Bool) -> Lookup (List Refusal) -> Bool
maybeOne f (Found rs) = oneOf f rs
maybeOne _ Missing = False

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
      maybeOne isArity (sidesAlign (MkNonEmpty ("a", int8) [("b", int8)]) (MkNonEmpty ("k", int8) [])))
  , ("a set-wise inclusion of a text into an int8 is refused by its types",
      maybeOne isTypes (sidesAlign (MkNonEmpty ("a", TypeText [] BytesUnbounded) []) (MkNonEmpty ("k", int8) [])))
  , ("aligned set-wise sides pass", case sidesAlign (MkNonEmpty ("a", int8) []) (MkNonEmpty ("k", int8) []) of { Found [] => True; _ => False })
  , ("a natural lies within an int8 (checks' PullDone.tests into TestTally.n)", typeWithin [] (TypeScalar ScalarNatural) int8)
  , ("an int8 does not lie within a natural", not (typeWithin [] int8 (TypeScalar ScalarNatural)))
  , ("a natural does not lie within a predicated refinement of int8 (read as itself, never as its base)",
      not (typeWithin [positive] (TypeScalar ScalarNatural) (TypeRefinement (MkName "Positive" Refl))))
  , ("a natural lies within a refinement of int8 of no predicate",
      typeWithin [plain] (TypeScalar ScalarNatural) (TypeRefinement (MkName "Plain" Refl))) ]
  where
    positive : RefinementDesc
    positive = MkRefinement (MkName "Positive" Refl) int8 (CheckPredicate (ExprLiteral (ValueBoolean True)))
    plain : RefinementDesc
    plain = MkRefinement (MkName "Plain" Refl) int8 CheckNone

check : String -> Bool -> IO Bool
check what ok = do
  putStrLn ((if ok then "ok   " else "FAIL ") ++ what)
  pure ok

covering
main : IO ()
-- keyTextBytes over a key's other fields: their room, and whether a key of the text beside them stands.
uuidT : TypeDesc
uuidT = TypeScalar ScalarUuid

int8T : TypeDesc
int8T = TypeScalar ScalarInt8

besideOf : NonEmpty TypeDesc -> TypeDesc
besideOf fs = TypeText [] (BytesBeside fs)

roomOf : NonEmpty TypeDesc -> Integer
roomOf fs = either (const (-1)) natToInteger (besideRoom [] fs)

codes : QualName
codes = MkQualName (MkSchemaName "S") "Codes"

-- The key's refusals over its columns in order: a text first, then `rest`.
keyRefused : (0 pg : Pg19Assumed) -> TypeDesc -> List TypeDesc -> List Refusal
keyRefused pg text rest =
  keyRefusals (keyLimits pg) [] codes (rootAt d) (MkNonEmpty ((d ** rootAt d), "code", Found text) (named 0 rest))
  where
    -- the kinds are what these checks read; every column stands at the one description's root
    d : SemanticDesc
    d = oneLayer (MkSchema (MkName "S" Refl) noNames [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [])
    named : Nat -> List TypeDesc -> List ((x : SemanticDesc ** At x), String, Lookup TypeDesc)
    named _ [] = []
    named j (ty :: tys) = ((d ** rootAt d), "f" ++ show j, Found ty) :: named (S j) tys

tooWide : Refusal -> Bool
tooWide r = case r.kind of
  KeyTooWide _ _ _ _ _ => True
  _ => False

main = do
  pg <- assumePg19
  b <- check "ReadingAttempt key text: two patterns, unbounded alone, bound 245 together" (case patternsBound attemptPatterns of
         PatternsAtMost n => n == 245
         _ => False)
  case patternsBound attemptPatterns of
    PatternsAtMost n => putStrLn ("     bound " ++ show n)
    PatternsUnbounded => putStrLn "     unbounded"
    PatternsRefused => putStrLn "     refused"
  t1 <- check "Assignment.child (^.+$, 69 bytes) within Person.person (^.{1,255}$)"
          (typeWithin [] (TypeText [pat "^.+$"] (BytesAtMost (MkSafeInt 69 Refl))) (TypeText [pat "^.{1,255}$"] BytesUnbounded))
  t2 <- check "Person.person (^.{1,255}$) not within ^.+$ of 69 bytes"
          (not (typeWithin [] (TypeText [pat "^.{1,255}$"] BytesUnbounded) (TypeText [pat "^.+$"] (BytesAtMost (MkSafeInt 69 Refl)))))
  e1 <- check "an enumeration subset (some) within its full enumeration (every)"
          (typeWithin [] (TypeEnum partKind (SubsetSome (MkNonEmpty testKind []))) (TypeEnum partKind SubsetEvery))
  e2 <- check "a full enumeration not within a subset of it"
          (not (typeWithin [] (TypeEnum partKind SubsetEvery) (TypeEnum partKind (SubsetSome (MkNonEmpty testKind [])))))
  i1 <- check "an index can probe a non-key target of ^.{1,255}$" (probeIndexFits (keyLimits pg) [] [TypeText [pat "^.{1,255}$"] BytesUnbounded])
  i2 <- check "no index can probe an unbounded text" (not (probeIndexFits (keyLimits pg) [] [TypeText [] BytesUnbounded]))
  let oneUuid = roomOf (MkNonEmpty uuidT [])
      uuidInt8 = roomOf (MkNonEmpty uuidT [int8T])
  k1 <- check ("keyTextBytes beside a uuid: " ++ show oneUuid ++ " bytes, the most a btree entry leaves") (oneUuid == 2704 - 8 - 16 - 7)
  k2 <- check ("keyTextBytes beside a uuid and an int8 lowers it: " ++ show uuidInt8) (uuidInt8 == oneUuid - 15)
  k3 <- check "a key of the text beside the fields it was sized by stands" (null (keyRefused pg (besideOf (MkNonEmpty uuidT [])) [uuidT]))
  k4 <- check "a key of it beside one more field is too wide (KeyTooWide)" (any tooWide (keyRefused pg (besideOf (MkNonEmpty uuidT [])) [uuidT, int8T]))
  k5 <- check "a field of no byte bound sizes no text" (case besideRoom [] (MkNonEmpty (TypeText [] BytesUnbounded) []) of { Left (BesideFieldUnsized 0) => True; _ => False })
  sw <- traverse (\(what, ok) => check what ok) setWiseAlignChecks
  pb <- traverse (\(what, ok) => check what ok) publishedChecks
  el <- elabChecks
  bu <- bundleChecks
  sd <- sideChecks
  dr <- derivedChecks
  if all id ([b, t1, t2, e1, e2, i1, i2, k1, k2, k3, k4, k5, el, bu, sd, dr] ++ pb ++ sw) then exitSuccess else exitWith (ExitFailure 1)
