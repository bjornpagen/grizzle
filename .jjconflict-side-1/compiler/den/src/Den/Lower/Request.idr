||| Den.Lower.Request: a commanded root kind's request (N8): one row of its request relation, written by the app's own
||| update program or by den's request program (the program a caller's tool, an MCP tool among them, calls to start a flow
||| through), never by a host that computes den's identities.
|||
|||   <P><Root>Request(root, kind, k1, ..., kn, c1, ..., cm)   key (root)   insert-only
|||     root = framedSha256(kind, k1, ..., kn), computed in the row: the root's group, which no caller names
|||     kind   the root kind, of the one-handle subset of RootKind: no other kind is a value of it
|||     k1..kn its identity: a given root's `key` (a text its caller chooses), a derived root's declared key fields
|||     c1..cm what it carries: a given root's input fields (a derived root carries none; its query reads its input)
|||
||| The caller binds exactly the root kind's fields, each by its own typed attribute (the relation's heading, or the
||| request program's relation parameter of the same heading), so a missing, extra or mistyped field is no row. A
||| request of a key already requested with the same input is the planner's identical replay (accepted, nothing
||| written); the same key with another given input is another row under the stored root, refused whole by the
||| relation's key. Admission (the root's row, its exclusive seat, its precondition, its start) is den's, from these
||| rows, under the root's lock, so a request decides nothing a concurrent request could contradict.
module Den.Lower.Request

import Data.List
import Data.List.Elem
import Data.Fin
import Grizzle.Base.Prelude
import Grizzle.Refusal
import Grizzle.Types
import Grizzle.Desc.Ast
import Den.Flow
import Den.Check
import Den.Lower.Names
import Den.Lower.Schema
import Den.Lower.Payload

%default total

||| A commanded root kind's request heading: the fields its identity digests, then the fields it only carries. A given
||| root is named by its request's key, den's own column `key`, a text the caller chooses (the same key asked
||| again is the same root), and carries its input; a derived root is named by its declared key fields and carries
||| nothing (its input is its query's).
public export
data RequestHeading : Type where
  GivenHeading : (carried : List AttributeDesc) -> (sequences : List (Name, NonEmpty AttributeDesc)) -> RequestHeading
  DerivedHeading : (identity : NonEmpty AttributeDesc) -> (query : Name) -> RequestHeading

||| The shape of a request relation of a heading.
public export
requestShape : RequestHeading -> ComposedShape
requestShape (GivenHeading _ _) = SGivenRequest
requestShape (DerivedHeading _ _) = SDerivedRequest

||| Whether a request holds a seat: its root kind is shared, or exclusive, its relation then holding the seat its input
||| projects to (`seat`, framedSha256 of the projection, computed in the row) and `contender` each seat's pending request
||| of least root, the one admission may seat (a derived relation, keyed by the seat).
public export
data RequestSeat : Type where
  SharedRoot : RequestSeat
  SeatedRoot : (contender : RelationDesc) -> Contended -> RequestSeat

||| The relations a request's seat adds: its contenders, if it is seated.
export
seatDecls : RequestSeat -> List RelationDesc
seatDecls SharedRoot = []
seatDecls (SeatedRoot c _) = [c]

||| A given root's input sequence field: `<stem><Root>Request<Field>(root, key, position, prior, e1..en)` keyed (root,
||| position), within its request (Of), dense from 0 (Dense), prior the position before (Prior); its rows written by the
||| request program from its relation parameter of the field's name, each row naming its request by `key`, its root computed
||| in the row as the request row computes it (framedSha256 of the kind and the key), so a caller writes the key alone.
public export
record RequestSeq where
  constructor MkRequestSeq
  field       : Name
  relation    : Name
  elements    : NonEmpty AttributeDesc
  declared    : RelationDesc
  constraints : List ConstraintDesc

