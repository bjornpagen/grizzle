||| C-DESC's acceptance, on every compile input of the corpus (desc-corpus/,
||| written by the TypeScript writer, packages/schema, from its fixture modules and the wire's example):
|||
||| - Round trip: each text reads, and writes back byte-identical, its digest the TypeScript writer's.
||| - Permutation: the description with every set reversed writes the same text and the same digest.
||| - Sidecars: the digest and the description's text are the same with the spans and the emit map emptied.
||| - Preorder: nodeIndex and nodeIndexes name the nodes the writer's spans name.
||| - Refusals: every non-canonical mutation of a corpus text is refused with its code and the path of its node.
|||
||| Each `<name>.desc` is one compile input's canonical text (kept out of the formatter's reach), `<name>.digest` its
||| description's digest as the TypeScript writer computes it.
|||
||| `idris2 --build grizzle-core-desc-test.ipkg && build/exec/grizzle-core-desc-test desc-corpus [sink.desc]` (the
||| optional second path receives the every-arm input's text, for the TypeScript reader's cross-check).
module DescTest

import Data.List
import Data.String
import System
import System.File
import System.Directory
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Base.Bytes
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.Decode

%default total

||| A compile input's text read as the engine reads it: its UTF-8 bytes, through the canonical JSON reader.
decodeText : String -> DescRead
decodeText s = decodeInputBytes (bytesFromUtf8 s)

------------------------------------------------------------------------------------------------------------------------
-- Every set reversed
------------------------------------------------------------------------------------------------------------------------

revNE : Prelude.NonEmpty a -> Prelude.NonEmpty a
revNE = neReverse

mapNE : (a -> b) -> Prelude.NonEmpty a -> Prelude.NonEmpty b
mapNE f (MkNonEmpty x xs) = MkNonEmpty (f x) (map f xs)

rType : TypeDesc -> TypeDesc
rType (TypeText ps b) = TypeText (reverse ps) b
rType (TypeRange e) = TypeRange (rType e)
rType (TypeEnum n (SubsetSome vs)) = TypeEnum n (SubsetSome (revNE vs))
rType t = t

rAttr : AttributeDesc -> AttributeDesc
rAttr a = MkAttribute a.name (rType a.type)

rValue : ValueDesc -> ValueDesc
rValue (ValueTyped t x) = ValueTyped (rType t) x
rValue v = v

mutual
  rExpr : ExprDesc -> ExprDesc
  rExpr (ExprLiteral v) = ExprLiteral (rValue v)
  rExpr (ExprCompute f as) = ExprCompute f (rExprs as)
  rExpr (ExprCompare o l r) = ExprCompare o (rExpr l) (rExpr r)
  rExpr (ExprAnd (MkNonEmpty a as)) = ExprAnd (revNE (MkNonEmpty (rExpr a) (rExprs as)))
  rExpr (ExprOr (MkNonEmpty a as)) = ExprOr (revNE (MkNonEmpty (rExpr a) (rExprs as)))
  rExpr (ExprNot a) = ExprNot (rExpr a)
  rExpr (ExprCond p t f) = ExprCond (rExpr p) (rExpr t) (rExpr f)
  rExpr (ExprBetween a l h) = ExprBetween (rExpr a) (rExpr l) (rExpr h)
  rExpr (ExprIn a vs) = ExprIn (rExpr a) (revNE (mapNE rValue vs))
  rExpr (ExprCast t a) = ExprCast (rType t) (rExpr a)
  rExpr (ExprSemijoin s bs) = ExprSemijoin (rSource s) (reverse (rBindings bs))
  rExpr (ExprAntijoin s bs) = ExprAntijoin (rSource s) (reverse (rBindings bs))
  rExpr (ExprCall f as) = ExprCall f (reverse (rArgs as))
  rExpr (ExprConstantAt r a (MkNonEmpty k ks)) = ExprConstantAt r a (MkNonEmpty (rExpr k) (rExprs ks))
  rExpr (ExprConstantHas r (MkNonEmpty k ks)) = ExprConstantHas r (MkNonEmpty (rExpr k) (rExprs ks))
  rExpr (ExprSumTag a) = ExprSumTag (rExpr a)
  rExpr (ExprSumAttribute a t n) = ExprSumAttribute (rExpr a) t n
  rExpr (ExprSumMake s t as) = ExprSumMake s t (reverse (rArgs as))
  rExpr (ExprCases s (MkNonEmpty a as)) = ExprCases (rExpr s) (revNE (MkNonEmpty (rArm a) (rArms as)))
  rExpr e = e

  rExprs : List ExprDesc -> List ExprDesc
  rExprs [] = []
  rExprs (e :: es) = rExpr e :: rExprs es

  rBindings : List BindingDesc -> List BindingDesc
  rBindings [] = []
  rBindings (MkBinding a v :: bs) = MkBinding a (rExpr v) :: rBindings bs

  rArgs : List ArgumentDesc -> List ArgumentDesc
  rArgs [] = []
  rArgs (MkArgument n v :: as) = MkArgument n (rExpr v) :: rArgs as

  rArm : CaseArmDesc -> CaseArmDesc
  rArm (MkCaseArm t v) = MkCaseArm t (rExpr v)

  rArms : List CaseArmDesc -> List CaseArmDesc
  rArms [] = []
  rArms (a :: as) = rArm a :: rArms as

  rSource : SourceDesc -> SourceDesc
  rSource (SourceQuery n bs) = SourceQuery n (reverse (rArgs bs))
  rSource (SourceCall f as) = SourceCall f (reverse (rArgs as))
  rSource s = s

rCheck : CheckDesc -> CheckDesc
rCheck (CheckPredicate p) = CheckPredicate (rExpr p)
rCheck c = c

rRule : RuleDesc -> RuleDesc
rRule r =
  MkRule (map (\a => MkAtom (rSource a.source) (reverse (rBindings a.bindings))) r.atoms)
         (reverse (rExprs r.selection))
         (revNE (mapNE (\p => MkProjected p.name (rHead p.head)) r.projection))
  where
    rHead : HeadDesc -> HeadDesc
    rHead (HeadTerm v) = HeadTerm (rExpr v)
    rHead (HeadAggregate f a) = HeadAggregate f (rExpr a)
    rHead h = h

