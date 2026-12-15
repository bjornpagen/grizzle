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
-- literal, and whether the read is ordered (paged, ordered, taken or nearest).
record RuleRead where
  constructor MkRuleRead
  relation : Name
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  pins : List String
=======
  pins : List Name
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  pins : List Name
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  pins : List Name
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ordered : Bool

numbered : List a -> List (Nat, a)
numbered xs = zip [0 .. length xs] xs

-- The attributes a rule pins atom `k`'s attributes to a term that reads no atom (a parameter or a literal): its
-- bindings' and its selection's equality conjuncts.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
pinnedOf : Nat -> List AtomDesc -> List ExprDesc -> List String
=======
pinnedOf : Nat -> List AtomDesc -> List ExprDesc -> List Name
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
pinnedOf : Nat -> List AtomDesc -> List ExprDesc -> List Name
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
pinnedOf : Nat -> List AtomDesc -> List ExprDesc -> List Name
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
pinnedOf k atoms sel = bound (drop k atoms) ++ concatMap conj sel
  where
    free : ExprDesc -> Bool
    free (ExprParam _) = True
    free (ExprLiteral _) = True
    free _ = False
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    bound : List AtomDesc -> List String
    bound (MkAtom _ bs :: _) = concatMap (\(MkBinding a v) => if free v then [a.text] else []) bs
    bound [] = []
    conj : ExprDesc -> List String
    conj (ExprCompare CompareEq (ExprAttribute i a) v) = if andB (i.value == k) (free v) then [a.text] else []
    conj (ExprCompare CompareEq v (ExprAttribute i a)) = if andB (i.value == k) (free v) then [a.text] else []
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    bound : List AtomDesc -> List Name
    bound (MkAtom _ bs :: _) = concatMap (\(MkBinding a v) => if free v then [a] else []) bs
    bound [] = []
    conj : ExprDesc -> List Name
    conj (ExprCompare CompareEq (ExprAttribute i a) v) = if andB (i.value == k) (free v) then [a] else []
    conj (ExprCompare CompareEq v (ExprAttribute i a)) = if andB (i.value == k) (free v) then [a] else []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    conj _ = []

-- The relations a selection's tests read (a semijoin's or an antijoin's source, under any connective): unpinned.
testedReads : ExprDesc -> List RuleRead
testedAll : List ExprDesc -> List RuleRead
testedReads (ExprSemijoin (SourceRelation n) _) = [MkRuleRead n [] False]
testedReads (ExprAntijoin (SourceRelation n) _) = [MkRuleRead n [] False]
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
  atomsReads o whole sel k (MkAtom (SourceRelation n) _ :: rest) = MkRuleRead n (pinnedOf k whole sel) o :: atomsReads o whole sel (S k) rest
  atomsReads o whole sel k (MkAtom (SourceQuery _ _ rows) _ :: rest) = rowsReads rows ++ atomsReads o whole sel (S k) rest
  atomsReads o whole sel k (_ :: rest) = atomsReads o whole sel (S k) rest

  rowsReads : List RowsArgumentDesc -> List RuleRead
  rowsReads [] = []
  rowsReads (MkRowsArgument _ v :: vs) = exprReads False v ++ rowsReads vs

-- Every relation an update program's lets, changes and read-backs read.
updateReads : UpdateProgramDesc -> List RuleRead
updateReads u =
  concatMap (\st => concatMap (\l => exprReads False l.body) st.lets
                    ++ concatMap (\ch => concatMap branchReads (neToList ch.branches)) (neToList st.changes))
            (neToList u.strata)
  ++ concatMap (\rb => exprReads False rb.body) u.reads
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- A relation's attributes' authored names, in heading order.
attrNames : (s : CheckedSchema) -> Decl (envOf s) KRelation -> List String
attrNames s d = map (\f => case attributeName f of { Authored u => userNameText u; _ => "" }) (attributes (heading (envOf s) d))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A relation's attributes' names, in heading order.
attrNames : (s : CheckedSchema) -> Decl (envOf s) KRelation -> List AttrName
attrNames s d = map attributeName (attributes (heading (envOf s) d))