||| One commanded root kind's request: its heading, its relation, its program (its writer's grants are the flow's,
||| Programs) and its seat.
public export
record Request (0 s : FlowSigs) where
  constructor MkRequest
  root     : Fin (S s.nExtraRoots)
  rootKind : RootKind
  heading  : RequestHeading
  relation : RelationDesc
  program  : UpdateProgramDesc
  seat     : RequestSeat
  sequences : List RequestSeq

||| The request row's root, its atom's `root` (the rule's atom 0).
export
requestRoot : Request s -> ExprDesc
requestRoot q = root q.heading
  where
    root : (h : RequestHeading) -> ExprDesc
    root (GivenHeading _ _) = attrOf (Composed SGivenRequest) (safeNat 0) ColRoot
    root (DerivedHeading _ _) = attrOf (Composed SDerivedRequest) (safeNat 0) ColRoot

refuse : JsonPath -> Unimplemented -> Outcome a
refuse at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

||| A field of a root kind's identity, at its declared type (a field of literal values at its flow's enumerated type
||| of them, Payload.valuesOf). A given input's tagged field is not lowered yet.
fieldOf : JsonPath -> FlowValues -> RootKind -> PayloadAttribute -> Outcome AttributeDesc
fieldOf at vs _ = flatField at vs

||| A given root's input: its flat fields, carried in the request row, and its sequence fields, each in a relation of
||| its own beside it (one row an element).
givenParts : JsonPath -> FlowValues -> RootKind -> List Payload -> Outcome (List AttributeDesc, List (Name, NonEmpty AttributeDesc))
givenParts _ _ _ [] = Done ([], [])
givenParts at vs r (Flat a :: rest) = both (fieldOf at vs r a) (givenParts at vs r rest) `andThen` \(x, (xs, qs)) => Done (x :: xs, qs)
givenParts at vs r (Sequence n e :: rest) =
  both (elementFields at vs r.name e) (givenParts at vs r rest) `andThen` \(es, (xs, qs)) => Done (xs, (n, es) :: qs)
givenParts at vs r (Tagged n _ :: _) = refuse at (DenGivenTaggedField r.name n)

||| A commanded root's request heading, by its source.
headingOf : JsonPath -> FlowValues -> RootKind -> Source -> Outcome RequestHeading
headingOf at vs r Given = mapOutcome (\(cs, qs) => GivenHeading cs qs) (givenParts at vs r r.input.fields)
headingOf at vs r (Derived (MkNonEmpty k ks) q) =
  both (fieldOf at vs r k) (gatherAll (fieldOf at vs r) ks) `andThen` \(x, xs) => Done (DerivedHeading (MkNonEmpty x xs) q)

||| The type of a given root's key.
keyType : TypeDesc
keyType = TypeText [] BytesUnbounded

||| The root kind as the value of its own one-handle type.
kindType : FlowNames -> RootKind -> TypeDesc
kindType ns r = TypeEnum (ns.enumeration ERootKind) (SubsetSome (MkNonEmpty r.name []))

||| The root kind's one value, the constant every root of the kind is framed with.
kindLiteral : FlowNames -> RootKind -> ExprDesc
kindLiteral ns r = ExprLiteral (ValueTyped (kindType ns r) r.name.text)

||| A given root of the kind at key `key`: framedSha256(kind, key), as its request row and its sequence rows compute it,
||| so a caller states the key and never the root.
rootOfKey : FlowNames -> RootKind -> ExprDesc -> ExprDesc
rootOfKey ns r key = ExprCompute FnFramedSha256 [kindLiteral ns r, key]

||| A request row's root as its relation computes it: framedSha256 of its kind (the root kind's one value, a constant) and
||| its identity, a given root's key or a derived root's key fields, each read by `col`: the one framing every request
||| row, request sequence row and Unadmitted mark reads.
export
rootOfRequest : FlowNames -> RootKind -> RequestHeading -> (Name -> ExprDesc) -> ExprDesc
rootOfRequest ns r (GivenHeading _ _) col = rootOfKey ns r (col (colName ColKey))
rootOfRequest ns r (DerivedHeading identity _) col =
  ExprCompute FnFramedSha256 (kindLiteral ns r :: map (\a => col a.name) (neToList identity))

