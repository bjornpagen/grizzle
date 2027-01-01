||| Storage of derived relations: the compiler's decision, with its reasons (architecture section 2.13), made once per
||| installation before its programs are checked (Check.Installation), so a program's rule reads a stored relation as
||| the table holding it (Check.Program) and every later pass (DDL, maintenance, plans) reads the one plan. The decision
||| itself is `Analysis.Storage.Decide`; this module reads its inputs: each derived relation's definition as the delta
||| calculus's shape (Analysis.Storage.Shape) with its keys; its readers and the seeks that make storing it pay, read off
||| the programs' and definitions' descriptions; and every write program's effects, read off its changes.
module Grizzle.Analysis.Storage

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Schema.Env
import Grizzle.Check.Resolve
import Grizzle.Check.Catalogue
import Grizzle.Check.Schema
import Grizzle.Check.Schema.Derived
import Grizzle.Logical.Rel
import Grizzle.Logical.Tuple
import Grizzle.Analysis.Delta.Shape
import Grizzle.Analysis.Delta.Term
import Grizzle.Analysis.Storage.Shape
import Grizzle.Analysis.Storage.Input
import Grizzle.Analysis.Storage.Decide

%default total

||| Proof that `storage` is the decision for `name`: minted only here, by `decideStorage`, never from inputs a caller
||| assembles.
export
data StorageOk : QualName -> Storage -> Type where
  MkStorageOk : {0 rel : QualName} -> {0 decision : Storage} -> StorageOk rel decision

public export
record Decided where
  constructor MkDecided
  name : QualName
  storage : Storage
  0 ok : StorageOk name storage

||| The installation's one storage plan: every derived relation's decision and every write program's maintenance.
public export
record StoragePlan where
  constructor MkStoragePlan
  decisions : List Decided
  maintenance : List (DeclPath, MaintenancePlan)

||| A derived relation's definition as the decision reads it: its declaration and its body's logical IR (Logical.Build
||| builds it before any program is checked: a definition reads no program).
public export
record DerivedDefinition (0 s : CheckedSchema) where
  constructor MkDerivedDefinition
  decl : Decl (envOf s) KRelation
  body : Rel {r = rosterOf (envOf s)} [] [] (heading (envOf s) decl)

------------------------------------------------------------------------------------------------------------------------
-- Readers, read off the descriptions
------------------------------------------------------------------------------------------------------------------------

-- One read of a relation by a rule: the relation's name as written, the attributes the rule pins to a parameter or a
-- literal, whether the read is ordered (paged, ordered, taken or nearest), and whether it appears inside a semijoin or
-- antijoin existence test.
record RuleRead where
  constructor MkRuleRead
  relation : Name
  pins : List Name
  ordered : Bool
  inTest : Bool

numbered : List a -> List (Nat, a)
numbered xs = zip [0 .. length xs] xs

-- The attributes a rule pins atom `k`'s attributes to a term that reads no atom (a parameter or a literal): its
-- bindings' and its selection's equality conjuncts.
pinnedOf : Nat -> List AtomDesc -> List ExprDesc -> List Name
pinnedOf k atoms sel = bound (drop k atoms) ++ concatMap conj sel
  where
    free : ExprDesc -> Bool
    free (ExprParam _) = True
    free (ExprClaim _ _) = True
    free (ExprLiteral _) = True
    free _ = False
    bound : List AtomDesc -> List Name
    bound (MkAtom _ bs :: _) = concatMap (\(MkBinding a v) => if free v then [a] else []) bs
    bound [] = []
    conj : ExprDesc -> List Name
    conj (ExprCompare CompareEq (ExprAttribute i a) v) = if andB (i.value == k) (free v) then [a] else []
    conj (ExprCompare CompareEq v (ExprAttribute i a)) = if andB (i.value == k) (free v) then [a] else []
    conj _ = []

-- The relations a selection's tests read (a semijoin's or an antijoin's source, under any connective), carrying their
-- correlated binding attribute names as pins.
testedReads : ExprDesc -> List RuleRead
testedAll : List ExprDesc -> List RuleRead
testedReads (ExprSemijoin (SourceRelation n) bs) = [MkRuleRead n (map (\(MkBinding a _) => a) bs) False True]
testedReads (ExprAntijoin (SourceRelation n) bs) = [MkRuleRead n (map (\(MkBinding a _) => a) bs) False True]
testedReads (ExprNot x) = testedReads x
testedReads (ExprAnd (MkNonEmpty x xs)) = testedReads x ++ testedAll xs
testedReads (ExprOr (MkNonEmpty x xs)) = testedReads x ++ testedAll xs
testedReads _ = []
testedAll [] = []
testedAll (x :: xs) = testedReads x ++ testedAll xs