rRel : RelationExprDesc -> RelationExprDesc
rRel (RelRules rs) = RelRules (revNE (mapNE rRule rs))
rRel (RelValues h ts) = RelValues (revNE (mapNE rAttr h)) (reverse (map (\t => reverse (map rValue t)) ts))
rRel (RelRecursive h b i) = RelRecursive (revNE (mapNE rAttr h)) (revNE (mapNE rRule b)) (revNE (mapNE rRule i))
rRel (RelNest i n c ch) = RelNest (rRel i) n c (rRel ch)
rRel (RelOrder i by) = RelOrder (rRel i) by
rRel (RelTake i c) = RelTake (rRel i) c
rRel (RelNearest i by c) = RelNearest (rRel i) by c
rRel (RelPage i by f) = RelPage (rRel i) by f

rParam : ParamDesc -> ParamDesc
rParam p = MkParam p.name (pt p.type)
  where
    pt : ParamTypeDesc -> ParamTypeDesc
    pt (ParamScalar t) = ParamScalar (rType t)
    pt (ParamRelation h) = ParamRelation (revNE (mapNE col h))
      where
        col : ParamColumnDesc -> ParamColumnDesc
        col (MkParamColumn n (ColumnValue t)) = MkParamColumn n (ColumnValue (rType t))
        col c = c
    pt (ParamPattern f) = ParamPattern f

rSide : SideDesc -> SideDesc
rSide s = MkSide s.relation s.terms (reverse (rExprs s.whereConjuncts))

rConstraint : ConstraintDesc -> ConstraintDesc
rConstraint c = MkConstraint c.name c.disclosure (rule c.rule)
  where
    rule : ConstraintRuleDesc -> ConstraintRuleDesc
    rule (RuleKey s) = RuleKey (rSide s)
    rule (RuleInclusion f t) = RuleInclusion (rSide f) (rSide t)
    rule (RuleTuple r p) = RuleTuple r (rExpr p)
    rule (RuleDenial v) = RuleDenial (rRel v)
    rule (RuleSequence m s) = RuleSequence (rSide m) s
    rule (RuleHierarchy m s r) = RuleHierarchy (rSide m) s r
    rule r = r

rRelation : RelationDesc -> RelationDesc
rRelation r = MkRelation r.name r.key (def r.definition)
  where
    writing : WritingDesc -> WritingDesc
    writing (WritingComputed e) = WritingComputed (rExpr e)
    writing w = w
    def : DefinitionDesc -> DefinitionDesc
    def (DefinitionBase m g as) = DefinitionBase m g (revNE (mapNE (\a => MkBaseAttribute a.name (rType a.type) (writing a.writing)) as))
    def (DefinitionDerived h b) = DefinitionDerived (revNE (mapNE rAttr h)) (rRel b)

rTuples : PolicyTuplesDesc -> PolicyTuplesDesc
rTuples (PolicyWhere p) = PolicyWhere (rExpr p)
rTuples t = t

rPolicy : PolicyDesc -> PolicyDesc
rPolicy p = MkPolicy p.principal p.relation (rule p.rule)
  where
    rule : PolicyRuleDesc -> PolicyRuleDesc
    rule (RuleRead as u) = RuleRead (revNE as) (rTuples u)
    rule (RuleInsert c) = RuleInsert (rTuples c)
    rule (RuleUpdate as u c) = RuleUpdate (revNE as) (rTuples u) (rTuples c)
    rule (RuleDelete u) = RuleDelete (rTuples u)

rUpdate : UpdateProgramDesc -> UpdateProgramDesc
rUpdate u =
  MkUpdateProgram u.name u.mode (reverse (map rParam u.params)) (revNE (mapNE change u.changes))
                  (reverse (map (\r => MkReadBack r.name (rRel r.body)) u.reads)) (reverse u.expected)
  where
    tuples : TuplesDesc -> TuplesDesc
    tuples (TuplesExpr b) = TuplesExpr (rRel b)
    tuples t = t
    change : ChangeDesc -> ChangeDesc
    change c = MkChange c.op c.relation (tuples c.tuples) (reverse (rExprs c.guards))