requestRelation : FlowNames -> Name -> RootKind -> RequestHeading -> List BaseAttributeDesc -> RelationDesc
requestRelation ns n r h@(GivenHeading carried _) seat =
  composed SGivenRequest n rootKey (WriteInsertOnly ClockOwnRows)
    (MkHeading (Computed (rootOfRequest ns r h ExprRow)) (Caller keyType :+ HNil))
    (map field carried ++ seat)
requestRelation ns n r h@(DerivedHeading identity _) seat =
  composed SDerivedRequest n rootKey (WriteInsertOnly ClockOwnRows)
    (MkHeading (Computed (rootOfRequest ns r h ExprRow)) HNil)
    (map field (neToList identity) ++ seat)

||| An exclusive root's seat, as its request row computes it: framedSha256 of its key projection, each input field
||| read from the row (a field the request does not hold is refused: a derived root's seat reads its key fields).
seatOf : JsonPath -> RootKind -> List Name -> Proj False NoElement -> Outcome ExprDesc
seatOf at r held p = mapOutcome (\e => ExprCompute FnFramedSha256 [e])
  (foldProj leaf (Done . ExprLiteral) (\fn, xs => mapOutcome (ExprCompute fn) (gatherAll id xs)) p)
  where
    leaf : Leaf False NoElement -> Outcome ExprDesc
    leaf (FromInput n) = if elem n held then Done (ExprRow n) else refuse at (DenSeatFieldUnheld r.name n)

||| Each seat's contender, `<stem><Root>Contender(seat, root)`: of the requests of relation `rel` not yet admitted
||| (its root kind's Unadmitted rows, read by the kind, each request by its root), the least root per seat. Admission
||| seats only a contender, so two requests of one seat never take one turn in one call.
contenderRelation : FlowNames -> (name : Name) -> (rel : Name) -> (kind : Name) -> RelationDesc
contenderRelation ns n rel kind =
  let at0 = \c => ExprAttribute (safeNat 0) (colName c) in
  MkRelation n (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (colName ColSeat) []))
    (MkNonEmpty (MkAttribute (colName ColSeat) sha256) [MkAttribute (colName ColRoot) sha256])
    (RelRules (MkNonEmpty (MkRule [ MkAtom (SourceRelation rel) []
                                  , atom ns RUnadmitted [Bind ColRoot (at0 ColRoot), Bind ColKind (kindValue ns RootKinds kind)] ]
      []
      (MkNonEmpty (MkProjected (colName ColSeat) (HeadTerm (at0 ColSeat)))
        [MkProjected (colName ColRoot) (HeadAggregate AggregateMin (at0 ColRoot))])) [])) [])

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| <P>Unadmitted(root, kind), key (root), mutable in DenRoot: a requested root with no Admission yet, one row a pending
=======
||| <P>Unadmitted(root, kind), key (root), mutable in <P>RootLock: a requested root with no Admission yet, one row a pending
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| <P>Unadmitted(root, kind), key (root), mutable in <P>RootLock: a requested root with no Admission yet, one row a pending
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| <P>Unadmitted(root, kind), key (root), mutable in <P>RootLock: a requested root with no Admission yet, one row a pending
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| request, written in the statement after the one that writes its request (`withPending`, every program writing a
||| request relation, den's and the app's) and deleted by admission once its Admission is written. Admission reads it
||| by kind and each request by its root, never a request relation whole.
export
unadmittedRelation : FlowNames -> RelationDesc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
unadmittedRelation ns = baseOf (Fixed RUnadmitted) (ns.relation RUnadmitted) rootKey (WriteMutable rootLockGroup)
=======
unadmittedRelation ns = baseOf (Fixed RUnadmitted) (ns.relation RUnadmitted) rootKey (WriteMutable ns.rootLock)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
unadmittedRelation ns = baseOf (Fixed RUnadmitted) (ns.relation RUnadmitted) rootKey (WriteMutable ns.rootLock)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
unadmittedRelation ns = baseOf (Fixed RUnadmitted) (ns.relation RUnadmitted) rootKey (WriteMutable ns.rootLock)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  (MkHeading (Caller sha256) (Caller (TypeEnum (ns.enumeration ERootKind) SubsetEvery) :+ HNil))

