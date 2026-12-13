||| A program inside its principal's policies (architecture 2.12): reads determined by the Read views, every written
||| row's images inside the operation's policy, no escalation, cascades within the child's Delete policy, read-backs
||| within view, returned counts determined by the views. Every proof term is indexed by the principal, the program's
||| path and the digest of the IR it was proved over, and constructed here alone.
|||
||| This first slice proves the unrestricted case (Access.Views admits `AllRows` policies only): there a relation's
||| rows are all within view, so a program is within its policies when every relation it reads has a Read policy
||| granting every attribute and every change it makes has its operation's policy (an update's columns among the
||| policy's). No old image needs a filter, no update hands a row out of view, and every count is determined.
module Grizzle.Access.ReadWrite

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Logical.Rel
import Grizzle.Logical.Calls
import Grizzle.Logical.Write
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Access.Views

%default total

||| What a proof touches: a relation, an operation and its columns (the confinement of a program).
public export
record Touch where
  constructor MkTouch
  relation : QualName
  op : Op
  cols : List String

||| A read program's result is determined by its principal's Read views.
export
data ReadsWithin : (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  MkReadsWithin : ReadsWithin principal path irDigest

||| A live read is safe to stream: determined by the views, its fan-out following every relation deciding them.
export
data StreamSafe : (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  MkStreamSafe : (0 reads : ReadsWithin principal path irDigest) -> StreamSafe principal path irDigest

||| What a proved read reports: derived relations read through releases, the relations deciding its views, its touches.
public export
record ReadReport where
  constructor MkReadReport
  releases : List QualName
  viewInputs : List QualName
  touches : List Touch

||| How an update's or delete's old image meets its policy: implied, or filtered by the old image's rows in the
||| statement Lower.Write prints (exactly as RLS's USING hides the rows outside it).
public export
data OldImagePlan : Type where
  OldProved : OldImagePlan
  OldFiltered : (rows : RowPred) -> OldImagePlan

||| An update whose new row may leave the writer's Read view; its read-back is filtered by `readRows`.
public export
record Handoff where
  constructor MkHandoff
  relation : QualName
  setCols : List String
  readRows : RowPred

||| What Lower.Write states and the policy review report lists, per write.
public export
record WritePlan where
  constructor MkWritePlan
  oldImages : List (QualName, OldImagePlan)
  handoffs : List Handoff
  privilegeWrites : List QualName
  cascades : List (QualName, QualName)
  releases : List QualName
  touches : List Touch

export
data WritesWithin : (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  MkWritesWithin : WritesWithin principal path irDigest

export
data NoEscalation : (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  MkNoEscalation : NoEscalation principal path irDigest

export
data CascadeWithin : (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  MkCascadeWithin : CascadeWithin principal path irDigest

export
data ReadBackWithin : (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  MkReadBackWithin : ReadBackWithin principal path irDigest

export
data WriteCountSafe : (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  MkWriteCountSafe : WriteCountSafe principal path irDigest

||| What refuses a program: an access reason, or a construct this slice does not prove yet.
public export
data Refusing : Type where
  ByAccess : AccessReason -> Refusing
  ByNotYet : String -> Refusing
  ||| The principal has no views: the pipeline's bug (an ICE), never the author's.
  ByUnknownPrincipal : DeclPath -> Refusing

public export
data ReadsDecision : (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  ReadsProved : (0 ok : ReadsWithin p path d) -> ReadReport -> ReadsDecision p path d
  ReadsRefused : Refusing -> ReadsDecision p path d

public export
data WritesDecision : (principal : DeclPath) -> (path : DeclPath) -> (0 irDigest : Digest) -> Type where
  WritesProved : (0 within : WritesWithin p path d) -> (0 noEscalation : NoEscalation p path d) ->
                 (0 cascades : CascadeWithin p path d) -> (0 readBacks : ReadBackWithin p path d) ->
                 (0 counts : WriteCountSafe p path d) -> WritePlan -> WritesDecision p path d
  WritesRefused : Refusing -> WritesDecision p path d

-- ---------------------------------------------------------------------------------------------------------------
-- The unrestricted case

||| A relation read in full: a Read policy granting every attribute (each `AllRows`, by Access.Views).
readsWhole : CheckedSchema -> RoleViews -> QualName -> Lookup Refusing
readsWhole cs rv rel = case (policyOf rv rel).read of
  NoAccess => Found (ByAccess (NoReadPolicy rel))
  Granted (MkReadView cols AllRows) => case missingFrom (columnNamesOf cs rel) cols of
    [] => Missing
    _ => Found (ByNotYet "a read of a relation whose Read policy omits attributes")
  Granted (MkReadView _ (RowsWhere _)) => Found (ByNotYet "a restricted policy (a where clause)")

orElse : Lookup Refusing -> Lookup Refusing -> Lookup Refusing
orElse (Found r) _ = Found r
orElse Missing next = next

firstRefusal : (a -> Lookup Refusing) -> List a -> Lookup Refusing
firstRefusal _ [] = Missing
firstRefusal f (x :: xs) = case f x of
  Found r => Found r
  Missing => firstRefusal f xs

readTouches : CheckedSchema -> List QualName -> List Touch
readTouches cs = map (\r => MkTouch r Read (columnNamesOf cs r))

||| The relations a program's relation reads (its atoms, nested results, antijoins and recursion included).
export
relsOf : List SomeRel -> List QualName
relsOf [] = []
relsOf (MkSomeRel _ _ _ r :: rs) = unionInto (relationsRead r) (relsOf rs)

||| Whether any relation of a program calls a function (a set-returning call or a scalar call): its body's reads are
||| not yet known to the access proofs, so no proof is stated for such a program in this slice.
callsAny : List SomeRel -> Bool
callsAny [] = False
callsAny (MkSomeRel _ _ _ r :: rs) = case functionsCalled r of
  [] => callsAny rs
  (_ :: _) => True

noCalls : List SomeRel -> Lookup Refusing
noCalls terms = if callsAny terms then Found (ByNotYet "a function call (its reads are not yet known)") else Missing

||| Proves a read program for a principal, over the relations its IR reads: the proof is indexed by the program's own
||| path and digest, and the principal's views are the catalogue's (`viewsOf`), never a caller's.
export
readsWithin : CheckedSchema -> PolicyViews -> (principal : DeclPath) -> (ir : ReadIR) ->
              ReadsDecision principal (programPath (ReadLogical ir)) (programDigest (ReadLogical ir))
readsWithin cs views principal ir = case viewsOf views principal of
  Missing => ReadsRefused (ByUnknownPrincipal principal)
  Found rv =>
    let rels = relsOf (programTerms (ReadLogical ir)) in
    case orElse (noCalls (programTerms (ReadLogical ir))) (firstRefusal (readsWhole cs rv) rels) of
      Found why => ReadsRefused why
      Missing => ReadsProved MkReadsWithin (MkReadReport [] rels (readTouches cs rels))

||| A write grant of every row.
grantOr : Grant PolicyRows -> QualName -> WriteOp -> Lookup Refusing
grantOr (Granted AllRows) _ _ = Missing
grantOr (Granted (RowsWhere _)) _ _ = Found (ByNotYet "a restricted policy (a where clause)")
grantOr NoAccess rel op = Found (ByAccess (NoWritePolicy rel op))

||| An update grant of every row, old and new, whose attributes include the ones the write assigns.
colsWithin : QualName -> List String -> Grant UpdateView -> Lookup Refusing
colsWithin rel setCols (Granted (MkUpdateView cols AllRows AllRows)) = case missingFrom setCols cols of
  [] => Missing
  (c :: cs) => Found (ByAccess (AttributesOutside rel UpdateAttributes (MkNonEmpty c cs)))
colsWithin _ _ (Granted _) = Found (ByNotYet "a restricted policy (a where clause)")
colsWithin rel _ NoAccess = Found (ByAccess (NoWritePolicy rel WriteUpdate))


||| One change against its operation's policy, the changed relation read in full besides: every row and attribute a
||| change can meet (an existing row a key meets, an old image, a check over unchanged attributes) is the writer's to
||| read, so no outcome of the change depends on what it cannot read.
siteWithin : CheckedSchema -> RoleViews -> WriteSite -> Lookup Refusing
siteWithin cs rv (InsertSite rel) = orElse (grantOr (policyOf rv rel).insert rel WriteInsert) (readsWhole cs rv rel)
siteWithin cs rv (InsertOrSelectSite rel _) = orElse (grantOr (policyOf rv rel).insert rel WriteInsert) (readsWhole cs rv rel)
siteWithin cs rv (PutSite rel _ setCols) =
  orElse (grantOr (policyOf rv rel).insert rel WriteInsert)
         (orElse (colsWithin rel setCols (policyOf rv rel).update) (readsWhole cs rv rel))
siteWithin cs rv (UpdateSite rel setCols _) = orElse (colsWithin rel setCols (policyOf rv rel).update) (readsWhole cs rv rel)
siteWithin cs rv (DeleteSite rel _) = orElse (grantOr (policyOf rv rel).delete rel WriteDelete) (readsWhole cs rv rel)

||| Each delete's cascades: the child's Delete policy (every one `AllRows`).
cascadesOf : CheckedSchema -> RoleViews -> WriteSite -> Lookup Refusing
cascadesOf cs rv (DeleteSite rel _) = firstRefusal one (relationConstraints cs rel)
  where
    inclusionIn : SchemaConstraint -> Bool
    inclusionIn (InclusionIn _ _ _ _) = True
    inclusionIn _ = False
    -- A single hop only in this slice: a child with children of its own would cascade or be kept back further.
    one : SchemaConstraint -> Lookup Refusing
    one (InclusionIn _ child _ CascadeChildren) =
      orElse (grantOr (policyOf rv child).delete child WriteDelete)
        (orElse (readsWhole cs rv child)
          (if any inclusionIn (relationConstraints cs child)
             then Found (ByNotYet "a cascade of more than one hop") else Missing))
    one _ = Missing
cascadesOf _ _ _ = Missing

siteRelation : WriteSite -> QualName
siteRelation (InsertSite r) = r
siteRelation (InsertOrSelectSite r _) = r
siteRelation (PutSite r _ _) = r
siteRelation (UpdateSite r _ _) = r
siteRelation (DeleteSite r _) = r

sitePlan : CheckedSchema -> PolicyViews -> WriteSite -> WritePlan -> WritePlan
sitePlan cs views site plan =
  let rel = siteRelation site
      priv = if memberOf rel (catalogAclRelations views) then unionInto [rel] plan.privilegeWrites
                                                         else plan.privilegeWrites
  in { privilegeWrites := priv, touches $= (touchOf site ++), cascades $= (cascadePairs site ++),
       oldImages $= (oldOf site ++) } plan
  where
    oldOf : WriteSite -> List (QualName, OldImagePlan)
    oldOf (UpdateSite r _ _) = [(r, OldProved)]
    oldOf (PutSite r _ _) = [(r, OldProved)]
    oldOf (DeleteSite r _) = [(r, OldProved)]
    oldOf _ = []
    cascadePairs : WriteSite -> List (QualName, QualName)
    cascadePairs (DeleteSite r _) = concatMap pair (relationConstraints cs r)
      where
        pair : SchemaConstraint -> List (QualName, QualName)
        pair (InclusionIn _ child _ CascadeChildren) = [(r, child)]
        pair _ = []
    cascadePairs _ = []
    touchOf : WriteSite -> List Touch
    touchOf (InsertSite r) = [MkTouch r Insert []]
    touchOf (InsertOrSelectSite r _) = [MkTouch r Insert [], MkTouch r Read (columnNamesOf cs r)]
    touchOf (PutSite r _ set) = [MkTouch r Insert [], MkTouch r Update set]
    touchOf (UpdateSite r set _) = [MkTouch r Update set]
    touchOf (DeleteSite r _) = MkTouch r Delete [] :: map (\(_, child) => MkTouch child Delete []) (cascadePairs (DeleteSite r CountUnused))

||| Proves a write (a call or a load's apply) for a principal from its IR: every relation its inputs, guards and
||| read-backs read, read in full; every change within its operation's policy; every cascade within the child's.
export
writesWithin : CheckedSchema -> PolicyViews -> (principal : DeclPath) -> (ir : WriteIR) ->
               WritesDecision principal (programPath (WriteLogical ir)) (programDigest (WriteLogical ir))
writesWithin cs views principal ir = case viewsOf views principal of
  Missing => WritesRefused (ByUnknownPrincipal principal)
  Found rv => proveWrite rv
  where
    proveWrite : RoleViews -> WritesDecision principal (programPath (WriteLogical ir)) (programDigest (WriteLogical ir))
    proveWrite rv =
      let reads = relsOf (programTerms (WriteLogical ir))
          sites = writeSites ir in
      case orElse (noCalls (programTerms (WriteLogical ir))) (firstRefusal (readsWhole cs rv) reads) of
        Found why => WritesRefused why
        Missing => case firstRefusal (siteWithin cs rv) sites of
          Found why => WritesRefused why
          Missing => case firstRefusal (cascadesOf cs rv) sites of
            Found why => WritesRefused why
            Missing =>
              let plan = foldl (\p, s => sitePlan cs views s p) (MkWritePlan [] [] [] [] [] (readTouches cs reads)) sites
              in case plan.privilegeWrites of
                   -- No escalation is proved here only where no write reaches a relation a policy reads beside its
                   -- own (in this slice every policy is unrestricted, so none does); a privilege write waits.
                   [] => WritesProved MkWritesWithin MkNoEscalation MkCascadeWithin MkReadBackWithin MkWriteCountSafe plan
                   (_ :: _) => WritesRefused (ByNotYet "a write to a relation a policy reads (a privilege write)")