-- Whether a name a rule pins is the attribute: an author's name spelled so (a position is no name a rule writes).
namesAttr : Name -> AttrName -> Bool
namesAttr n (Authored u) = u.userNameText == n.text
namesAttr _ (Positional _ _) = False
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Whether a read seeks the relation where its unfolded definition cannot: it is ordered (a page, an order, a take or
-- a nearest walks the relation in its order, which no source's index holds), or it pins attributes none of which, in
-- some arm of the definition, is a column of a relation that arm reads (lineage: a pinned column of a source is a seek
-- of it, by an index the index plan demands of it), so unfolded that arm would read its sources whole.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
seeks : List String -> Shaped -> RuleRead -> Bool
=======
seeks : List AttrName -> Shaped -> RuleRead -> Bool
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
seeks : List AttrName -> Shaped -> RuleRead -> Bool
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
seeks : List AttrName -> Shaped -> RuleRead -> Bool
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
seeks names sh rd = orB rd.ordered (case rd.pins of
  [] => False
  pins => not (all (servedIn pins) (map fst (numbered arms))))
  where
    tables : List NodeId
    tables = map (.nid) (tableLeaves sh.shape)
    arms : List ColRef
    arms = case sh.outputs of { ((_, refs) :: _) => refs; [] => [] }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    sourceIn : Nat -> String -> List ColRef
    sourceIn arm a = case findFirst (\(_, n) => n == a) (numbered names) of
=======
    sourceIn : Nat -> Name -> List ColRef
    sourceIn arm a = case findFirst (\(_, n) => namesAttr a n) (numbered names) of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    sourceIn : Nat -> Name -> List ColRef
    sourceIn arm a = case findFirst (\(_, n) => namesAttr a n) (numbered names) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    sourceIn : Nat -> Name -> List ColRef
    sourceIn arm a = case findFirst (\(_, n) => namesAttr a n) (numbered names) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      Found (pos, _) => case lookupAssoc pos sh.outputs of
        Found refs => take 1 (drop arm refs)
        Missing => []
      Missing => []
    onTable : ColRef -> Bool
    onTable ref = elem ref.node tables
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    servedIn : List String -> Nat -> Bool
=======
    servedIn : List Name -> Nat -> Bool
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    servedIn : List Name -> Nat -> Bool
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    servedIn : List Name -> Nat -> Bool
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    servedIn ps arm = any onTable (concatMap (sourceIn arm) ps)

------------------------------------------------------------------------------------------------------------------------
-- Write programs' effects, read off their changes
------------------------------------------------------------------------------------------------------------------------

-- Each column of a relation.
everyCol : (s : CheckedSchema) -> Decl (envOf s) KRelation -> List Col
everyCol s d = map fst (numbered (attributes (heading (envOf s) d)))

changeEffects : (s : CheckedSchema) -> NameTable (envOf s) -> ChangeDesc -> List (QualName, List WriteEffect)
changeEffects s nt ch = case ch.target of
  TargetRelation rel => case lookupName nt KRelation rel.text of
    Found d => [(declName (envOf s) d, effectsOf (everyCol s d) ch.op)]
    Missing => []
  -- den's expansion resolves every request target to its relation before the schema is checked
  TargetRequest _ => []
  TargetRequestSequence _ _ => []
  where
    updates : List Col -> List WriteEffect
    updates [] = []
    updates (c :: cs) = [Updates (MkNonEmpty c cs)]
    effectsOf : List Col -> ChangeOp -> List WriteEffect
    effectsOf _ ChangeInsert = [Inserts]
    effectsOf _ ChangeDelete = [Deletes]
    effectsOf cols ChangeUpdate = updates cols
    effectsOf cols ChangePut = Inserts :: updates cols

-- An update program's effects: each change of each stratum, by relation.
programInput : (s : CheckedSchema) -> Admission s -> Decl (envOf s) KUpdate -> ProgramInput
programInput s adm d =
  let u = snd (updateNode adm d)
      effects = concatMap (\st => concatMap (changeEffects s (admissionNames adm)) (neToList st.changes)) (neToList u.strata) in
  MkProgramInput (declPath (envOf s) d) (MkEffects (foldl (\m, (q, es) => insertWithMap (++) q es m) emptyMap effects))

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

||| The decision's reading of an installation: each shaped derived relation with its keys, readers and benefits, and
||| each write program's effects, its changes'.
export
storageInput : (s : CheckedSchema) -> Admission s -> (rowFit : QualName -> RowFit)
            -> List (DerivedDefinition s, Shaped) -> StorageInput
storageInput s adm rowFit shaped =
  MkStorageInput (map derivedInput shaped)
                 (map (programInput s adm) (declarations (envOf s) KUpdate))
                 []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                 (map (declName (envOf s)) (filter (\r => case definition s r of { ImportedFrom _ => True; _ => False }) (declarations (envOf s) KRelation)))
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                 (map (declName (envOf s)) (filter (\r => case definition s r of { ImportedFrom _ => True; _ => False }) (declarations (envOf s) KRelation)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                 (map (declName (envOf s)) (filter (\r => case definition s r of { ImportedFrom _ => True; _ => False }) (declarations (envOf s) KRelation)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    reads : List (DeclPath, RuleRead)
    reads = allReads s adm
    released : List QualName
    released = principalRead s
    readsOf : Decl (envOf s) KRelation -> List (DeclPath, RuleRead)
    readsOf d = filter (\(_, rd) => case lookupName (admissionNames adm) KRelation rd.relation.text of
                                      Found x => declName (envOf s) x == declName (envOf s) d
                                      Missing => False) reads
    derivedInput : (DerivedDefinition s, Shaped) -> DerivedInput
    derivedInput (d, sh) =
      let q = declName (envOf s) d.decl
          rs = readsOf d.decl
          names = attrNames s d.decl
          readers = if orB (elem q released) (not (isNil rs)) then ReadSomewhere else ReadNowhere
          benefits = nub (map fst (filter (\(_, rd) => seeks names sh rd) rs)) in
      MkDerivedInput q (declAt (envOf s) d.decl) sh.shape sh.outputs (keyPositions s d.decl) (rowFit q) readers ItsOwn
                     (\_ => map ReaderSeeks benefits)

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