||| Whether a change's target is the relation `rel` (an app's request targets are resolved to their relations first).
targetIs : Name -> ChangeTarget -> Bool
targetIs rel (TargetRelation n) = n == rel
targetIs _ _ = False

-- Whether an expression, a source or a relation expression reads the database's state, which a later stratum may
-- change: a stored relation, a query, a function or a request (a relation parameter, a let, a constant relation and a
-- literal hold for the whole call). A form this cannot see into counts as reading state, so a capture it asks for
-- stands where it is needed; a capture reading no relation is refused by name (LetReadingNoRelation), never dropped.
mutual
  exprReadsState : ExprDesc -> Bool
  exprReadsState (ExprCompute _ as) = anyReadsState as
  exprReadsState (ExprCompare _ l r) = exprReadsState l || exprReadsState r
  exprReadsState (ExprAnd (MkNonEmpty a as)) = exprReadsState a || anyReadsState as
  exprReadsState (ExprOr (MkNonEmpty a as)) = exprReadsState a || anyReadsState as
  exprReadsState (ExprNot a) = exprReadsState a
  exprReadsState (ExprCond c t f) = exprReadsState c || exprReadsState t || exprReadsState f
  exprReadsState (ExprBetween a l h) = exprReadsState a || exprReadsState l || exprReadsState h
  exprReadsState (ExprIn a _) = exprReadsState a
  exprReadsState (ExprCast _ a) = exprReadsState a
  exprReadsState (ExprSemijoin s bs) = sourceReadsState s || bindingsReadState bs
  exprReadsState (ExprAntijoin s bs) = sourceReadsState s || bindingsReadState bs
  exprReadsState (ExprCall _ _) = True
  exprReadsState (ExprSumTag a) = exprReadsState a
  exprReadsState (ExprSumAttribute a _ _) = exprReadsState a
  exprReadsState (ExprSumMake _ _ as) = argumentsReadState as
  exprReadsState (ExprCases s (MkNonEmpty (MkCaseArm _ a) as)) = exprReadsState s || exprReadsState a || armsReadState as
  exprReadsState _ = False

  anyReadsState : List ExprDesc -> Bool
  anyReadsState [] = False
  anyReadsState (e :: es) = exprReadsState e || anyReadsState es

  bindingsReadState : List BindingDesc -> Bool
  bindingsReadState [] = False
  bindingsReadState (MkBinding _ v :: bs) = exprReadsState v || bindingsReadState bs

  argumentsReadState : List ArgumentDesc -> Bool
  argumentsReadState [] = False
  argumentsReadState (MkArgument _ v :: as) = exprReadsState v || argumentsReadState as

  armsReadState : List CaseArmDesc -> Bool
  armsReadState [] = False
  armsReadState (MkCaseArm _ v :: as) = exprReadsState v || armsReadState as

  sourceReadsState : SourceDesc -> Bool
  sourceReadsState (SourceRelationParam _) = False
  sourceReadsState (SourceLet _) = False
  sourceReadsState (SourceBuiltin (BuiltinRest t s)) = exprReadsState t || exprReadsState s
  sourceReadsState (SourceBuiltin (BuiltinSplit t _)) = exprReadsState t
  sourceReadsState (SourceBuiltin (BuiltinSplitLast t _)) = exprReadsState t
  sourceReadsState (SourceBuiltin (BuiltinTokens t)) = exprReadsState t
  sourceReadsState (SourceBuiltin (BuiltinSeries l h)) = exprReadsState l || exprReadsState h
  sourceReadsState (SourceSumArm c _) = exprReadsState c
  sourceReadsState _ = True

  atomsReadState : List AtomDesc -> Bool
  atomsReadState [] = False
  atomsReadState (MkAtom src bs :: as) = sourceReadsState src || bindingsReadState bs || atomsReadState as

  headsReadState : List ProjectedDesc -> Bool
  headsReadState [] = False
  headsReadState (MkProjected _ (HeadTerm v) :: ps) = exprReadsState v || headsReadState ps
  headsReadState (MkProjected _ HeadCount :: ps) = headsReadState ps
  headsReadState (MkProjected _ (HeadAggregate _ v) :: ps) = exprReadsState v || headsReadState ps

  rulesReadState : List RuleDesc -> Bool
  rulesReadState [] = False
  rulesReadState (MkRule as sel (MkNonEmpty h hs) :: rs) =
    atomsReadState as || anyReadsState sel || headsReadState (h :: hs) || rulesReadState rs

  relReadsState : RelationExprDesc -> Bool
  relReadsState (RelRules (MkNonEmpty r rs)) = rulesReadState [r] || rulesReadState rs
  relReadsState (RelValues _ _ _) = False
  relReadsState (RelRecursive _ (MkNonEmpty b bs) (MkNonEmpty i is)) = rulesReadState [b] || rulesReadState bs || rulesReadState [i] || rulesReadState is
  relReadsState (RelNest i _ _ c) = relReadsState i || relReadsState c
  relReadsState (RelOrder i _) = relReadsState i
  relReadsState (RelTake i _) = relReadsState i
  relReadsState (RelNearest i _ _) = relReadsState i
  relReadsState (RelPage i _ _) = relReadsState i