mutual
  -- Every relation a relation expression's rules read, at any depth, `ordered` where an order, a page, a take or a
  -- nearest stands above it.
  exprReads : Bool -> RelationExprDesc -> List RuleRead
  exprReads o (RelRules (MkNonEmpty a as)) = ruleReads o a ++ rulesReads o as
  exprReads _ (RelValues _ _ _) = []
  exprReads _ (RelRecursive _ (MkNonEmpty b bs) (MkNonEmpty i is)) =
    ruleReads False b ++ rulesReads False bs ++ ruleReads False i ++ rulesReads False is
  exprReads o (RelNest input _ _ child) = exprReads o input ++ exprReads False child
  exprReads _ (RelOrder input _) = exprReads True input
  exprReads _ (RelTake input _) = exprReads True input
  exprReads _ (RelNearest input _ _) = exprReads True input
  exprReads _ (RelPage input _ _) = exprReads True input

  rulesReads : Bool -> List RuleDesc -> List RuleRead
  rulesReads _ [] = []
  rulesReads o (r :: rs) = ruleReads o r ++ rulesReads o rs

  ruleReads : Bool -> RuleDesc -> List RuleRead
  ruleReads o (MkRule atoms sel _) = atomsReads o atoms sel 0 atoms ++ testedAll sel

  -- `whole` and `sel` the rule's atoms and selection, the atoms from the k-th on read.
  atomsReads : Bool -> (whole : List AtomDesc) -> (sel : List ExprDesc) -> Nat -> List AtomDesc -> List RuleRead
  atomsReads _ _ _ _ [] = []
  atomsReads o whole sel k (MkAtom (SourceRelation n) _ :: rest) = MkRuleRead n (pinnedOf k whole sel) o False :: atomsReads o whole sel (S k) rest
  atomsReads o whole sel k (MkAtom (SourceQuery _ _ rows) _ :: rest) = rowsReads rows ++ atomsReads o whole sel (S k) rest
  atomsReads o whole sel k (_ :: rest) = atomsReads o whole sel (S k) rest

  rowsReads : List RowsArgumentDesc -> List RuleRead
  rowsReads [] = []
  rowsReads (MkRowsArgument _ v :: vs) = exprReads False v ++ rowsReads vs

-- Every relation an update program's lets, changes, read-backs and outcome arms read.
updateReads : UpdateProgramDesc -> List RuleRead
updateReads u =
  concatMap (\st => concatMap (\l => exprReads False l.body) st.lets
                    ++ concatMap (\ch => concatMap branchReads (neToList ch.branches)) (neToList st.changes))
            (neToList u.strata)
  ++ concatMap (\rb => exprReads False rb.body) u.reads
  ++ concatMap (\oa => exprReads False oa.body) u.outcome
  where
    branchReads : BranchDesc -> List RuleRead
    branchReads b = testedAll b.guards ++ (case b.tuples of { TuplesExpr e => exprReads False e; _ => [] })

-- Each reader's reads: every query, snapshot body, update program and derived definition, by its path.
allReads : (s : CheckedSchema) -> Admission s -> List (DeclPath, RuleRead)
allReads s adm =
  concatMap (\d => tagged d (exprReads False (snd (queryNode adm d)).body)) (declarations (envOf s) KQuery)
  ++ concatMap (\d => tagged d (concatMap (\b => exprReads False b.body) (neToList (snd (snapshotNode adm d)).bodies)))
               (declarations (envOf s) KSnapshot)
  ++ concatMap (\d => tagged d (updateReads (snd (updateNode adm d)))) (declarations (envOf s) KUpdate)
  ++ concatMap (\d => case definition s d of
                        DerivedBody dr => tagged d (exprReads False dr.body)
                        _ => []) (declarations (envOf s) KRelation)
  where
    tagged : {k : SlotKind} -> Decl (envOf s) k -> List RuleRead -> List (DeclPath, RuleRead)
    tagged d = map (\x => (declPath (envOf s) d, x))

-- The relations some principal reads or releases whole.
principalRead : (s : CheckedSchema) -> List QualName
principalRead s = concatMap one (declarations (envOf s) KPrincipal)
  where
    one : Decl (envOf s) KPrincipal -> List QualName
    one p = map (\(r, _) => declName (envOf s) r) (principalReleases s p)
            ++ concatMap (\t => case t of { ReadsRelation r => [declName (envOf s) r]; _ => [] }) (principalReads s p)

-- A relation's attributes' names, in heading order.
attrNames : (s : CheckedSchema) -> Decl (envOf s) KRelation -> List AttrName
attrNames s d = map attributeName (attributes (heading (envOf s) d))

-- Whether a name a rule pins is the attribute: an author's name spelled so (a position is no name a rule writes).
namesAttr : Name -> AttrName -> Bool
namesAttr n (Authored u) = u.identNameText == n.text
namesAttr _ (Positional _ _) = False