rEndpoint : EndpointDesc -> EndpointDesc
rEndpoint (EndpointMcp n t l p d a ts rs) = EndpointMcp n t l p d a (revNE ts) (reverse (map res rs))
  where
    res : McpResourceDesc -> McpResourceDesc
    res (ResourceApp n' h c b) = ResourceApp n' h (MkCsp (reverse c.connect) (reverse c.resource) (reverse c.frame) (reverse c.baseUri)) b
    res r = r
rEndpoint (EndpointHttp n l p rs) = EndpointHttp n l p (revNE rs)

rPayload : PayloadDesc -> PayloadDesc
rPayload p = MkPayload (reverse (map attr p.attributes))
  where
    attr : PayloadAttributeDesc -> PayloadAttributeDesc
    attr (PayloadSequence n (ElementTuple as)) = PayloadSequence n (ElementTuple (revNE as))
    attr (PayloadTagged n as) = PayloadTagged n (mapNE (\t => MkTaggedArm t.tag (reverse t.attributes)) as)
    attr a = a

rFinish : FinishDesc -> FinishDesc
rFinish f = MkFinish (reverse f.reads) (rPayload f.output) (err f.error) f.uses f.retry f.waits f.commit
  where
    err : ErrorPayloadDesc -> ErrorPayloadDesc
    err (ErrorPayload p) = ErrorPayload (rPayload p)
    err e = e

mutual
  rSpawn : SpawnDesc -> SpawnDesc
  rSpawn (SpawnOne t i) = SpawnOne t (reverse (rArgs i))
  rSpawn (SpawnEach o s t i) = SpawnEach o s t (reverse (rArgs i))
  rSpawn (SpawnByArm a (MkNonEmpty x xs)) = SpawnByArm a (revNE (MkNonEmpty (rArmSpawns x) (rArmSpawnsList xs)))

  rSpawns : List SpawnDesc -> List SpawnDesc
  rSpawns [] = []
  rSpawns (s :: ss) = rSpawn s :: rSpawns ss

  rArmSpawns : ArmSpawnsDesc -> ArmSpawnsDesc
  rArmSpawns (MkArmSpawns t ss) = MkArmSpawns t (rSpawns ss)

  rArmSpawnsList : List ArmSpawnsDesc -> List ArmSpawnsDesc
  rArmSpawnsList [] = []
  rArmSpawnsList (a :: as) = rArmSpawns a :: rArmSpawnsList as

rFlow : FlowDesc -> FlowDesc
rFlow f =
  MkFlow f.name f.writer (reverse (map task f.tasks)) (reverse (map grp f.groups)) (reverse (map root f.roots))
         (reverse (map (\e => MkEdge e.name e.from e.to (rSpawns e.spawns)) f.edges)) (reverse f.resources)
         (reverse f.pauseHandles)
  where
    task : TaskDesc -> TaskDesc
    task t = MkTask t.name (rPayload t.input) (rPayload t.output) t.error (reverse t.reads) (reverse t.awaits) t.uses
                    t.retry t.waits t.due t.commit
    grp : TaskGroupDesc -> TaskGroupDesc
    grp g = MkTaskGroup g.name (rPayload g.input) (rSpawns g.start) (rFinish g.finish)
    root : RootDesc -> RootDesc
    root r = MkRoot r.name r.trigger r.source (rPayload r.input) (rSpawns r.start) (rFinish r.finish) r.exclusive
                    r.window r.precondition

rClaimsSource : ClaimsSourceDesc -> ClaimsSourceDesc
rClaimsSource (SourceMembership o rs) = SourceMembership o (revNE rs)
rClaimsSource c = c

rSchema : SchemaDesc -> SchemaDesc
rSchema s =
  MkSchema s.name (reverse s.bases)
    (reverse (map (\r => MkRefinement r.name (rType r.base) (rCheck r.check)) s.refinements))
    (reverse (map enum s.enumerations))
    (reverse (map (\x => MkSumType x.name (mapNE (\a => MkSumArm a.tag (reverse (map rAttr a.attributes)) (rCheck a.check)) x.arms)) s.sums))
    (reverse (map rRelation s.relations)) (reverse (map rConstraint s.constraints)) (reverse s.lockGroups)
    (reverse s.functions) (reverse (map (\c => MkClaims c.name (revNE (mapNE rAttr c.attributes)) (rClaimsSource c.source)) s.claims))
    (reverse (map rPolicy s.policies))
    (reverse (map (\q => MkQuery q.name q.cardinality (reverse (map rParam q.params)) (rRel q.body)) s.queries))
    (reverse (map rUpdate s.updatePrograms))
    (reverse (map (\p => MkPrincipal p.name (reverse p.claims) (reverse p.gates) (reverse p.reads) (reverse p.updates) (reverse p.releases) (reverse p.hiddenReads)) s.principals))
    (reverse (map (\l => MkLoginRole l.name (revNE l.principals) l.connections l.slaMillis) s.loginRoles))
    (reverse (map rEndpoint s.endpoints)) (reverse (map rFlow s.flows))
    (reverse (map (\e => MkOwnerExport e.name e.relation (revNE e.roles)) s.exports))
    (reverse (map (\i => MkOwnerImport i.name i.installation i.exportName (revNE (mapNE rAttr i.heading))) s.imports))
    (reverse (map (\g => MkGate g.name (rExpr g.predicate)) s.gates))
  where
    enum : EnumerationDesc -> EnumerationDesc
    enum e = case e.values of
      ValuesUnordered vs => MkEnumeration e.name (ValuesUnordered (revNE vs))
      v => e

rInterface : InterfaceDesc -> InterfaceDesc
rInterface i = MkInterface i.installation (window i.window)
  where
    ex : ExportInterfaceDesc -> ExportInterfaceDesc
    ex e = MkExportInterface e.layer e.name (revNE (mapNE rAttr e.heading)) (reverse (map revNE e.keys)) (revNE e.roles)
                             e.definition e.monotone (reverse e.imports) e.advice
    gen : GenerationDesc -> GenerationDesc
    gen (MkGeneration n ok es) = MkGeneration n ok (reverse (map ex es))
    window : InterfaceWindowDesc -> InterfaceWindowDesc
    window (WindowSettled c) = WindowSettled (gen c)
    window (WindowTransition (MkGeneration pn pok pes) (MkGeneration nn nok nes) prf) =
      WindowTransition (MkGeneration pn pok (reverse (map ex pes))) (MkGeneration nn nok (reverse (map ex nes))) prf

||| The compile input with every set reversed (and `schemas`, whose order the writer computes).
permuted : CompileInput -> CompileInput
permuted i =
  MkCompileInput (MkSemanticDesc i.description.root (revNE (mapNE rSchema i.description.schemas)))
                 (reverse (map rInterface i.interfaces))
                 (MkSpanTable (reverse i.spans.files) (map flipFile i.spans.spans)) (MkEmitMap (reverse i.emit.exports))
                 i.installation
  where
    ||| A span's file index into the reversed files.
    flipFile : NodeSpan -> NodeSpan
    flipFile n = MkNodeSpan n.node (minus (minus (length i.spans.files) 1) n.file) n.line n.column n.lineFromOne n.columnFromOne

------------------------------------------------------------------------------------------------------------------------
-- The checks
------------------------------------------------------------------------------------------------------------------------

||| Where two texts first differ, for a failure's message.
firstDiff : String -> String -> String
firstDiff a b = go 0 (unpack a) (unpack b)
  where
    go : Nat -> List Char -> List Char -> String
    go i (x :: xs) (y :: ys) = if x == y then go (S i) xs ys else " (at " ++ show i ++ ": " ++ pack (take 120 (x :: xs)) ++ " | " ++ pack (take 120 (y :: ys)) ++ ")"
    go i _ _ = " (one ends at " ++ show i ++ ")"

record Tally where
  constructor MkTally
  passed : Nat
  failed : List String

check : String -> Bool -> Tally -> Tally
check what True t = { passed $= S } t
check what False t = { failed $= (what ::) } t

||| The first occurrence of `old` in `s` replaced by `new`.
replaceFirst : String -> String -> String -> String
replaceFirst old new s = go [] (unpack s)
  where
    o : List Char
    o = unpack old
    go : List Char -> List Char -> String
    go before [] = s
    go before rest@(c :: cs) =
      if isPrefixOf o rest then pack (reverse before) ++ new ++ pack (drop (length o) rest) else go (c :: before) cs

refusedWith : ReadCode -> DescRead -> Bool
refusedWith NonCanonical (NotDecoded u) = case u.code of NonCanonical => True; _ => False
refusedWith UnknownFormat (NotDecoded u) = case u.code of UnknownFormat => True; _ => False
refusedWith _ (Decoded _) = False

refusedAt : JsonPath -> DescRead -> Bool
refusedAt p (NotDecoded u) = u.path == p
refusedAt _ (Decoded _) = False

describe : DescRead -> String
describe (Decoded _) = "decoded"
describe (NotDecoded u) = "refused at " ++ show (length u.path) ++ " segments: " ++ u.message

||| A set's first two elements swapped: the input's emit map out of order.
swapExports : Json -> Json
swapExports (JObject ms) = JObject (map go ms)
  where
    swap : Json -> Json
    swap (JObject es) = JObject (map (\(k, v) => if k == "exports" then (k, sw v) else (k, v)) es)
      where
        sw : Json -> Json
        sw (JArray (a :: b :: rest)) = JArray (b :: a :: rest)
        sw (JArray (a :: rest)) = JArray (a :: a :: rest)
        sw j = j
    swap j = j
    go : (String, Json) -> (String, Json)
    go (k, v) = if k == "emit" then (k, swap v) else (k, v)
swapExports j = j

roundTrip : String -> String -> String -> Tally -> Tally
roundTrip file text digest t =
  case decodeText text of
    NotDecoded u => check (file ++ ": reads (" ++ u.message ++ ")") False t
    Decoded i =>
      let t1 = check (file ++ ": writes back byte-identical") (encodeInput i == text) t
          t2 = check (file ++ ": its digest is the TypeScript writer's") (descDigestHex i.description == digest) t1
          p = permuted i
          t3 = check (file ++ ": every set reversed writes the same text" ++ firstDiff (encodeInput p) text) (encodeInput p == text) t2
          t4 = check (file ++ ": every set reversed has the same digest")
                     (descDigestHex p.description == descDigestHex i.description) t3
          bare = MkCompileInput i.description [] (MkSpanTable [] []) (MkEmitMap []) i.installation
          t5 = check (file ++ ": the sidecars are never hashed")
                     (andB (descDigestHex bare.description == descDigestHex i.description)
                           (encodeDesc bare.description == encodeDesc i.description)) t4
          spanned = map (\s => s.node) i.spans.spans
          t6 = check (file ++ ": every span names a node nodeIndex reaches") (all (< objectCount (encodeDescJson i.description)) spanned) t5
      in t6

refusals : String -> String -> Tally -> Tally
refusals file text t =
  let c = \what, code, mutated, tl =>
            -- a mutation with nothing to change in the input (no span, no export) is not applicable to it
            if mutated == text then tl
            else check (file ++ ": " ++ what ++ " is refused " ++ describe (decodeText mutated)) (refusedWith code (decodeText mutated)) tl
      t1 = c "whitespace" NonCanonical (replaceFirst "{" "{ " text) t
      t2 = c "another version" UnknownFormat (replaceFirst "\"version\":3" "\"version\":2" text) t1
      t3 = c "another format" UnknownFormat (replaceFirst "\"format\":\"grizzle.desc\"" "\"format\":\"grizzle.dess\"" text) t2
      t4 = c "an unknown kind" NonCanonical (replaceFirst "\"kind\":\"caller\"" "\"kind\":\"callers\"" text) t3
      t5 = c "an extra member" NonCanonical (replaceFirst "{\"description\":" "{\"a\":true,\"description\":" text) t4
      t6 = c "an empty NonEmpty array" NonCanonical (replaceFirst "\"key\":[\"" "\"key\":[],\"x\":[\"" text) t5
      t7 = c "a fraction" NonCanonical (replaceFirst "\"line\":" "\"line\":1.5,\"l\":" text) t6
      t8 = c "a span past the last node" NonCanonical (replaceFirst "\"node\":" "\"node\":9999999" text) t7
      t9 = c "a decomposed (non-NFC) string" NonCanonical (replaceFirst "\"name\":\"" "\"name\":\"e\x0301" text) t8
      t10 = c "a missing member" NonCanonical (replaceFirst "\"root\":" "\"rout\":" text) t9
      swapped = case readCanonical (bytesFromUtf8 text) of
        Canonical j => printJson (swapExports j)
        NotCanonical _ => text
      d = decodeText swapped
      t11 = if swapped == text then t10 else check (file ++ ": a set out of order or holding a duplicate is refused at its first element " ++ describe d)
                  (andB (refusedWith NonCanonical d) (refusedAt [AtKey "emit", AtKey "exports", AtIndex 0] d)) t10
  in t11

||| The wire's example names nodes 1, 2 and 7 by their spans.
preorder : String -> Tally -> Tally
preorder text t = case decodeText text of
  NotDecoded _ => check "doc example: reads" False t
  Decoded i =>
    let d = i.description
        layer = [AtKey "schemas", AtIndex 0]
        paths = [[], layer, layer ++ [AtKey "refinements", AtIndex 0], layer ++ [AtKey "relations", AtIndex 0], [AtKey "nope"]]
    in check "doc example: nodeIndexes name the writer's spanned nodes"
             (nodeIndexes d paths == [Found 0, Found 1, Found 2, Found 7, Missing])
             (check "doc example: nodeIndex agrees" (nodeIndex d (layer ++ [AtKey "relations", AtIndex 0]) == Found 7) t)

------------------------------------------------------------------------------------------------------------------------
-- Every arm: a compile input holding every constructor of Desc.Ast at least once
------------------------------------------------------------------------------------------------------------------------

nm : String -> Name
nm s = case mkName s of
  IsName n => n
  EmptyName => MkName "empty" Refl

si : Integer -> SafeInt
si n = case mkSafeInt n of
  IsSafeInt i => i
  OutOfRange => MkSafeInt 0 Refl

pos : Integer -> PositiveInt
pos n = case mkPositiveInt n of
  IsPositiveInt p => p
  NotPositiveInt => MkPositiveInt 1 Refl

ne : a -> List a -> Prelude.NonEmpty a
ne = MkNonEmpty

||| Literals of the refined texts, each checked (the checks do not reduce at type-checking time): a literal that
||| fails its check is left out, and `sinkLiterals` counts them, so a dropped literal fails the test.
intTexts : List String -> List ValueDesc
intTexts = concatMap (\s => case checkBool (isIntegerText s) of
  IsTrue p => [ValueInteger (MkIntegerText s p)]
  IsFalse _ => [])

decTexts : List String -> List ValueDesc
decTexts = concatMap (\s => case checkBool (isDecimalText s) of
  IsTrue p => [ValueDecimal (MkDecimalText s p)]
  IsFalse _ => [])

paths : List String -> List ProjectPath
paths = concatMap (\s => case checkBool (isProjectPath s) of
  IsTrue p => [MkProjectPath s p]
  IsFalse _ => [])

int : String -> ExprDesc
int s = case intTexts [s] of
  (v :: _) => ExprLiteral v
  [] => ExprValue

attr : String -> TypeDesc -> AttributeDesc
attr n t = MkAttribute (nm n) t

text : TypeDesc
text = TypeText [MkPattern "^a+$" (MkPatternFlags False), MkPattern "b" (MkPatternFlags True)] (BytesAtMost (si 64))

||| Every type arm, every scalar kind among them.
types : List TypeDesc
types =
  map TypeScalar scalarKinds ++
  [ TypeNumeric PrecisionAny, TypeNumeric PrecisionIntegral, TypeNumeric (PrecisionFixed (si 12) (si (-2))), text, TypeText [] BytesUnbounded
  , TypeRange (TypeScalar ScalarTimestamp), TypeVector (si 3), TypeBytea BytesUnbounded ContentOpaque, TypeBytea (BytesAtMost (si 16)) ContentUtf8, TypeSearch SearchSimple, TypeSearch SearchEnglish
  , TypeRefinement (nm "R"), TypeSum (nm "S"), TypeEnum (nm "E") SubsetEvery, TypeEnum (nm "E") (SubsetSome (ne (nm "b") [nm "a"]))
  , TypeSet (nm "E") ]

heading : Prelude.NonEmpty AttributeDesc
heading = ne (attr "z" text) (zipWith (\i, t => attr ("a" ++ show i) t) [the Nat 0 .. 40] types)

values : List ValueDesc
values =
  [ValueText "t\n\"\x1F\x7F\x2028"] ++ intTexts ["-12", "0"] ++ decTexts ["-0.50"] ++
  [ ValueBoolean True, ValueBoolean False, ValueTyped (TypeScalar ScalarDate) "2026-12-13" ]

lit : ValueDesc -> ExprDesc
lit = ExprLiteral

arg : String -> ExprDesc -> ArgumentDesc
arg n e = MkArgument (nm n) e

||| Every expression arm, every compute function and comparison among them.
exprs : List ExprDesc
exprs =
  [ ExprAttribute 1 (nm "a"), ExprOuter (nm "o"), ExprParam (nm "p"), ExprClaim (nm "C") (nm "sub"), ExprValue
  , ExprField (nm "f"), ExprRow (nm "r"), ExprInput (nm "i"), ExprOutput (nm "o"), ExprElement
  , ExprElementAttribute (nm "e"), ExprTransactionTime ] ++
  map lit values ++
  map (\f => ExprCompute f [ExprValue, int "2"]) computeFns ++
  map (\o => ExprCompare o ExprValue (ExprField (nm "f"))) compareOps ++
  [ ExprAnd (ne (ExprField (nm "b")) [ExprField (nm "a"), ExprField (nm "a")]), ExprOr (ne ExprValue [ExprTransactionTime])
  , ExprNot ExprValue, ExprCond ExprValue (ExprField (nm "x")) (ExprField (nm "y"))
  , ExprBetween ExprValue (int "1") (int "9")
  , ExprIn ExprValue (ne (ValueBoolean True) [ValueBoolean False]), ExprCast (TypeScalar ScalarInt8) ExprValue
  , ExprSemijoin (SourceRelation (nm "T")) [MkBinding (nm "k") ExprValue, MkBinding (nm "j") (ExprParam (nm "p"))]
  , ExprAntijoin (SourceQuery (nm "Q") [arg "x" ExprValue]) []
  , ExprSemijoin (SourceRelationParam (nm "rows")) [], ExprAntijoin SourceSelf []
  , ExprSemijoin (SourceCall (nm "fn") [arg "b" ExprValue, arg "a" ExprValue]) []
  , ExprCall (nm "fn") [arg "x" ExprValue], ExprConstantAt (nm "K") (nm "v") (ne ExprValue [ExprField (nm "k")])
  , ExprConstantHas (nm "K") (ne ExprValue []), ExprSumTag ExprValue, ExprSumAttribute ExprValue (nm "t") (nm "a")
  , ExprSumMake (nm "S") (nm "t") [arg "b" ExprValue, arg "a" ExprValue]
  , ExprCases ExprValue (ne (MkCaseArm (nm "y") ExprValue) [MkCaseArm (nm "x") ExprValue]) ]

pred : ExprDesc
pred = ExprAnd (ne ExprValue (drop 1 exprs))

||| A tuple of the heading's arity, its values taken from `values` from the k-th on.
row : Nat -> List ValueDesc
row k = take (length (neToList heading)) (drop k (concat (replicate 10 values)))

rule : RuleDesc
rule =
  MkRule [MkAtom (SourceRelation (nm "T")) [MkBinding (nm "k") ExprValue], MkAtom SourceSelf []] (drop 3 exprs)
         (ne (MkProjected (nm "c") HeadCount)
             [ MkProjected (nm "t") (HeadTerm ExprValue)
             , MkProjected (nm "s") (HeadAggregate AggregateSum ExprValue), MkProjected (nm "m") (HeadAggregate AggregateMean ExprValue)
             , MkProjected (nm "n") (HeadAggregate AggregateMin ExprValue), MkProjected (nm "x") (HeadAggregate AggregateMax ExprValue) ])

rules : Prelude.NonEmpty RuleDesc
rules = ne rule [MkRule [] [] (ne (MkProjected (nm "c") HeadCount) [])]

by : Prelude.NonEmpty OrderingDesc
by = ne (MkOrdering (nm "b") Descending) [MkOrdering (nm "a") Ascending]

body : RelationExprDesc
body =
  RelPage
    (RelNearest
      (RelTake
        (RelOrder
          (RelNest (RelRules rules) (nm "kids") Many
            (RelNest (RelValues heading [row 0, row 1, row 3]) (nm "one") One
              (RelRecursive heading rules rules)))
          by)
        (CountLiteral (si 10)))
      (nm "v") (CountParam (nm "k")))
    by PageKeyset

bodies : List RelationExprDesc
bodies = [body, RelPage (RelRules rules) by PageBidirectional, RelPage (RelRules rules) by PagePositioned]

side : SideDesc
side = MkSide (nm "T") (ne (TermAttribute (nm "a")) [TermOverlap (nm "during")]) [ExprValue, ExprField (nm "x")]

slots : SlotsDesc
slots = MkSlots (nm "O") (nm "n")

constraints : List ConstraintDesc
constraints =
  zipWith (\i, r => MkConstraint (nm ("c" ++ show i)) (if i == 0 then Disclosed else Hidden) r) [the Nat 0 .. 10]
    [ RuleKey side, RuleInclusion side side, RuleTuple (nm "T") pred, RuleDenial body, RuleFirstWriterWinsKey (nm "T")
    , RuleDenseSequence (nm "T") (nm "n"), RuleSequence side slots, RuleHierarchy side slots (ne (nm "b") [nm "a"]) ]

relations : List RelationDesc
relations =
  [ MkRelation (nm "B") (ne (nm "z") [nm "a"])
      (DefinitionBase WriteMutable (LockedBy (nm "G"))
        (ne (MkBaseAttribute (nm "a") text WritingCaller)
            [ MkBaseAttribute (nm "b") (TypeScalar ScalarTimestamp) WritingTransactionTime
            , MkBaseAttribute (nm "c") (TypeScalar ScalarInt4) (WritingComputed pred)
            , MkBaseAttribute (nm "d") (TypeScalar ScalarInt4) (WritingPosition PositionUnordered)
            , MkBaseAttribute (nm "e") (TypeScalar ScalarInt4) (WritingPosition (PositionBy (nm "a"))) ]))
  , MkRelation (nm "I") (ne (nm "a") []) (DefinitionBase WriteInsertOnly (LockedBy (nm "G")) (ne (MkBaseAttribute (nm "a") text WritingCaller) []))
  , MkRelation (nm "W") (ne (nm "a") []) (DefinitionBase WriteMutable LockedWhole (ne (MkBaseAttribute (nm "a") text WritingCaller) []))
  , MkRelation (nm "D") (ne (nm "a") []) (DefinitionDerived heading body) ]

params : List ParamDesc
params =
  [ MkParam (nm "p") (ParamScalar text), MkParam (nm "rows") (ParamRelation (mapNE (\a => MkParamColumn a.name (ColumnValue a.type)) heading))
  , MkParam (nm "pat") (ParamPattern (MkCallerPatternFlags True False))
  , MkParam (nm "grid") (ParamRelation (ne (MkParamColumn (nm "k") (ColumnValue text))
                                          [ MkParamColumn (nm "p") (ColumnPattern (MkCallerPatternFlags False False))
                                          , MkParamColumn (nm "q") (ColumnPattern (MkCallerPatternFlags True True)) ])) ]

payload : PayloadDesc
payload =
  MkPayload
    [ PayloadFlat (nm "f") (FlowTypeOf text), PayloadFlat (nm "g") (FlowTypeValues (ne (nm "z") [nm "a"]))
    , PayloadSequence (nm "s") (ElementValue (FlowTypeOf (TypeScalar ScalarInt4)))
    , PayloadSequence (nm "u") (ElementTuple (ne (MkFlowAttribute (nm "y") (FlowTypeOf text)) [MkFlowAttribute (nm "x") (FlowTypeOf text)]))
    , PayloadTagged (nm "t") (ne (MkTaggedArm (nm "ok") [MkFlowAttribute (nm "v") (FlowTypeOf text)]) [MkTaggedArm (nm "err") []]) ]

spawns : List SpawnDesc
spawns =
  [ SpawnOne (nm "T") [arg "b" (ExprInput (nm "x")), arg "a" (ExprOutput (nm "y"))]
  , SpawnEach OfInput (nm "s") (nm "T") [arg "v" ExprElement], SpawnEach OfOutput (nm "u") (nm "T") [arg "v" (ExprElementAttribute (nm "x"))]
  , SpawnByArm (nm "t") (ne (MkArmSpawns (nm "ok") [SpawnOne (nm "T") []]) [MkArmSpawns (nm "err") []]) ]

finish : FinishDesc
finish = MkFinish [nm "T"] payload ErrorNever [nm "r"] AgainOnce AgainUntilSettled CommitNothing

flow : FlowDesc
flow =
  MkFlow (nm "F") (nm "P")
    [ MkTask (nm "T") payload payload (ErrorPayload payload) [MkFlowRead (nm "r") (nm "Q") [arg "x" (ExprInput (nm "x"))]]
             [MkAwait (nm "B") (ne (MkBinding (nm "a") (ExprInput (nm "a"))) [])] [nm "seat", nm "pause"] AgainUntilSettled AgainOnce
             DueSpawned (CommitThrough (nm "U") [MkClockEntry (nm "at") ResolutionMillis, MkClockEntry (nm "bt") ResolutionMicros])
    , MkTask (nm "T2") payload payload ErrorNever [] [] [] AgainOnce AgainOnce (DueAfter (si 5)) CommitNothing
    , MkTask (nm "T3") payload payload ErrorNever [] [] [] AgainOnce AgainOnce (DueAt (nm "f")) CommitNothing ]
    [MkTaskGroup (nm "G") payload spawns finish]
    [ MkRoot (nm "R") (TriggerSchedule (MkCron CronEvery (CronAt (ne (si 3) [si 1])) CronEvery CronEvery CronEvery) (ne (nm "m") []))
             RootGiven payload spawns finish Shared WindowAlways PreconditionNone
    , MkRoot (nm "R2") TriggerOperator (RootDerived (ne (MkFlowAttribute (nm "k") (FlowTypeOf text)) []) (nm "Q")) payload [] finish
             (Exclusive (ExprInput (nm "k")) ContendedSkip) (WindowUtcHours (si 1) (si 5)) (PreconditionIdle (ne (nm "F") []))
    , MkRoot (nm "R3") TriggerApp RootGiven payload [] finish (Exclusive ExprValue ContendedWait) WindowAlways PreconditionNone ]
    [MkEdge (nm "e") (nm "T") (nm "G") spawns]
    [MkFlowResource (nm "seat") (si 2)] [nm "pause"]

||| What the sink needs that only a check makes: installation keys and a digest text.
record Fixtures where
  constructor MkFixtures
  keyOf : String -> InstallationKey
  digestOf : DigestText

csp : CspDesc
csp = MkCsp ["https://b", "https://a"] [] ["https://f"] ["https://u"]

schema : Fixtures -> String -> List String -> SchemaDesc
schema fx n bases =
  MkSchema (nm n) (map nm bases)
    [MkRefinement (nm "R") text (CheckPredicate pred), MkRefinement (nm "R0") text CheckNone]
    [MkEnumeration (nm "E") (ValuesOrdered (ne (nm "b") [nm "a"])), MkEnumeration (nm "E2") (ValuesUnordered (ne (nm "b") [nm "a"]))]
    [MkSumType (nm "S") (ne (MkSumArm (nm "y") [attr "b" text, attr "a" text] (CheckPredicate pred)) [MkSumArm (nm "x") [] CheckNone])]
    relations constraints
    [MkLockGroup (nm "G") heading FirstInsertWriteOnce LockingKeyed, MkLockGroup (nm "G2") heading FirstInsertAny LockingBulk]
    [ MkFn (nm "fn") (neToList heading) (ReturnsScalar text) LanguageSql VolatilityImmutable "select 1"
    , MkFn (nm "fn2") [] (ReturnsRelation heading (pos 7)) LanguagePlpgsql VolatilityStable "begin end"
    , MkFn (nm "fn3") [] (ReturnsScalar text) LanguageSql VolatilityVolatile "select 1" ]
    [ MkClaims (nm "C") heading (SourceToken AtPayload), MkClaims (nm "C2") heading (SourceToken (AtClaim (nm "org")))
    , MkClaims (nm "C3") heading SourceAttested
    , MkClaims (nm "C4") (ne (attr "role" (TypeEnum (nm "E") SubsetEvery)) [])
               (SourceMembership (nm "STAFF_ORGANIZATION") (ne (MkMembershipRole "org:member" (nm "b")) [MkMembershipRole "org:admin" (nm "a")])) ]
    [ MkPolicy (nm "P") (nm "B") (RuleRead (ne (nm "b") [nm "a"]) PolicyAll)
    , MkPolicy (nm "P") (nm "B") (RuleInsert (PolicyWhere pred))
    , MkPolicy (nm "P") (nm "B") (RuleUpdate (ne (nm "a") []) PolicyAll (PolicyWhere ExprValue))
    , MkPolicy (nm "P") (nm "B") (RuleDelete PolicyAll) ]
    (zipWith (\i, b => MkQuery (nm ("Q" ++ show i)) (if i == 0 then One else Many) params b) [the Nat 0 .. 3] bodies)
    [ MkUpdateProgram (nm "U") ModeCall params
        (ne (MkChange ChangeInsert (nm "B") (TuplesParam (nm "rows")) [ExprRow (nm "a")])
            [ MkChange ChangePut (nm "B") (TuplesExpr body) [], MkChange ChangeUpdate (nm "B") (TuplesParam (nm "rows")) []
            , MkChange ChangeDelete (nm "B") (TuplesParam (nm "rows")) [] ])
        [MkReadBack (nm "back") body] [ MkExpected (TargetConstraint (nm "c1")) (nm "taken"), MkExpected (TargetConstraint (nm "c0")) (nm "missing")
                                , MkExpected (TargetPrimaryKey (nm "B")) (nm "known") ]
    , MkUpdateProgram (nm "L") ModeLoad [] (ne (MkChange ChangeInsert (nm "I") (TuplesParam (nm "rows")) []) []) [] [] ]
    [ MkPrincipal (nm "P") [nm "C", nm "C0"] [MkPrincipalGate (nm "U") (nm "staff"), MkPrincipalGate (nm "Q0") (nm "staff")]
                  [nm "Q0", nm "B"] [nm "U"]
                  [MkRelease (nm "D") ReleaseGuarded, MkRelease (nm "D2") ReleaseInteractive] [nm "I"]
    , MkPrincipal (nm "A") [] [] [] [] [] [] ]
    [MkLoginRole (nm "web") (ne (nm "P") [nm "A"]) (si 20) (si 5000)]
    [ EndpointMcp (nm "m") "M" (nm "web") (nm "P") "an endpoint" AppsReads
        (ne (MkTool (nm "Q0") "q0" ConfirmNone UiNone)
           [ MkTool (nm "Q1") "q1" ConfirmNone (UiApp (nm "view") VisibleApp), MkTool (nm "Q2") "q2" ConfirmNone (UiViewless VisibleBoth)
           , MkTool (nm "U") "u" (ConfirmElicit "sure?" [ FieldText (nm "why") "Why" "a reason", FieldBoolean (nm "ok") "OK" ""
                                                        , FieldChoice (nm "k") "Kind" "" (ne (MkConfirmOption "b" "B") [MkConfirmOption "a" "A"]) ])
               (UiViewless VisibleModel) ])
        [ResourceText (nm "doc") "hi", ResourceApp (nm "view") "<p>" csp BorderPrefers, ResourceApp (nm "v2") "<p>" csp BorderNone]
    , EndpointMcp (nm "m2") "" (nm "web") (nm "P") "" AppsReadsAndWrites (ne (MkTool (nm "U") "" (ConfirmElicit "" []) UiNone) []) []
    , EndpointHttp (nm "h") (nm "web") (nm "P") (ne (MkRoute MethodPost "/u" (nm "U")) [MkRoute MethodGet "/q" (nm "Q0")]) ]
    [flow]
    [ MkOwnerExport (nm "E1") (nm "D") (ne (MkConsumerRole (fx.keyOf "shop") (nm "P")) [MkConsumerRole (fx.keyOf "analytics") (nm "P")])
    , MkOwnerExport (nm "E0") (nm "B") (ne (MkConsumerRole (fx.keyOf "analytics") (nm "Q")) []) ]
    [ MkOwnerImport (nm "I1") (fx.keyOf "metis") (nm "IssuedItem") (ne (attr "z" text) [attr "a" (TypeRefinement (nm "R"))])
    , MkOwnerImport (nm "I0") (fx.keyOf "metis") (nm "ItemObjective") (ne (attr "a" text) []) ]
    [MkGate (nm "staff") pred, MkGate (nm "open") ExprValue]

||| Every advice arm.
advice : List AdviceItemDesc
advice =
  [ AdviceJoinOrder (ne (OrderRel (target "b")) [OrderFixed (ne (OrderRel (target "c")) [OrderFree (ne (target "e") [target "d"])])])
  , AdviceJoinMethod MethodHashJoin (InnerRel (target "a")), AdviceJoinMethod MethodNestedLoopPlain (InnerSet (ne (target "b") [target "a"]))
  , AdviceJoinMethod MethodNestedLoopMaterialize (InnerRel (target "a")), AdviceJoinMethod MethodNestedLoopMemoize (InnerRel (target "a"))
  , AdviceJoinMethod MethodMergeJoinPlain (InnerRel (target "a")), AdviceJoinMethod MethodMergeJoinMaterialize (InnerRel (target "a"))
  , AdviceIndexScan (target "a") (MkQualNameDesc (nm "s") (nm "i")), AdviceIndexOnlyScan (target "a") (MkQualNameDesc (nm "s") (nm "j"))
  , AdviceSeqScan (target "a"), AdviceTidScan (target "a"), AdviceSemijoinUnique (InnerRel (target "a"))
  , AdviceSemijoinNonUnique (InnerSet (ne (target "a") [])), AdviceNoGather (MkAdviceTarget (nm "a") (PlanSubplan (nm "q_7"))) ]
  where
    target : String -> AdviceTargetDesc
    target a = MkAdviceTarget (nm a) PlanOutermost

||| Two exporters' recorded interfaces, one settled and one in transition, every member filled.
interfaces : Fixtures -> List InterfaceDesc
interfaces fx =
  [ MkInterface (fx.keyOf "metis") (WindowSettled (MkGeneration 3 ItIsAtLeastOne [export' "IssuedItem"]))
  , MkInterface (fx.keyOf "qti") (WindowTransition (MkGeneration 1 ItIsAtLeastOne [export' "B"]) (MkGeneration 2 ItIsAtLeastOne [export' "B", export' "A"]) Refl) ]
  where
    export' : String -> ExportInterfaceDesc
    export' n =
      MkExportInterface (nm "Sittings") (nm n) heading [ne (nm "a1") [nm "a0"], ne (nm "z") []]
        (ne (MkConsumerRole (fx.keyOf "shop") (nm "P")) [MkConsumerRole (fx.keyOf "analytics") (nm "AnalyticsRollup")])
        fx.digestOf True [MkExportRef (fx.keyOf "qti") (nm "X"), MkExportRef (fx.keyOf "edu") (nm "Y")] advice

||| Two layers, the base after its extension in the list (the writer orders them), every arm in each.
sink : Fixtures -> CompileInput
sink fx =
  MkCompileInput (MkSemanticDesc (nm "Top") (ne (schema fx "Top" ["Base"]) [schema fx "Base" []])) (interfaces fx)
    (MkSpanTable (paths ["src/b.ts", "../x/a.ts"]) [MkNodeSpan 0 1 1 1 Refl Refl, MkNodeSpan 3 0 9 2 Refl Refl])
    (MkEmitMap (concatMap exports (paths ["src/a.ts"]))) (fx.keyOf "shop")
  where
    ex : String -> (k : DeclKind) -> (0 _ : isExportKind k = True) -> ProjectPath -> Export
    ex n k p m = MkExport k p (nm n) m (nm ("X" ++ n))
    exports : ProjectPath -> List Export
    exports m =
      [ ex "a" DeclSchema Refl m, ex "b" DeclRefinement Refl m, ex "c" DeclEnumeration Refl m, ex "d" DeclSum Refl m
      , ex "e" DeclRelation Refl m, ex "f" DeclLockGroup Refl m, ex "g" DeclFunction Refl m, ex "h" DeclClaims Refl m
      , ex "i" DeclQuery Refl m, ex "j" DeclUpdateProgram Refl m, ex "k" DeclPrincipal Refl m, ex "l" DeclLoginRole Refl m
      , ex "m" DeclEndpoint Refl m, ex "n" DeclFlow Refl m ]

||| Every arm writes, reads back as itself, writes the same text with every set reversed, and is a text the
||| TypeScript reader reads as itself (main writes the sink's text where its caller asks, for that check).
sinkRoundTrip : CompileInput -> Tally -> Tally
sinkRoundTrip sink t =
  let text = encodeInput sink
      t1 = check ("every arm reads back as itself: " ++ describe (decodeText text)) (readsAs text) t
      t2 = check "every arm, every set reversed, writes the same text" (encodeInput (permuted sink) == text) t1
      t3 = check "the sink's checked literals are all in it"
                 (andB (length sink.emit.exports == 14) (andB (length sink.spans.files == 2) (length values == 7))) t2
  in t3
  where
    readsAs : String -> Bool
    readsAs s = case decodeText s of
      Decoded i => encodeInput i == s
      NotDecoded _ => False

||| The recorded interfaces' structure the writer cannot hold: a second interface of one installation, a second export
||| of one name in a generation, and a key naming no attribute of its heading are each refused at their node.
interfaceRefusals : CompileInput -> Tally -> Tally
interfaceRefusals i t = case i.interfaces of
  (x@(MkInterface k (WindowSettled (MkGeneration n ok (e :: es)))) :: rest) =>
    let twice = { interfaces := x :: MkInterface k (WindowSettled (MkGeneration n ok [])) :: rest } i
        sameName = { interfaces := MkInterface k (WindowSettled (MkGeneration n ok (e :: { layer := nm "Other" } e :: es))) :: rest } i
        badKey = { interfaces := MkInterface k (WindowSettled (MkGeneration n ok ({ keys := [ne (nm "nowhere") []] } e :: es))) :: rest } i
        t1 = check "a second interface of one installation is refused" (refused (encodeInput twice)) t
        t2 = check "a second export of one name in a generation is refused" (refused (encodeInput sameName)) t1
    in check "a key naming no heading attribute is refused" (refused (encodeInput badKey)) t2
  _ => check "the every-arm input's first interface is settled with an export" False t
  where
    refused : String -> Bool
    refused s = case decodeText s of
      NotDecoded _ => True
      Decoded _ => False

covering
readCorpus : String -> IO (List (String, String, String))
readCorpus dir = do
  Right names <- listDir dir
    | Left e => do putStrLn ("cannot list " ++ dir); exitWith (ExitFailure 2)
  let jsons = sort (filter (isSuffixOf ".desc") names)
  traverse one jsons
  where
    one : String -> IO (String, String, String)
    one n = do
      Right text <- readFile (dir ++ "/" ++ n)
        | Left _ => do putStrLn ("cannot read " ++ n); exitWith (ExitFailure 2)
      digest <- readFile (dir ++ "/" ++ pack (reverse (drop 5 (reverse (unpack n)))) ++ ".digest")
      pure (n, text, either (const "") trim digest)

covering
main : IO ()
main = do
  args <- getArgs
  let dir = case args of
        (_ :: d :: _) => d
        _ => "desc-corpus"
  corpus <- readCorpus dir
  let hex = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff"
  everyArm <- case (installationKey "x", checkBool (isDigestText hex)) of
    (IsKey x0, IsTrue prf) =>
      pure (sink (MkFixtures (\k => case installationKey k of { IsKey y => y; NotKey _ _ => x0 }) (MkDigestText hex prf)))
    _ => do putStrLn "the sink's installation key or digest is refused"; exitWith (ExitFailure 2)
  let t0 = MkTally 0 []
      t1 = foldl (\t, (n, text, digest) => refusals n text (roundTrip n text digest t)) t0 corpus
      t2 = interfaceRefusals everyArm $ sinkRoundTrip everyArm (case filter (\(n, _, _) => isPrefixOf "doc-example" n) corpus of
        ((_, text, _) :: _) => preorder text t1
        [] => check "the corpus holds the wire's example" False t1)
  case args of
    (_ :: _ :: out :: _) => ignore (writeFile out (encodeInput everyArm))
    _ => pure ()
  traverse_ (\f => putStrLn ("FAIL " ++ f)) (reverse t2.failed)
  putStrLn (show t2.passed ++ " passed, " ++ show (length t2.failed) ++ " failed, " ++ show (length corpus) ++ " corpus inputs")
  if isNil t2.failed then pure () else exitWith (ExitFailure 1)