||| A program writing request relation `rel` (den's request program, or an app's) with the stratum that marks each request
||| it wrote pending: after its strata, the Unadmitted row of every row its inserts into `rel` wrote whose request
||| stands and whose root has no Admission (a replay of an admitted root marks nothing). The marker reads the very
||| tuples the insert wrote, never their source again after a later stratum changed it: an insert whose tuples read the
||| database's state is captured as a let of its own stratum (N-LET: filled once at that stratum's start), which the
||| insert and the marker both read; tuples of the call alone (a relation parameter, a let, literal rows, rules over
||| those) are read where they stand. A branch's guards refuse the call unless they hold of every row, so they choose no
||| row and the marker states none. A program inserting no row of `rel` is unchanged.
export
withPending : FlowNames -> (rel : Name) -> RootKind -> RequestHeading -> UpdateProgramDesc -> UpdateProgramDesc
withPending ns rel r h p =
  let MkNonEmpty s0 ss = p.strata
      (s0', rs0) = stratumOf 0 s0
      rest = zipWith stratumOf (rangeFrom 1 (length ss)) ss in
  case concat (rs0 :: map snd rest) of
    [] => p
    (x :: xs) =>
      let marker = MkStratumDesc [] (MkNonEmpty (oneBranch ChangeInsert (ns.relation RUnadmitted) (TuplesExpr (RelRules (MkNonEmpty x xs))) []) []) in
      { strata := MkNonEmpty s0' (map fst rest ++ [marker]) } p
  where
    isInsert : ChangeOp -> Bool
    isInsert ChangeInsert = True
    isInsert _ = False
    rangeFrom : Nat -> Nat -> List Nat
    rangeFrom _ Z = []
    rangeFrom k (S n) = k :: rangeFrom (S k) n
    pendingRule : List AtomDesc -> List ExprDesc -> (Name -> ExprDesc) -> RuleDesc
    pendingRule as sel col =
      let root = rootOfRequest ns r h col in
      MkRule as (sel ++ [ExprSemijoin (SourceRelation rel) [MkBinding (colName ColRoot) root], absent ns RAdmission [Bind ColRoot root]])
        (MkNonEmpty (MkProjected (colName ColRoot) (HeadTerm root)) [MkProjected (colName ColKind) (HeadTerm (kindValue ns RootKinds r.name))])
    atZero : Name -> ExprDesc
    atZero n = ExprAttribute (safeNat 0) n
    termOf : RuleDesc -> Name -> ExprDesc
    termOf ru n = case findFirst (\pj => pj.name == n) (neToList ru.projection) of
      Found (MkProjected _ (HeadTerm e)) => e
      _ => atZero n
    -- one literal row's marker: no atom, each request column its value
    valuesRule : NonEmpty AttributeDesc -> List ValueDesc -> RuleDesc
    valuesRule hd vs = pendingRule [] [] (\n => case findFirst (\(a, _) => a.name == n) (zip (neToList hd) vs) of
      Found (_, v) => ExprLiteral v
      Missing => atZero n)
    -- the insert's tuples as the let `pending<k>c<j>b<i>` of stratum k, which the insert then reads
    captured : Nat -> Nat -> Nat -> RelationExprDesc -> List ExprDesc -> (List LetDesc, BranchDesc, List RuleDesc)
    captured k j i e gs = case mkName ("pending" ++ show k ++ "c" ++ show j ++ "b" ++ show i) of
      IsName l => ([MkLetDesc l e], MkBranchDesc (TuplesLet l) gs, [pendingRule [MkAtom (SourceLet l) []] [] atZero])
      EmptyName => ([], MkBranchDesc (TuplesExpr e) gs, [])
    branchOf : Nat -> Nat -> Nat -> BranchDesc -> (List LetDesc, BranchDesc, List RuleDesc)
    branchOf _ _ _ b@(MkBranchDesc (TuplesParam q) _) = ([], b, [pendingRule [MkAtom (SourceRelationParam q) []] [] atZero])
    branchOf _ _ _ b@(MkBranchDesc (TuplesLet l) _) = ([], b, [pendingRule [MkAtom (SourceLet l) []] [] atZero])
    branchOf _ _ _ b@(MkBranchDesc (TuplesExpr (RelValues hd _ ts)) _) = ([], b, map (valuesRule hd . vectList) ts)
    branchOf k j i b@(MkBranchDesc (TuplesExpr e) gs) =
      if relReadsState e then captured k j i e gs
      else case e of
        RelRules rs => ([], b, map (\ru => pendingRule ru.atoms ru.selection (termOf ru)) (neToList rs))
        _ => captured k j i e gs
    changeOf : Nat -> Nat -> ChangeDesc -> (List LetDesc, ChangeDesc, List RuleDesc)
    changeOf k j c =
      if andB (isInsert c.op) (targetIs rel c.target)
        then let MkNonEmpty b bs = c.branches
                 parts = zipWith (branchOf k j) (rangeFrom 0 (S (length bs))) (b :: bs) in
             case parts of
               ((l0, b0, r0) :: more) =>
                 (l0 ++ concatMap (\(l, _, _) => l) more, { branches := MkNonEmpty b0 (map (\(_, x, _) => x) more) } c,
                  r0 ++ concatMap (\(_, _, x) => x) more)
               [] => ([], c, [])
        else ([], c, [])
    stratumOf : Nat -> StratumDesc -> (StratumDesc, List RuleDesc)
    stratumOf k st =
      let MkNonEmpty c cs = st.changes
          parts = zipWith (changeOf k) (rangeFrom 0 (S (length cs))) (c :: cs) in
      case parts of
        ((l0, c0, r0) :: more) =>
          (MkStratumDesc (st.lets ++ l0 ++ concatMap (\(l, _, _) => l) more) (MkNonEmpty c0 (map (\(_, x, _) => x) more)),
           r0 ++ concatMap (\(_, _, x) => x) more)
        [] => (st, [])

||| den's request program, `<stem>Request<Root>`: the rows of its relation parameter `requests` (the identity's heading,
||| then the carried fields), each with its kind stated by den.
requestProgram : FlowNames -> (program : Name) -> (relation : Name) -> RootKind -> RequestHeading -> List RequestSeq -> UpdateProgramDesc
requestProgram ns p rel r h seqs =
  let own : AttributeDesc -> ProjectedDesc
      own f = MkProjected f.name (HeadTerm (ExprAttribute (safeNat 0) f.name))
      change : RuleDesc -> ChangeDesc
      change rule = oneBranch ChangeInsert rel (TuplesExpr (RelRules (MkNonEmpty rule []))) []
      fs = case h of
        GivenHeading carried _ => MkNonEmpty (MkAttribute (colName ColKey) keyType) carried
        DerivedHeading identity _ => identity in
  oneStratumProgram p ModeCall (MkParam (paramName PRequests) (ParamRelation fs) :: map seqParam seqs)
    (MkNonEmpty (change (MkRule [MkAtom (SourceRelationParam (paramName PRequests)) []] [] (neMap own fs))) (map seqChange seqs))
    [] [] []
  where
    -- a sequence's rows, each naming its request by `key`, then its position, its prior and its element
    seqParam : RequestSeq -> ParamDesc
    seqParam q = MkParam q.field (ParamRelation (MkNonEmpty (MkAttribute (colName ColKey) keyType)
                   (MkAttribute (colName ColPosition) natural :: MkAttribute (colName ColPrior) natural :: neToList q.elements)))
    -- each row at its request's key: the row computes its root as the request row does
    seqChange : RequestSeq -> ChangeDesc
    seqChange q =
      let at0 = \n => ExprAttribute (safeNat 0) n in
      oneBranch ChangeInsert q.relation (TuplesExpr (RelRules (MkNonEmpty (MkRule [MkAtom (SourceRelationParam q.field) []] []
        (MkNonEmpty (MkProjected (colName ColKey) (HeadTerm (at0 (colName ColKey))))
          ([ MkProjected (colName ColPosition) (HeadTerm (at0 (colName ColPosition)))
           , MkProjected (colName ColPrior) (HeadTerm (at0 (colName ColPrior))) ]
           ++ map (\a => MkProjected a.name (HeadTerm (at0 a.name))) (neToList q.elements)))) []))) []

||| A given root's sequence field's relation and constraints, within the request relation `rel` (by its root).
requestSeqOf : JsonPath -> FlowNames -> RootKind -> Name -> (s : FlowSigs) -> Fin (S s.nExtraRoots) -> (rel : Name)
            -> (Name, NonEmpty AttributeDesc) -> Outcome RequestSeq
requestSeqOf at ns rk stem s i rel (fld, es) =
  case findFirst (\x => any (\a => caseless a.name.text == caseless x.text) (neToList es))
                 (map colName (neToList (composedCols SRootSeq))) of
    Found x => Refused (MkNonEmpty (denRefusal at stem (Twice ItemInputAttribute x)) [])
    Missing =>
      both (both (mintComposed at stem s (RequestSeqDecl i fld SeqRelation)) (mintComposed at stem s (RequestSeqDecl i fld SeqOf)))
           (both (mintComposed at stem s (RequestSeqDecl i fld SeqDense)) (mintComposed at stem s (RequestSeqDecl i fld SeqPrior)))
      `andThen` \((n, ofC), (denseC, priorC)) =>
        let zero = literalNatural 0
            successive : Row (Composed SRootSeq) -> ExprDesc
            successive r = ExprOr (MkNonEmpty
              (ExprAnd (MkNonEmpty (ExprCompare CompareEq (cell r ColPosition) zero) [ExprCompare CompareEq (cell r ColPrior) zero]))
              [ExprCompare CompareEq (ExprCompute FnSub [cell r ColPosition, cell r ColPrior]) (literalInt8 1)])
            relation = composed SRootSeq n (MkNonEmpty (MkCol ColRoot) [MkCol ColPosition]) (WriteInsertOnly ClockOwnRows)
              (MkHeading (Computed (rootOfKey ns rk (ExprRow (colName ColKey)))) (Caller keyType :+ Caller natural :+ Caller natural :+ HNil))
              (map field (neToList es))
            cs = [ MkConstraint ofC Hidden (RuleInclusion (sideOf (Composed SRootSeq) n (MkNonEmpty (MkCol ColRoot) []) whole)
                     (sideOf (Composed SGivenRequest) rel (MkNonEmpty (MkCol ColRoot) []) whole))
                 , MkConstraint denseC Hidden (RuleInclusion
                     (sideOf (Composed SRootSeq) n (MkNonEmpty (MkCol ColRoot) [MkCol ColPrior]) (\r => [ExprCompare CompareGt (cell r ColPosition) zero]))
                     (sideOf (Composed SRootSeq) n (MkNonEmpty (MkCol ColRoot) [MkCol ColPosition]) whole))
                 , MkConstraint priorC Hidden (tupleOn (Composed SRootSeq) n successive) ] in
        Done (MkRequestSeq fld n es relation cs)

||| Each commanded root kind's request. A field named as one of the relation's own columns (`root`, `kind`, and a
||| given root's `key`, case aside) is refused at the flow; two composed names that meet are refused by the flow's one
||| census of names (Programs.distinctNames).
export
requestsOf : JsonPath -> FlowValues -> FlowNames -> (f : Flow) -> Outcome (List (Request f.sigs))
requestsOf at vs ns f = gatherAll one (commanded (rootsIndexed f.sigs))
  where
    commanded : List (Fin (S f.sigs.nExtraRoots), RootKind) -> List (Fin (S f.sigs.nExtraRoots), RootKind, Source)
    commanded [] = []
    commanded ((i, r) :: rs) = case r.entry of
      Commanded src => (i, r, src) :: commanded rs
      -- a scheduled root is requested by the runtime at each moment its cron matches, once a member: a root derived
      -- from its key (`at`, `member`) by its query
      Scheduled _ q => (i, r, Derived (MkNonEmpty (MkFlowAttr (MkName "at" Refl) (Typed timestamp))
                                        [MkFlowAttr (MkName "member" Refl) (Typed keyType)]) q) :: commanded rs

    -- an exclusive root's request also holds its seat, so no author's field may be called so
    seatCols : RootKind -> List DenCol
    seatCols r = case r.exclusive of
      NotExclusive => []
      ExclusiveBy _ _ => [ColSeat]

    headingSeqs : RequestHeading -> List (Name, NonEmpty AttributeDesc)
    headingSeqs (GivenHeading _ qs) = qs
    headingSeqs (DerivedHeading _ _) = []

    flatOf : RequestHeading -> List AttributeDesc
    flatOf (GivenHeading carried _) = carried
    flatOf (DerivedHeading identity _) = neToList identity

    authors : RequestHeading -> List Name
    authors (GivenHeading carried qs) = map (.name) carried ++ map fst qs
    authors (DerivedHeading identity _) = map (.name) (neToList identity)

    one : (Fin (S f.sigs.nExtraRoots), RootKind, Source) -> Outcome (Request f.sigs)
    one (i, r, src) = headingOf at vs r src `andThen` \h =>
      case findFirst (\x => any (\a => caseless a.text == caseless x.text) (authors h))
                     (map colName (neToList (composedCols (requestShape h)) ++ seatCols r)) of
        Found x => Refused (MkNonEmpty (denRefusal at f.stem (Twice ItemRequestAttribute x)) [])
        Missing => both (mintComposed at f.stem f.sigs (RequestRelation i)) (mintComposed at f.stem f.sigs (RequestProgram i)) `andThen` \(rel, p) =>
          gatherAll (requestSeqOf at ns r f.stem f.sigs i rel) (headingSeqs h) `andThen` \seqs =>
          case r.exclusive of
            NotExclusive => Done (MkRequest i r h (requestRelation ns rel r h []) (withPending ns rel r h (requestProgram ns p rel r h seqs)) SharedRoot seqs)
            ExclusiveBy key contended =>
              both (seatOf at r (map (.name) (flatOf h)) key) (mintComposed at f.stem f.sigs (SeatContender i)) `andThen` \(seat, cn) =>
                Done (MkRequest i r h (requestRelation ns rel r h [MkBaseAttribute (colName ColSeat) sha256 (WritingComputed seat)])
                  (withPending ns rel r h (requestProgram ns p rel r h seqs)) (SeatedRoot (contenderRelation ns cn rel r.name) contended) seqs)