-- Whether a read seeks the relation where its unfolded definition cannot: it is ordered (a page, an order, a take or
-- a nearest walks the relation in its order, which no source's index holds), or it pins attributes none of which, in
-- some arm of the definition, is a column of a relation that arm reads (lineage: a pinned column of a source is a seek
-- of it, by an index the index plan demands of it), so unfolded that arm would read its sources whole.
seeks : List AttrName -> Shaped -> RuleRead -> Bool
seeks names sh rd = orB rd.ordered (case rd.pins of
  [] => False
  pins => not (all (servedIn pins) (map fst (numbered arms))))
  where
    tables : List NodeId
    tables = map (.nid) (tableLeaves sh.shape)
    arms : List ColRef
    arms = case sh.outputs of { ((_, refs) :: _) => refs; [] => [] }
    sourceIn : Nat -> Name -> List ColRef
    sourceIn arm a = case findFirst (\(_, n) => namesAttr a n) (numbered names) of
      Found (pos, _) => case lookupAssoc pos sh.outputs of
        Found refs => take 1 (drop arm refs)
        Missing => []
      Missing => []
    onTable : ColRef -> Bool
    onTable ref = elem ref.node tables
    servedIn : List Name -> Nat -> Bool
    servedIn ps arm = any onTable (concatMap (sourceIn arm) ps)

------------------------------------------------------------------------------------------------------------------------
-- Write programs' effects, read off their changes
------------------------------------------------------------------------------------------------------------------------

-- Each column of a relation.
everyCol : (s : CheckedSchema) -> Decl (envOf s) KRelation -> List Col
everyCol s d = map fst (numbered (attributes (heading (envOf s) d)))

-- Projected attribute names of a relation expression description (for resolving ChangeUpdate set columns).
exprProjectedNames : RelationExprDesc -> List String
exprProjectedNames (RelRules (MkNonEmpty a as)) =
  nub (concatMap (\r => map (\p => p.name.text) (neToList r.projection)) (a :: as))
exprProjectedNames (RelValues hd _ _) = map (\a => a.name.text) (neToList hd)
exprProjectedNames (RelRecursive hd _ _) = map (\a => a.name.text) (neToList hd)
exprProjectedNames (RelNest inp _ _ _) = exprProjectedNames inp
exprProjectedNames (RelOrder inp _) = exprProjectedNames inp
exprProjectedNames (RelTake inp _) = exprProjectedNames inp
exprProjectedNames (RelNearest inp _ _) = exprProjectedNames inp
exprProjectedNames (RelPage inp _ _) = exprProjectedNames inp

-- Projected attribute names modified by a `ChangeUpdate` rule on `rel` (with PK names `pkNames`): omits any non-key
-- column that EVERY rule arm copies verbatim from a target `SourceRelation rel` atom whose bindings match all of
-- `rel`'s primary-key columns with the projected primary-key values (mirroring `Check.Program.identityKeptCols`).
updateExprModifiedNames : (s : CheckedSchema) -> NameTable (envOf s) -> QualName -> List String -> RelationExprDesc -> List String
updateExprModifiedNames s nt targetQ pkNames (RelRules (MkNonEmpty a as)) =
  let allProj = nub (concatMap (\r => map (\p => p.name.text) (neToList r.projection)) (a :: as))
      keptPerArm = map armKept (a :: as)
      kept = case keptPerArm of
               [] => []
               (k0 :: ks) => filter (\n => all (elem n) ks) k0
      nonKeyLeft = filter (\n => not (elem n pkNames) && not (elem n kept)) allProj
   in if isNil nonKeyLeft then allProj else filter (\n => not (elem n kept)) allProj
  where
    sameExpr : ExprDesc -> ExprDesc -> Bool
    sameExpr (ExprAttribute i a) (ExprAttribute j b) = andB (i.value == j.value) (a == b)
    sameExpr (ExprParam a) (ExprParam b) = a == b
    sameExpr (ExprClaim c1 a1) (ExprClaim c2 a2) = andB (c1 == c2) (a1 == a2)
    sameExpr _ _ = False

    projVal : List ProjectedDesc -> String -> Lookup ExprDesc
    projVal [] _ = Missing
    projVal (MkProjected nm (HeadTerm e) :: rest) k = if nm.text == k then Found e else projVal rest k
    projVal (_ :: rest) k = projVal rest k

    isTargetAtom : AtomDesc -> Bool
    isTargetAtom (MkAtom (SourceRelation n) _) = case lookupName nt KRelation n of
      Found d => declName (envOf s) d == targetQ
      Missing => False
    isTargetAtom _ = False

    bindingMatches : Nat -> List BindingDesc -> String -> ExprDesc -> Bool
    bindingMatches idx bs pkCol projE =
      case projE of
        ExprAttribute j col =>
          if andB (j.value == idx) (col.text == pkCol) then True
          else any (\(MkBinding bAttr bVal) => andB (bAttr.text == pkCol) (sameExpr bVal projE)) bs
        _ => any (\(MkBinding bAttr bVal) => andB (bAttr.text == pkCol) (sameExpr bVal projE)) bs

    armKept : RuleDesc -> List String
    armKept (MkRule atoms _ projs) =
      let pList = neToList projs
          idxAtoms = numbered atoms
          fromAtom : (Nat, AtomDesc) -> List String
          fromAtom (i, a@(MkAtom _ bs)) =
            if not (isTargetAtom a) || isNil pkNames then []
            else
              let pkOk = all (\k => case projVal pList k of
                    Found pe => bindingMatches i bs k pe
                    Missing => False) pkNames in
              if not pkOk then []
              else concatMap (\p => case p of
                     MkProjected nm (HeadTerm (ExprAttribute j col)) =>
                       if andB (not (elem nm.text pkNames)) (andB (j.value == i) (col == nm))
                         then [nm.text]
                         else []
                     _ => []) pList
       in nub (concatMap fromAtom idxAtoms)
updateExprModifiedNames _ _ _ _ e = exprProjectedNames e

-- Projected attribute names modified by one branch of a `ChangeUpdate`, or Missing when a parameter/let cannot be resolved.
branchProjectedNames : (s : CheckedSchema) -> NameTable (envOf s) -> QualName -> List String -> List ParamDesc -> List (String, List String) -> BranchDesc -> Lookup (List String)
branchProjectedNames s nt targetQ pkNames params lets br = case br.tuples of
  TuplesParam p => case findFirst (\q => q.name.text == p.text) params of
    Found (MkParam _ (ParamRelation hd)) => Found (map (\a => a.name.text) (neToList hd))
    _ => Missing
  TuplesLet l => lookupAssoc l.text lets
  TuplesExpr e => Found (updateExprModifiedNames s nt targetQ pkNames e)

-- Directly updated non-key columns of a `ChangeUpdate` (caller-supplied non-PK columns excluding identity self-copies
-- plus transaction-time columns), failing closed to `everyCol` if any branch's projected names cannot be determined.
updateDirectCols : (s : CheckedSchema) -> NameTable (envOf s) -> List ParamDesc -> List (String, List String) -> Decl (envOf s) KRelation -> ChangeDesc -> List Col
updateDirectCols s nt params lets d ch =
  let targetQ = declName (envOf s) d
      MkNonEmpty pk _ = keyPositions s d
      pkList = neToList pk
      pkNames = map (\c => identNameText (columnName s c)) (filter (\c => elem (columnPos c) pkList) (neToList (columns s d))) in
  case traverseBranches targetQ pkNames (neToList ch.branches) of
    Missing => everyCol s d
    Found branchCols =>
      let given = nub (concat branchCols)
          isDirect : Column s d -> List Col
          isDirect col =
            let pos = columnPos col in
            if elem pos pkList then []
            else if roleDirect given col (columnRole s col) then [pos] else []
       in concatMap isDirect (neToList (columns s d))
  where
    roleDirect : List String -> Column s d -> {0 tp : ScalarTy (rosterOf (envOf s))} -> ColumnRole s d tp -> Bool
    roleDirect _ _ AtTransactionTime = True
    roleDirect _ _ (AtTransactionMicros _) = True
    roleDirect given col ByCaller = elem (identNameText (columnName s col)) given
    roleDirect _ _ _ = False

    traverseBranches : QualName -> List String -> List BranchDesc -> Lookup (List (List String))
    traverseBranches _ _ [] = Found []
    traverseBranches tq pks (b :: bs) = case (branchProjectedNames s nt tq pks params lets b, traverseBranches tq pks bs) of
      (Found x, Found xs) => Found (x :: xs)
      _ => Missing

-- Directly updated columns plus every computed column on `d` whose stored inputs intersect them.
expandComputedCols : (s : CheckedSchema) -> Decl (envOf s) KRelation -> List Col -> List Col
expandComputedCols s d direct =
  let derived = concatMap (\col => case columnRole s col of
                  Computed _ => if any (\p => elem p direct) (colTouchPositions s d col) then [columnPos col] else []
                  _ => []) (neToList (columns s d))
   in nub (direct ++ derived)

-- Fold triggers by member relation: `(touchCols, owner, ownerCols)` for each sequence group or fold on `s`.
storageFoldTriggers : (s : CheckedSchema) -> TotalMap QualName (List (List Col, QualName, NonEmpty Col))
storageFoldTriggers s = foldl addConstraint emptyMap (declarations (envOf s) KConstraint)
  where
    mergeCols : NonEmpty Col -> NonEmpty Col -> NonEmpty Col
    mergeCols (MkNonEmpty h t) more = MkNonEmpty h (nub (t ++ filter (/= h) (neToList more)))

    stepTouch : {r : Decl (envOf s) KRelation} -> {0 m : MonoidDesc} -> FoldStep s r m -> List Col
    stepTouch StepOneEach = []
    stepTouch (StepOf _ v) = colTouchPositions s r v
    stepTouch (StepArmField _ v _ _) = colTouchPositions s r v

    foldTouch : CheckedFold s -> List Col
    foldTouch f =
      let flt = case f.filter of { Nothing => []; Just t => tupleCheckDeps s f.member t }
       in nub (stepTouch f.step ++ flt)

    addTrigger : QualName -> (List Col, QualName, NonEmpty Col)
              -> TotalMap QualName (List (List Col, QualName, NonEmpty Col))
              -> TotalMap QualName (List (List Col, QualName, NonEmpty Col))
    addTrigger mem entry m = insertWithMap (\_, old => entry :: old) mem [entry] m

    addConstraint : TotalMap QualName (List (List Col, QualName, NonEmpty Col)) -> Decl (envOf s) KConstraint
                 -> TotalMap QualName (List (List Col, QualName, NonEmpty Col))
    addConstraint m k = case constraintRole s k of
      SequenceOf sq =>
        let mem = declName (envOf s) sq.member
            own = declName (envOf s) sq.owner
            gpos = map (columnPos . childColumn) (neToList (nativePairs sq.inclusion))
            allCols = foldl (\acc, f => mergeCols acc (affectedColumnDeps s sq.owner (columnPos f.end)))
                        (affectedColumnDeps s sq.owner (columnPos sq.count)) (foldsOver s sq)
         in addTrigger mem (gpos, own, allCols) m
      FoldOf fl =>
        let touch = foldTouch fl in
        if isNil touch then m
        else addTrigger (declName (envOf s) fl.member)
               (touch, declName (envOf s) fl.owner, affectedColumnDeps s fl.owner (columnPos fl.end)) m
      _ => m

changeEffects : (s : CheckedSchema) -> NameTable (envOf s)
             -> TotalMap QualName (List (QualName, NonEmpty Col))
             -> TotalMap QualName (List (List Col, QualName, NonEmpty Col))
             -> List ParamDesc -> List (String, List String) -> ChangeDesc -> List (QualName, List WriteEffect)
changeEffects s nt accMap trigMap params lets ch = case ch.target of
  TargetRelation rel => case lookupName nt KRelation rel of
    Found d =>
      let q = declName (envOf s) d in
      case ch.op of
        ChangeInsert => (q, [Inserts]) :: ownerAdvs q
        ChangeDelete => (q, [Deletes]) :: ownerAdvs q
        ChangePut => (q, Inserts :: updates (everyCol s d)) :: ownerAdvs q
        ChangeUpdate =>
          let direct = updateDirectCols s nt params lets d ch
              effCols = expandComputedCols s d direct
              ownTrigs = concatMap (\(touch, o, ps) => if any (\p => elem p direct) touch then [(o, [Updates ps])] else [])
                                   (lookupOr [] (lookupMap q trigMap))
           in (q, updates effCols) :: ownTrigs
    Missing => []
  -- den's expansion resolves every request target to its relation before the schema is checked
  TargetRequest _ => []
  TargetRequestSequence _ _ => []
  where
    updates : List Col -> List WriteEffect
    updates [] = []
    updates (c :: cs) = [Updates (MkNonEmpty c cs)]

    ownerAdvs : QualName -> List (QualName, List WriteEffect)
    ownerAdvs q = map (\(o, ps) => (o, [Updates ps])) (lookupOr [] (lookupMap q accMap))

-- An update program's effects: each change of each stratum, by relation, tracking in-scope let projections and
-- family owner accumulator advances so column-disjoint updates skip unaffected stored derived relations cleanly.
programInput : (s : CheckedSchema) -> Admission s
            -> TotalMap QualName (List (QualName, NonEmpty Col))
            -> TotalMap QualName (List (List Col, QualName, NonEmpty Col))
            -> Decl (envOf s) KUpdate -> ProgramInput
programInput s adm accMap trigMap d =
  let u = snd (updateNode adm d)
      effects = walkStrata [] (neToList u.strata) u.params in
  MkProgramInput (declPath (envOf s) d) (MkEffects (foldl (\m, (q, es) => insertWithMap (++) q es m) emptyMap effects))
  where
    walkStrata : List (String, List String) -> List StratumDesc -> List ParamDesc -> List (QualName, List WriteEffect)
    walkStrata _ [] _ = []
    walkStrata lets (st :: rest) params =
      let lets' = map (\l => (l.name.text, exprProjectedNames l.body)) st.lets ++ lets
          here = concatMap (changeEffects s (admissionNames adm) accMap trigMap params lets') (neToList st.changes)
       in here ++ walkStrata lets' rest params

------------------------------------------------------------------------------------------------------------------------
-- The decision
------------------------------------------------------------------------------------------------------------------------

-- Each definition with its shape, or none: a definition of no delta form, or one reading a derived relation of none
-- (directly or through others), is unshaped. Each round unshapes at least one more, or stops; the count bounds them.
shapedOnly : (s : CheckedSchema) -> List (DerivedDefinition s) -> (List (DerivedDefinition s, Shaped), List QualName)
shapedOnly s defs = rounds (S (length defs)) (concatMap found defs) (concatMap missing defs)
  where
    found : DerivedDefinition s -> List (DerivedDefinition s, Shaped)
    found d = case definitionShape d.body of { Found sh => [(d, sh)]; Missing => [] }
    missing : DerivedDefinition s -> List QualName
    missing d = case definitionShape d.body of { Found _ => []; Missing => [declName (envOf s) d.decl] }
    readsUnshaped : List QualName -> (DerivedDefinition s, Shaped) -> Bool
    readsUnshaped un (_, sh) = any (\l => elem l.rel un) (tableLeaves sh.shape)
    rounds : Nat -> List (DerivedDefinition s, Shaped) -> List QualName -> (List (DerivedDefinition s, Shaped), List QualName)
    rounds Z ok un = (ok, un)
    rounds (S f) ok un = case partition (readsUnshaped un) ok of
      ([], _) => (ok, un)
      (bad, good) => rounds f good (un ++ map (\(d, _) => declName (envOf s) d.decl) bad)

-- Analysis of a resolved OpShape for recomputation cost per output key:
-- collects all Table leaves `(nid, keys, reads, fixed)`, equality classes, directed Inline output bridges
-- `(MkColRef inlineNid col, targetRefs)`, fixed ColRefs, and whether an Aggregate/TopK/Recursive node appears.
record ShapeFacts where
  constructor MkShapeFacts
  sfLeaves : List (NodeId, NonEmpty (NonEmpty Col), List Col, List Col)
  sfClasses : List (List ColRef)
  sfBridges : List (ColRef, List ColRef)
  sfFixed : List ColRef
  sfHeavy : Bool

emptyShapeFacts : ShapeFacts
emptyShapeFacts = MkShapeFacts [] [] [] [] False

mergeShapeFacts : ShapeFacts -> ShapeFacts -> ShapeFacts
mergeShapeFacts a b =
  MkShapeFacts (a.sfLeaves ++ b.sfLeaves) (a.sfClasses ++ b.sfClasses) (a.sfBridges ++ b.sfBridges)
               (a.sfFixed ++ b.sfFixed) (orB a.sfHeavy b.sfHeavy)

mutual
  shapeFacts : OpShape -> ShapeFacts
  shapeFacts (Leaf n (Table _ ks) rds fx) = MkShapeFacts [(n, ks, rds, fx)] [] [] (map (MkColRef n) fx) False
  shapeFacts (Leaf _ Constant _ _) = emptyShapeFacts
  shapeFacts (Join _ cs inputs) = { sfClasses $= (cs ++) } (shapeFactsList inputs)
  shapeFacts (Union _ arms) = shapeFactsList arms
  shapeFacts (Semi _ cs l r) = { sfClasses $= (cs ++) } (mergeShapeFacts (shapeFacts l) (shapeFacts r))
  shapeFacts (Anti _ cs l r) = { sfClasses $= (cs ++) } (mergeShapeFacts (shapeFacts l) (shapeFacts r))
  shapeFacts (Distinct _ _ inp) = shapeFacts inp
  shapeFacts (Aggregate _ _ _ inp) = { sfHeavy := True } (shapeFacts inp)
  shapeFacts (TopK _ _ _ inp) = { sfHeavy := True } (shapeFacts inp)
  shapeFacts (Recursive _ _ body) = { sfHeavy := True } (shapeFacts body)
  shapeFacts (Bind _ b body) = mergeShapeFacts (shapeFacts b) (shapeFacts body)
  shapeFacts (Use _ _ _) = emptyShapeFacts
  shapeFacts (Inline n outs fx def) =
    let df = shapeFacts def
        br = map (\(c, rs) => (MkColRef n c, rs)) outs
     in { sfBridges $= (br ++), sfFixed $= (map (MkColRef n) fx ++) } df

  shapeFactsList : List OpShape -> ShapeFacts
  shapeFactsList [] = emptyShapeFacts
  shapeFactsList (x :: xs) = mergeShapeFacts (shapeFacts x) (shapeFactsList xs)

-- Whether unfolding a derived relation for a reader pinning its declared primary key `pk` still performs unbounded
-- per-key recomputation: true when its resolved shape contains an Aggregate/TopK/Recursive operator OR any Table leaf
-- whose key is NOT covered by FD + equality closure of `(pk ++ fixed)` and that reads/tests at least one column outside
-- the FD + equality closure of `pk` alone (distinguishing filtered key-collapsing views like TeacherStoppedSitting /
-- SittingHasFailedCategory / antijoin LatestResultAdjustment from pure unfiltered PK-prefix existence checks like Paused
-- and 1:1 views like Listed).
recomputesUnbounded : NonEmpty Col -> Lineage -> OpShape -> Bool
recomputesUnbounded pk outs resolved =
  let sf = shapeFacts resolved
      keySeeds = nub (concatMap (\k => case lookupAssoc k outs of { Found rs => rs; Missing => [] }) (neToList pk))
      mentioned = \n => nub (concatMap (\cl => concatMap (\r => if r.node == n then [r.col] else []) cl) sf.sfClasses
                             ++ concatMap (\(lh, rh) => (if lh.node == n then [lh.col] else [])
                                                        ++ concatMap (\r => if r.node == n then [r.col] else []) rh) sf.sfBridges)
      step : List ColRef -> List ColRef
      step known =
        let byEq = concatMap (\cl => if any (\r => elem r known) cl then cl else []) sf.sfClasses
            byBridge = concatMap (\(lh, rh) =>
                         (if elem lh known then rh else [])
                         ++ (if not (isNil rh) && all (\r => elem r known) rh then [lh] else [])) sf.sfBridges
            byFd = concatMap (\(n, ks, _, _) =>
                     if any (\k => all (\c => elem (MkColRef n c) known) (neToList k)) (neToList ks)
                       then map (MkColRef n) (mentioned n)
                       else []) sf.sfLeaves
         in nub (known ++ byEq ++ byBridge ++ byFd)
      close : Nat -> List ColRef -> List ColRef
      close Z known = known
      close (S fuel) known =
        let next = step known
         in if length next == length known then known else close fuel next
      fuel = S (length sf.sfLeaves + length sf.sfClasses + length sf.sfBridges)
      keyKnown = close fuel keySeeds
      fullKnown = close fuel (nub (keySeeds ++ sf.sfFixed))
      leafUnbounded : (NodeId, NonEmpty (NonEmpty Col), List Col, List Col) -> Bool
      leafUnbounded (n, ks, rds, _) =
        let covered = any (\k => all (\c => elem (MkColRef n c) fullKnown) (neToList k)) (neToList ks)
            readsBeyondKey = any (\c => not (elem (MkColRef n c) keyKnown)) rds
         in andB (not covered) readsBeyondKey
   in sf.sfHeavy || any leafUnbounded sf.sfLeaves

-- Whether a resolved shape is a single plain table leaf (after unwrapping any 1-table Join/Inline), matching the
-- single `AtomRel` inner side that `Plan.Catalogue.testedOf` accepts inside a maintained relation's Semi/Anti test.
singleTableTest : OpShape -> Bool
singleTableTest (Leaf _ (Table _ _) _ _) = True
singleTableTest (Join _ _ [Leaf _ (Table _ _) _ _]) = True
singleTableTest (Inline _ _ _ (Leaf _ (Table _ _) _ _)) = True
singleTableTest (Inline _ _ _ (Join _ _ [Leaf _ (Table _ _) _ _])) = True
singleTableTest _ = False

-- Whether a resolved shape's arms all match `Plan.Catalogue.storedArmOf` (each arm a Join of plain table inputs under
-- single-table Semi/Anti tests, optionally under a single top-level Bind projection and/or Distinct / Union), so
-- storing it will never trigger `GZ0090 MaintainArmShape` during maintenance planning.
mutual
  plainJoinInput : OpShape -> Bool
  plainJoinInput (Leaf _ (Table _ _) _ _) = True
  plainJoinInput (Join _ _ inputs) = plainJoinInputs inputs
  plainJoinInput (Inline _ _ _ def) = plainJoinInput def
  plainJoinInput _ = False

  plainJoinInputs : List OpShape -> Bool
  plainJoinInputs [] = True
  plainJoinInputs (x :: xs) = andB (plainJoinInput x) (plainJoinInputs xs)

  testedMaintainable : OpShape -> Bool
  testedMaintainable (Leaf _ (Table _ _) _ _) = True
  testedMaintainable (Join _ _ [x]) = testedMaintainable x
  testedMaintainable (Join _ _ inputs) = plainJoinInputs inputs
  testedMaintainable (Semi _ _ l r) = andB (testedMaintainable l) (singleTableTest r)
  testedMaintainable (Anti _ _ l r) = andB (testedMaintainable l) (singleTableTest r)
  testedMaintainable (Inline _ _ _ def) = testedMaintainable def
  testedMaintainable _ = False

  bindBodyOk : OpShape -> Bool
  bindBodyOk (Use _ _ _) = True
  bindBodyOk (Join _ _ [Use _ _ _]) = True
  bindBodyOk _ = False

  armMaintainable : OpShape -> Bool
  armMaintainable (Bind _ b body) = andB (testedMaintainable b) (bindBodyOk body)
  armMaintainable sh = testedMaintainable sh

  armsMaintainable : List OpShape -> Bool
  armsMaintainable [] = True
  armsMaintainable (x :: xs) = andB (armMaintainable x) (armsMaintainable xs)

maintainableShape : OpShape -> Bool
maintainableShape (Distinct _ _ (Union _ arms)) = armsMaintainable arms
maintainableShape (Distinct _ _ inp) = armMaintainable inp
maintainableShape (Union _ arms) = armsMaintainable arms
maintainableShape sh = armMaintainable sh

||| The decision's reading of an installation: each shaped derived relation with its keys, readers and benefits, and
||| each write program's effects, its changes'.
export
storageInput : (s : CheckedSchema) -> Admission s -> (rowFit : QualName -> RowFit)
            -> List (DerivedDefinition s, Shaped) -> StorageInput
storageInput s adm rowFit shaped =
  let accMap = advancedOwnerColumns s
      trigMap = storageFoldTriggers s in
  MkStorageInput (map derivedInput shaped)
                 (map (programInput s adm accMap trigMap) (declarations (envOf s) KUpdate))
                 []
                 (map (declName (envOf s)) (filter (\r => case definition s r of { ImportedFrom _ => True; _ => False }) (declarations (envOf s) KRelation)))
  where
    reads : List (DeclPath, RuleRead)
    reads = allReads s adm
    released : List QualName
    released = principalRead s
    readsOf : Decl (envOf s) KRelation -> List (DeclPath, RuleRead)
    readsOf d = filter (\(_, rd) => case lookupName (admissionNames adm) KRelation rd.relation of
                                      Found x => declName (envOf s) x == declName (envOf s) d
                                      Missing => False) reads
    derivedInput : (DerivedDefinition s, Shaped) -> DerivedInput
    derivedInput (d, sh) =
      let q = declName (envOf s) d.decl
          rs = readsOf d.decl
          names = attrNames s d.decl
          ks = keyPositions s d.decl
          readers = if orB (elem q released) (not (isNil rs)) then ReadSomewhere else ReadNowhere
          seekBenefits = nub (map fst (filter (\(_, rd) => seeks names sh rd) rs))
          allReaders = nub (map fst rs)
          derivedTestReaders = nub (map fst (filter (\(p, rd) => andB rd.inTest (p.declKind == DeclRelation)) rs)) in
      MkDerivedInput q (declAt (envOf s) d.decl) sh.shape sh.outputs ks (rowFit q) readers ItsOwn
                     (\resolved =>
                        if not (maintainableShape resolved) then []
                        else
                          let seeksB = map ReaderSeeks seekBenefits
                              recompB = if recomputesUnbounded ks.neHead sh.outputs resolved
                                          then map ReaderRecomputes allReaders
                                          else if andB (not (singleTableTest resolved)) (not (isNil derivedTestReaders))
                                                 then map ReaderRecomputes derivedTestReaders
                                                 else []
                           in seeksB ++ recompB)

||| The plan in which no derived relation is stored, every one read through its definition: what the decision reads the
||| definitions under (a definition's shape names the derived relations it reads; the decision resolves each).
export
nothingStored : StoragePlan
nothingStored = MkStoragePlan [] []

||| A checked constraint no write can check within the bound, refused at its node.
refusalOf : CheckRefusal -> Refusal
refusalOf r = MkRefusal (InDescription r.at) (kindOf r.fault)
  where
    kindOf : CheckFault -> RefusalKind
    kindOf (CheckNotIncremental _) = ConstraintCheckNotIncremental r.constraint.declName r.program

||| Each decision with its proof, or the refusals of the constraints no write can check within the bound.
withProofs : Decisions -> Outcome StoragePlan
withProofs d = case d.refusals of
  (r :: rs) => Refused (MkNonEmpty (refusalOf r) (map refusalOf rs))
  -- a program maintaining nothing has no entry: `maintenance` names exactly the programs that maintain something
  [] => Done (MkStoragePlan (map (\x => MkDecided (fst x) (snd x) MkStorageOk) d.decisions) (filter (not . isNil . snd) d.maintenance))

||| The storage of every derived relation and every write program's maintenance, decided once per installation from
||| its derived definitions (built before any program), its descriptions' reads and changes, and each relation's row fit. A relation of no delta form is computed on read. An internal error of the
||| decision is the engine's, never the author's. A denial constraint is refused before this pass (Check.Schema), so no
||| constraint is checked here.
export
decideStorage : (s : CheckedSchema) -> Admission s -> (rowFit : QualName -> RowFit)
             -> List (DerivedDefinition s) -> Outcome StoragePlan
decideStorage s adm rowFit defs =
  let (shaped, unshaped) = shapedOnly s defs in
  case decideOn (storageInput s adm rowFit shaped) of
    Left ice => Internal ice
    Right d => withProofs ({ decisions $= (++ map (\q => (q, Computed NoDeltaForm)) unshaped) } d)

------------------------------------------------------------------------------------------------------------------------
-- Readers
------------------------------------------------------------------------------------------------------------------------

export
storageOf : StoragePlan -> QualName -> Lookup Storage
storageOf plan rel = go plan.decisions
  where
    go : List Decided -> Lookup Storage
    go [] = Missing
    go (d :: ds) = if d.name == rel then Found d.storage else go ds

||| Whether the plan stores a derived relation: its rows are a table's, read and written as one.
export
isStored : StoragePlan -> QualName -> Bool
isStored plan rel = case storageOf plan rel of
  Found (Stored _) => True
  _ => False

export
maintenanceOf : StoragePlan -> DeclPath -> MaintenancePlan
maintenanceOf plan path = go plan.maintenance
  where
    go : List (DeclPath, MaintenancePlan) -> MaintenancePlan
    go [] = []
    go ((p, m) :: ms) = if p == path then m else go ms
