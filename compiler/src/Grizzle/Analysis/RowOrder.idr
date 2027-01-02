||| Deadlock freedom: the order in which write functions take the row locks no held lock serializes.
|||
||| Architecture section 2.14. A call takes every advisory lock in one statement, before any row lock, in ascending
||| lock id, each id once in its strongest mode (`AxLockStatementOrder`): a call waiting for an advisory lock holds
||| only advisory locks of lower id, so no wait cycle passes through an advisory wait, whatever the ranks and
||| whatever two groups' ids collide. A wait cycle of row locks needs two calls whose row locks conflict and that no
||| held lock serializes (exposed row locks). If the relations of the exposed row locks can be ranked so that each
||| program takes them in strictly ascending rank, and the rows of one relation in one statement in key order,
||| every wait cycle would ascend strictly around itself: none exists. A statement that interleaves the rows of two
||| accesses (a foreign key's check per inserted row) relates their relations both ways; a wait in a secondary
||| unique index is ordered by no group's lock and by no key order but its own.
module Grizzle.Analysis.RowOrder

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.SummaryGraph

%default total

%foreign "scheme:bitwise-and"
prim__band : Integer -> Integer -> Integer

%foreign "scheme:bitwise-ior"
prim__bior : Integer -> Integer -> Integer

%foreign "scheme:bitwise-xor"
prim__bxor : Integer -> Integer -> Integer

%foreign "scheme:bitwise-arithmetic-shift-left"
prim__bshl : Integer -> Int -> Integer

%foreign "scheme:(lambda (x) '())"
prim__rNil : Int -> AnyPtr

%foreign "scheme:(lambda (a r) (cons a r))"
prim__rConsInt : Int -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (a b r) (cons (cons a b) r))"
prim__rConsPairBig : Integer -> Integer -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (p eids r) (cons (cons p eids) r))"
prim__rConsProgEffs : Int -> AnyPtr -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (cid tsIds cg relIdx byP r) (cons (vector cid tsIds cg relIdx byP) r))"
prim__rConsRowCls : Int -> AnyPtr -> Int -> Int -> AnyPtr -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (fc tc be masks r) (cons (vector fc tc be masks) r))"
prim__rConsRowLnk : Int -> Int -> Int -> AnyPtr -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (pos sub relIdx eid unord many r) (cons (vector pos sub relIdx eid unord many) r))"
prim__rConsProgEff : Int -> Int -> Int -> Int -> Int -> Int -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (effs r) (cons effs r))"
prim__rConsProg : AnyPtr -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (p at et aw ew r) (cons (vector p at et aw ew) r))"
prim__rConsProgMask : Int -> Integer -> Integer -> Integer -> Integer -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (ri mk r) (cons (cons ri mk) r))"
prim__rConsRelMask : Int -> Integer -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (progCount maxClassId numRels numEffs rowClassesRaw fastLinksRaw rowProgsRaw progMasks relMasks hasExcl) (let* ((anyTgt (make-vector (fxmax 1 progCount) 0)) (exclTgt (make-vector (fxmax 1 progCount) 0)) (anyW (make-vector (fxmax 1 progCount) 0)) (exclW (make-vector (fxmax 1 progCount) 0)) (relMaskVec (if (fx= hasExcl 1) (make-vector (fxmax 1 numRels) 0) #f)) (subsVec (make-vector (fx+ (fxmax 0 maxClassId) 1) '()))) (let loop ((pm progMasks)) (when (pair? pm) (let* ((v (car pm)) (p (vector-ref v 0))) (when (and (fx>= p 0) (fx< p progCount)) (vector-set! anyTgt p (vector-ref v 1)) (vector-set! exclTgt p (vector-ref v 2)) (vector-set! anyW p (vector-ref v 3)) (vector-set! exclW p (vector-ref v 4)))) (loop (cdr pm)))) (when (fx= hasExcl 1) (let loop ((rm relMasks)) (when (pair? rm) (let* ((pr (car rm)) (ri (car pr))) (when (and (fx>= ri 0) (fx< ri numRels)) (vector-set! relMaskVec ri (cdr pr)))) (loop (cdr rm))))) (let cloop ((cs rowClassesRaw)) (when (pair? cs) (let* ((c (car cs)) (cid (vector-ref c 0)) (tsIds (vector-ref c 1)) (canGlob (vector-ref c 2)) (relIdx (vector-ref c 3)) (byP (vector-ref c 4)) (rMask (if (and (fx= hasExcl 1) (fx= canGlob 1) (fx>= relIdx 0)) (vector-ref relMaskVec relIdx) 0)) (useGlob (not (= rMask 0)))) (if (null? byP) (vector-set! subsVec cid '()) (if (null? (cdr byP)) (let* ((pr (car byP)) (p (car pr)) (at (vector-ref anyTgt p)) (et (vector-ref exclTgt p))) (let tloop ((ts tsIds) (i 0) (as 0) (es 0)) (if (pair? ts) (let ((tid (car ts))) (if (bitwise-bit-set? at tid) (let ((bit (bitwise-arithmetic-shift-left 1 i))) (tloop (cdr ts) (fx+ i 1) (bitwise-ior as bit) (if (bitwise-bit-set? et tid) (bitwise-ior es bit) es))) (tloop (cdr ts) (fx+ i 1) as es))) (let ((aw (if useGlob (bitwise-and (vector-ref anyW p) rMask) 0)) (ew (if useGlob (bitwise-and (vector-ref exclW p) rMask) 0))) (vector-set! subsVec cid (list (vector 0 as es aw ew byP 0 0))))))) (let ((groups '()) (gcnt 0)) (let ploop ((ps byP)) (when (pair? ps) (let* ((pr (car ps)) (p (car pr)) (at (vector-ref anyTgt p)) (et (vector-ref exclTgt p))) (let tloop ((ts tsIds) (i 0) (as 0) (es 0)) (if (pair? ts) (let ((tid (car ts))) (if (bitwise-bit-set? at tid) (let ((bit (bitwise-arithmetic-shift-left 1 i))) (tloop (cdr ts) (fx+ i 1) (bitwise-ior as bit) (if (bitwise-bit-set? et tid) (bitwise-ior es bit) es))) (tloop (cdr ts) (fx+ i 1) as es))) (let ((aw (if useGlob (bitwise-and (vector-ref anyW p) rMask) 0)) (ew (if useGlob (bitwise-and (vector-ref exclW p) rMask) 0))) (let gloop ((gs groups)) (if (pair? gs) (let ((g (car gs))) (if (and (= (vector-ref g 1) as) (= (vector-ref g 2) es) (= (vector-ref g 3) aw) (= (vector-ref g 4) ew)) (vector-set! g 5 (cons pr (vector-ref g 5))) (gloop (cdr gs)))) (begin (set! groups (cons (vector gcnt as es aw ew (list pr) 0 0) groups)) (set! gcnt (fx+ gcnt 1))))))))) (ploop (cdr ps)))) (vector-set! subsVec cid groups))))) (cloop (cdr cs)))) (let () (define (row-ser a b be masks) (let ((aa (vector-ref a 1)) (ae (vector-ref a 2)) (ba (vector-ref b 1)) (be2 (vector-ref b 2))) (let loop ((ms masks)) (if (pair? ms) (let* ((pr (car ms)) (fm (car pr)) (tm (cdr pr))) (if (and (= (bitwise-and aa fm) fm) (= (bitwise-and ba tm) tm) (or (= (bitwise-and ae fm) fm) (= (bitwise-and be2 tm) tm))) #t (loop (cdr ms)))) (let ((aaw (vector-ref a 3)) (aew (vector-ref a 4)) (baw (vector-ref b 3)) (bew (vector-ref b 4))) (if (fx= be 1) (not (= (bitwise-ior (bitwise-and aew baw) (bitwise-and bew aaw)) 0)) (let ((sha (bitwise-xor aaw aew)) (shb (bitwise-xor baw bew))) (not (= (bitwise-ior (bitwise-and aew shb) (bitwise-and bew sha)) 0))))))))) (let lloop ((ls fastLinksRaw)) (when (pair? ls) (let* ((l (car ls)) (fc (vector-ref l 0)) (tc (vector-ref l 1)) (be (vector-ref l 2)) (masks (vector-ref l 3)) (froms (vector-ref subsVec fc)) (tos (vector-ref subsVec tc))) (let floop ((fs froms)) (when (pair? fs) (let ((a (car fs))) (let tloop ((ts tos)) (when (pair? ts) (let ((b (car ts))) (when (or (fx= (vector-ref a 6) 0) (fx= (vector-ref b 7) 0)) (unless (row-ser a b be masks) (vector-set! a 6 1) (vector-set! b 7 1)))) (tloop (cdr ts))))) (floop (cdr fs))))) (lloop (cdr ls)))) (let ((canWait (make-vector (fxmax 1 numEffs) 0)) (canBlock (make-vector (fxmax 1 numEffs) 0))) (let cloop ((cs rowClassesRaw)) (when (pair? cs) (let ((cid (vector-ref (car cs) 0))) (let sloop ((ss (vector-ref subsVec cid))) (when (pair? ss) (let* ((s (car ss)) (w (vector-ref s 6)) (b (vector-ref s 7))) (when (or (fx= w 1) (fx= b 1)) (let ploop ((ps (vector-ref s 5))) (when (pair? ps) (let eloop ((es (cdar ps))) (when (pair? es) (let ((eid (car es))) (when (fx= w 1) (vector-set! canWait eid 1)) (when (fx= b 1) (vector-set! canBlock eid 1))) (eloop (cdr es)))) (ploop (cdr ps)))))) (sloop (cdr ss))))) (cloop (cdr cs)))) (let ((adj (make-vector (fxmax 1 numRels) '())) (adjMask (make-vector (fxmax 1 numRels) 0)) (heldMark (make-vector (fxmax 1 numRels) -1)) (cyclic #f)) (define (add-edge u v) (if (fx= u v) (set! cyclic #t) (let ((mk (vector-ref adjMask u))) (unless (bitwise-bit-set? mk v) (vector-set! adjMask u (bitwise-ior mk (bitwise-arithmetic-shift-left 1 v))) (vector-set! adj u (cons v (vector-ref adj u))))))) (let prloop ((prs rowProgsRaw) (pid 0)) (when (and (not cyclic) (pair? prs)) (let ((heldPrev '())) (let eloop ((es (car prs))) (when (and (not cyclic) (pair? es)) (let* ((e0 (car es)) (eid0 (vector-ref e0 3)) (w0 (vector-ref canWait eid0)) (b0 (vector-ref canBlock eid0))) (if (and (fx= w0 0) (fx= b0 0)) (eloop (cdr es)) (let ((pos (vector-ref e0 0)) (waits (if (fx= w0 1) (list e0) '())) (blocks (if (fx= b0 1) (list e0) '()))) (let gloop ((rest (cdr es))) (if (pair? rest) (let* ((e (car rest)) (eid (vector-ref e 3)) (w (vector-ref canWait eid)) (b (vector-ref canBlock eid))) (if (and (fx= w 0) (fx= b 0)) (gloop (cdr rest)) (if (fx= (vector-ref e 0) pos) (begin (when (fx= w 1) (set! waits (cons e waits))) (when (fx= b 1) (set! blocks (cons e blocks))) (gloop (cdr rest))) (begin (let wl ((ws waits)) (when (and (not cyclic) (pair? ws)) (let* ((we (car ws)) (wrel (vector-ref we 2)) (wsub (vector-ref we 1)) (wmany (vector-ref we 5))) (let hl ((hp heldPrev)) (when (and (not cyclic) (pair? hp)) (add-edge (car hp) wrel) (hl (cdr hp)))) (let bl ((bs blocks)) (when (and (not cyclic) (pair? bs)) (let* ((he (car bs)) (hrel (vector-ref he 2)) (hsub (vector-ref he 1))) (if (fx= hsub wsub) (when (fx= (vector-ref he 4) 1) (set! cyclic #t)) (when (or (fx< hsub wsub) (fx= (vector-ref he 5) 1) (fx= wmany 1)) (add-edge hrel wrel)))) (bl (cdr bs))))) (wl (cdr ws)))) (let bl ((bs blocks)) (when (pair? bs) (let ((r (vector-ref (car bs) 2))) (unless (fx= (vector-ref heldMark r) pid) (vector-set! heldMark r pid) (set! heldPrev (cons r heldPrev)))) (bl (cdr bs)))) (eloop rest))))) (begin (let wl ((ws waits)) (when (and (not cyclic) (pair? ws)) (let* ((we (car ws)) (wrel (vector-ref we 2)) (wsub (vector-ref we 1)) (wmany (vector-ref we 5))) (let hl ((hp heldPrev)) (when (and (not cyclic) (pair? hp)) (add-edge (car hp) wrel) (hl (cdr hp)))) (let bl ((bs blocks)) (when (and (not cyclic) (pair? bs)) (let* ((he (car bs)) (hrel (vector-ref he 2)) (hsub (vector-ref he 1))) (if (fx= hsub wsub) (when (fx= (vector-ref he 4) 1) (set! cyclic #t)) (when (or (fx< hsub wsub) (fx= (vector-ref he 5) 1) (fx= wmany 1)) (add-edge hrel wrel)))) (bl (cdr bs))))) (wl (cdr ws)))))))))))) (prloop (cdr prs) (fx+ pid 1)))) (if cyclic 0 (let ((color (make-vector (fxmax 1 numRels) 0))) (define (dfs u) (vector-set! color u 1) (let loop ((ns (vector-ref adj u))) (if (pair? ns) (let* ((v (car ns)) (cv (vector-ref color v))) (cond ((fx= cv 1) #t) ((fx= cv 0) (if (dfs v) #t (loop (cdr ns)))) (else (loop (cdr ns))))) (begin (vector-set! color u 2) #f)))) (let loop ((s 0)) (if (fx< s numRels) (if (and (fx= (vector-ref color s) 0) (dfs s)) 0 (loop (fx+ s 1))) 1))))))))))"
prim__rowsHoldFast : Int -> Int -> Int -> Int -> AnyPtr -> AnyPtr -> AnyPtr -> AnyPtr -> AnyPtr -> Int -> Int

||| PostgreSQL's row lock modes, and an insert's wait on a concurrent insert or update of the same key.
data RowMode : Type where
  KeyShareRow : RowMode
  ShareRow : RowMode
  NoKeyUpdateRow : RowMode
  UpdateRow : RowMode
  InsertKeyRow : RowMode

data RowLock : Type where
  NoRowLock : RowLock
  TakesRows : RowMode -> RowOrder -> RowLock

rowLockOf : AccessOp -> RowLock
rowLockOf (KeySel _) = NoRowLock
rowLockOf (PredSel _ _) = NoRowLock
rowLockOf (Ins o _) = TakesRows InsertKeyRow o
rowLockOf (KeyUpd o NonKeyColumns _ _) = TakesRows NoKeyUpdateRow o
rowLockOf (KeyUpd o GroupKeyColumns _ _) = TakesRows UpdateRow o
rowLockOf (KeyUpd o (KeyableUniqueColumns _) _ _) = TakesRows UpdateRow o
rowLockOf (KeyUpd o KeyColumns _ _) = TakesRows UpdateRow o
rowLockOf (PredUpd o NonKeyColumns _ _ _) = TakesRows NoKeyUpdateRow o
rowLockOf (PredUpd o GroupKeyColumns _ _ _) = TakesRows UpdateRow o
rowLockOf (PredUpd o (KeyableUniqueColumns _) _ _ _) = TakesRows UpdateRow o
rowLockOf (PredUpd o KeyColumns _ _ _) = TakesRows UpdateRow o
rowLockOf (KeyDel o) = TakesRows UpdateRow o
rowLockOf (PredDel o _) = TakesRows UpdateRow o
rowLockOf (KeyLock o ForKeyShare _) = TakesRows KeyShareRow o
rowLockOf (KeyLock o ForShare _) = TakesRows ShareRow o
rowLockOf (PredLock o ForKeyShare _) = TakesRows KeyShareRow o
rowLockOf (PredLock o ForShare _) = TakesRows ShareRow o

||| PostgreSQL's row lock conflict table (section 13.3.2), with an insert waiting on any uncommitted version of
||| its key (a concurrent insert, update or delete of it).
rowConflict : RowMode -> RowMode -> Bool
rowConflict UpdateRow _ = True
rowConflict _ UpdateRow = True
rowConflict KeyShareRow _ = False
rowConflict _ KeyShareRow = False
rowConflict ShareRow ShareRow = False
rowConflict ShareRow InsertKeyRow = False
rowConflict InsertKeyRow ShareRow = False
rowConflict _ _ = True

rowLockMode : Effect -> Lookup (RowMode, RowOrder)
rowLockMode e = case rowLockOf e.access.op of
  NoRowLock => Missing
  TakesRows m o => Found (m, o)

||| Whether an access waits in a cross-group secondary unique index: an insert entering a secondary unique/exclusion
||| index that does not cover the relation's declared lock group's lead, or an update writing a column of one. Such a
||| wait can cross lock-group keys, so only the relation's own lock serializes it, and its index order is not the
||| order the statement takes rows in.
export
entersSecondaryUnique : AccessOp -> Bool
entersSecondaryUnique (Ins _ WithSecondaryUnique) = True
entersSecondaryUnique (Ins _ (KeyableSecondaryUnique _)) = True
entersSecondaryUnique (KeyUpd _ KeyColumns _ _) = True
entersSecondaryUnique (KeyUpd _ (KeyableUniqueColumns _) _ _) = True
entersSecondaryUnique (PredUpd _ KeyColumns _ _ _) = True
entersSecondaryUnique (PredUpd _ (KeyableUniqueColumns _) _ _ _) = True
entersSecondaryUnique (Ins _ GroupScopedUnique) = False
entersSecondaryUnique (Ins _ KeySlotOnly) = False
entersSecondaryUnique (KeyUpd _ GroupKeyColumns _ _) = False
entersSecondaryUnique (KeyUpd _ NonKeyColumns _ _) = False
entersSecondaryUnique (PredUpd _ GroupKeyColumns _ _ _) = False
entersSecondaryUnique (PredUpd _ NonKeyColumns _ _ _) = False
entersSecondaryUnique (KeySel _) = False
entersSecondaryUnique (PredSel _ _) = False
entersSecondaryUnique (KeyDel _) = False
entersSecondaryUnique (PredDel _ _) = False
entersSecondaryUnique (KeyLock _ _ _) = False
entersSecondaryUnique (PredLock _ _ _) = False

||| If `op` enters only plain-column cross-group secondary unique indexes, return all of their constraint refs.
export
keyableUniqueRefs : AccessOp -> Lookup (NonEmpty ConstraintRef)
keyableUniqueRefs (Ins _ (KeyableSecondaryUnique refs)) = Found refs
keyableUniqueRefs (KeyUpd _ (KeyableUniqueColumns refs) _ _) = Found refs
keyableUniqueRefs (PredUpd _ (KeyableUniqueColumns refs) _ _ _) = Found refs
keyableUniqueRefs _ = Missing

||| Whether an access enters an unkeyable cross-group secondary/overlap unique index (requiring `RelationLock`).
export
entersUnkeyableSecondary : AccessOp -> Bool
entersUnkeyableSecondary (Ins _ WithSecondaryUnique) = True
entersUnkeyableSecondary (KeyUpd _ KeyColumns _ _) = True
entersUnkeyableSecondary (PredUpd _ KeyColumns _ _ _) = True
entersUnkeyableSecondary _ = False

||| Whether an access waits in a secondary unique/exclusion index whose equality columns all include the relation's
||| declared lock group's lead: two calls holding different keys of the declared lock group (or its grain) can never
||| collide in the index, so the declared lock group serializes it, though an unlocked multi-row statement can still
||| deadlock within a single group key because the secondary index order differs from primary-key order.
export
entersGroupScopedUnique : AccessOp -> Bool
entersGroupScopedUnique (Ins _ GroupScopedUnique) = True
entersGroupScopedUnique (KeyUpd _ GroupKeyColumns _ _) = True
entersGroupScopedUnique (PredUpd _ GroupKeyColumns _ _ _) = True
entersGroupScopedUnique _ = False

takesRows : AccessOp -> Bool
takesRows op = case rowLockOf op of
  NoRowLock => False
  TakesRows _ _ => True

rowModeOf : AccessOp -> Lookup RowMode
rowModeOf op = case rowLockOf op of
  NoRowLock => Missing
  TakesRows m _ => Found m

||| An insert waits on its key's index entry (`_bt_check_unique`), whatever lock group its row joins: a group
||| serializes that wait only if its key leads the relation's key (a declared group); a constraint's key group
||| does not (two inserts of one key under two foreign keys take two lock ids and still wait on each other).
keyWaitServes : (insertWait : Bool) -> Serializer -> Bool
keyWaitServes False (ByTargetSets _ _) = False
keyWaitServes False _ = True
keyWaitServes True (ByGroup (Declared _) _ _) = True
keyWaitServes True (ByGroup (ConstraintKey _) _ _) = False
-- a grain is a projection of a group's key, which leads the relation's: two inserts of one key share its grain value
keyWaitServes True (ByGroup (GrainOf _ _) _ _) = True
-- a stored derived relation's key IS its primary key: two inserts of one key share its StoredKey lock
keyWaitServes True (ByGroup (StoredKey _) _ _) = True
keyWaitServes True (ByGroup (UniqueKey _) _ _) = False
keyWaitServes True (ByGroup (UniqueExisting _ _ _) _ _) = False
keyWaitServes True (ByTargetSets _ _) = False
keyWaitServes True (ByRelation _) = True

inserts : RowMode -> Bool
inserts InsertKeyRow = True
inserts _ = False

||| Whether an access writes a tuple version (`xmin` / non-lock-only `xmax`): pure locking reads (`KeyLock`, `PredLock`)
||| set `HEAP_XMAX_IS_LOCKED_ONLY`, so PostgreSQL's `HeapTupleSatisfiesDirty` never makes a cross-group secondary unique
||| (`_bt_check_unique`) or exclusion check wait on them.
export
modifiesTuple : AccessOp -> Bool
modifiesTuple (Ins _ _) = True
modifiesTuple (KeyUpd _ _ _ _) = True
modifiesTuple (PredUpd _ _ _ _ _) = True
modifiesTuple (KeyDel _) = True
modifiesTuple (PredDel _ _) = True
modifiesTuple _ = False

-- The Tier-2 lock targets an access `a` must hold to cover every value of cross-group secondary unique `u` it touches:
-- - `Ins`: `UniqueKey u` (the newly inserted key value);
-- - `KeyUpd`/`PredUpd` touching `u`: BOTH `UniqueKey u` (new value) AND `UniqueExisting u rel g` (old value, plus `Declared g`);
-- - `KeyUpd(NonKeyColumns/GroupKeyColumns/other unique)` / `KeyDel` / `PredDel`: `UniqueExisting u rel g` (old value, plus `Declared g`).
uniqueTargetsFor : Access -> ConstraintRef -> Lookup (List LockTarget)
uniqueTargetsFor a u =
  let newT = mapLookup (\b => GroupAt b.bindGroup b.bindKey) (findFirst (\b => b.bindGroup == UniqueKey u) a.binds)
      existPair = firstFound (\b => case b.bindGroup of
                    UniqueExisting u' _ g =>
                      if u' == u && any (\d => andB (d.bindGroup == Declared g) (d.bindKey == b.bindKey)) a.binds
                        then Found [GroupAt (Declared g) b.bindKey, GroupAt b.bindGroup b.bindKey]
                        else Missing
                    _ => Missing) a.binds
      mutatesU = case a.op of
        KeyUpd _ (KeyableUniqueColumns refs) _ _ => elem u (neToList refs)
        KeyUpd _ KeyColumns _ _ => True
        PredUpd _ (KeyableUniqueColumns refs) _ _ _ => elem u (neToList refs)
        PredUpd _ KeyColumns _ _ _ => True
        _ => False
   in case a.op of
        Ins _ _ => mapLookup (\t => [t]) newT
        KeyUpd _ _ _ _ =>
          if mutatesU
            then case (newT, existPair) of
              (Found nt, Found ep) => Found (nt :: ep)
              _ => Missing
            else existPair
        PredUpd _ _ _ _ _ =>
          if mutatesU
            then case (newT, existPair) of
              (Found nt, Found ep) => Found (nt :: ep)
              _ => Missing
            else existPair
        KeyDel _ => existPair
        PredDel _ _ => existPair
        _ => Missing

export
allUniqueTargetsFor : Access -> List ConstraintRef -> Lookup (List LockTarget)
allUniqueTargetsFor _ [] = Found []
allUniqueTargetsFor a (u :: us) = case (uniqueTargetsFor a u, allUniqueTargetsFor a us) of
  (Found ts, Found more) => Found (ts ++ more)
  _ => Missing

dedupTargets : List LockTarget -> List LockTarget
dedupTargets = go []
  where
    go : List LockTarget -> List LockTarget -> List LockTarget
    go acc [] = reverse acc
    go acc (x :: xs) = if elem x acc then go acc xs else go (x :: acc) xs

||| A directed wait link between two row-locking classes of one relation: a member of `fromClass` (the waiter) can wait
||| on a lock held by a member of `toClass` (the holder), with the serializers that prevent that wait.
|||
||| Cross-group secondary unique/exclusion waits occur when `fromClass` `entersSecondaryUnique` AND `toClass`
||| `modifiesTuple`. For plain-column cross-group unique indexes (`KeyableSecondaryUnique` / `KeyableUniqueColumns`),
||| the wait is serialized EITHER by the whole-relation lock OR by the conjunction of a shared PK-leading lock group
||| (`Declared`/`GrainOf`/`StoredKey`) AND Tier-2 `UniqueKey`/`UniqueExisting` locks covering every unique index `c`
||| enters (locking both old and new values on mutating updates/puts, and existing values on non-key updates/deletes).
||| Every unkeyable secondary/exclusion wait is serialized only by `RelationLock`.
public export
record RowLink where
  constructor MkRowLink
  fromClass : Nat
  toClass : Nat
  rowSerializers : List SerializerAt

rowLinkOf : AccessClass -> AccessClass -> List RowLink
rowLinkOf c d = case (rowModeOf c.sample.op, rowModeOf d.sample.op) of
  (Found mc, Found md) =>
    if andB (entersSecondaryUnique c.sample.op) (modifiesTuple d.sample.op)
      then
        let wholeS = serializerOfLocks c d (RelationLock c.sample.rel) (RelationLock d.sample.rel)
            keyedS = case keyableUniqueRefs c.sample.op of
              Missing => []
              Found refs => case (allUniqueTargetsFor c.sample (neToList refs), allUniqueTargetsFor d.sample (neToList refs)) of
                (Found uc, Found ud) =>
                  let declPairs = concatMap (\s => case s of
                                    ByGroup g kc kd => if keyWaitServes True s then [(GroupAt g kc, GroupAt g kd)] else []
                                    _ => []) (neToList (serializersOf c.sample d.sample)) in
                  concatMap (\(dc, dd) =>
                    serializerOfLockSets c d
                      (MkNonEmpty dc (dedupTargets (filter (/= dc) uc)))
                      (MkNonEmpty dd (dedupTargets (filter (/= dd) ud)))) declPairs
                _ => []
         in [MkRowLink c.classId d.classId (keyedS ++ wholeS)]
      else if not (rowConflict mc md) then []
      else
        let needsDeclared = orB (orB (inserts mc) (inserts md))
                                (orB (orB (entersGroupScopedUnique c.sample.op) (entersGroupScopedUnique d.sample.op))
                                     (orB (entersSecondaryUnique c.sample.op) (entersSecondaryUnique d.sample.op)))
            ss = concatMap (\s => let (fs, ts) = serializerLockSets s in serializerOfLockSets c d fs ts)
                   (filter (keyWaitServes needsDeclared) (neToList (serializersOf c.sample d.sample)))
         in [MkRowLink c.classId d.classId ss]
  _ => []

record TargetOrd where
  constructor MkTargetOrd
  unTargetOrd : LockTarget

Eq TargetOrd where
  MkTargetOrd a == MkTargetOrd b = a == b

Ord TargetOrd where
  compare (MkTargetOrd (GroupAt g1 k1)) (MkTargetOrd (GroupAt g2 k2)) =
    case compare g1 g2 of { EQ => compare k1 k2; o => o }
  compare (MkTargetOrd (GroupAt _ _)) (MkTargetOrd (RelationLock _)) = LT
  compare (MkTargetOrd (RelationLock _)) (MkTargetOrd (GroupAt _ _)) = GT
  compare (MkTargetOrd (RelationLock r1)) (MkTargetOrd (RelationLock r2)) = compare r1 r2

strongerMode : LockMode -> LockMode -> LockMode
strongerMode ExclusiveLock _ = ExclusiveLock
strongerMode _ ExclusiveLock = ExclusiveLock
strongerMode SharedLock SharedLock = SharedLock

record FastRowLink where
  constructor MkFastRowLink
  fromClass : Nat
  toClass : Nat
  bothExcl : Bool
  masks : List (Integer, Integer)

compileRowLink : RowLink -> FastRowLink
compileRowLink l = MkFastRowLink l.fromClass l.toClass (hasKeyedSerializer l.rowSerializers) (map one l.rowSerializers)
  where
    maskOf : NonEmpty (Nat, LockTarget) -> Integer
    maskOf ne = foldl (\acc, (i, _) => prim__bior acc (prim__bshl 1 (cast i))) 0 (neToList ne)
    one : SerializerAt -> (Integer, Integer)
    one s = (maskOf s.fromTargets, maskOf s.toTargets)

record PreppedRowClass where
  constructor MkPreppedRowClass
  cls : AccessClass
  ts : List LockTarget
  canGlobal : Bool
  byProg : List (Nat, List (Nat, Nat)) -- unique program -> list of (pos, sub) effects in this class

prepRowClass : AccessClass -> PreppedRowClass
prepRowClass c =
  let grouped = mapToList (foldl (\m, (p, e) => insertWithMap (++) p [(e.pos, e.sub)] m) emptyMap c.members)
   in MkPreppedRowClass c (targets c) (isAfterLockPoint c.lockable) grouped

||| Every program's effects, the row-locking classes by relation, and the row links between them. O(A) members
||| and a link per pair of conflicting classes of a relation, bounded by the schema's shapes.
export
record RowLockers where
  constructor MkRowLockers
  programs : List EffectSet
  byRel : TotalMap RelRef (List AccessClass)
  rowClasses : List PreppedRowClass
  rowLinks : List RowLink
  fastLinks : List FastRowLink
  progCount : Int
  maxClassId : Int
  numRels : Int
  numEffs : Int
  targetIds : TotalMap TargetOrd Int
  relProgsIdx : List (Int, List Nat)
  rowClassesRaw : AnyPtr
  fastLinksRaw : AnyPtr
  rowProgsRaw : AnyPtr

boolToInt : Bool -> Int
boolToInt True = 1
boolToInt False = 0

||| Whether an access locks several rows in an order the ranking cannot rely on: in scan order, or in a secondary
||| unique index whose order is not the statement's.
unordered : Effect -> Bool
unordered e = case rowLockMode e of
  Found (_, ScanOrder) => True
  Found (_, KeyOrder) => orB (entersSecondaryUnique e.access.op) (entersGroupScopedUnique e.access.op)
  Found (_, OneRow) => False
  Missing => False

||| Whether an access locks several rows (one statement then interleaves them with its other accesses' rows, a
||| foreign key's check per inserted row among them).
manyRows : Effect -> Bool
manyRows e = case rowLockMode e of
  Found (_, OneRow) => False
  Found (_, _) => True
  Missing => False

export
rowLockers : SummaryGraph -> RowLockers
rowLockers g =
  let cs = filter (\c => takesRows c.sample.op) g.classes
      byRel = foldl (\m, c => insertWithMap (++) c.sample.rel [c] m) emptyMap cs
      ls = concatMap (\(_, xs) => [ l | c <- xs, d <- xs, l <- rowLinkOf c d ]) (mapToList byRel)
      prepped = map prepRowClass cs
      fls = map compileRowLink ls
      rowProgs = filter (\es => any (\e => takesRows e.access.op) es.effects) g.effectSets
      maxCid = foldl (\mx, c => max mx (cast c.classId)) (the Int 0) cs
      tIds = fst (foldl (\st, pc => foldl addTgt st pc.ts) (emptyMap, the Int 0) prepped)
      (relIdxMap, numRels) = indexRelKeys 0 emptyMap (mapKeys byRel)
      byRelGlob = foldl (\m, pc =>
                    if pc.canGlobal
                      then
                        let cur = case lookupMap pc.cls.sample.rel m of { Found s => s; Missing => emptyMap }
                            cur' = foldl (\s, (p, _) => insertMap p () s) cur pc.byProg
                         in insertMap pc.cls.sample.rel cur' m
                      else m) emptyMap prepped
      rpsIdx = concatMap (\(r, pm) => case lookupMap r relIdxMap of
                                        Found ri => [(ri, mapKeys pm)]
                                        Missing => []) (mapToList byRelGlob)
      (effMap, numEffs) = foldl addProgEffs (emptyMap, the Int 0) rowProgs
      rcRaw = foldl (\acc, pc =>
                let tsRaw = foldr (\t, r => case lookupMap (MkTargetOrd t) tIds of
                                              Found tid => prim__rConsInt tid r
                                              Missing => r) (prim__rNil 0) pc.ts
                    rIdx = case lookupMap pc.cls.sample.rel relIdxMap of { Found i => i; Missing => -1 }
                    byPRaw = foldl (\r, (p, effs) =>
                               let eids = foldl (\er, (pos, sub) => case lookupMap (p, pos, sub) effMap of
                                                    Found eid => prim__rConsInt eid er
                                                    Missing => er) (prim__rNil 0) effs
                                in prim__rConsProgEffs (cast p) eids r) (prim__rNil 0) pc.byProg
                 in prim__rConsRowCls (cast pc.cls.classId) tsRaw (boolToInt pc.canGlobal) rIdx byPRaw acc) (prim__rNil 0) prepped
      flRaw = foldl (\acc, fl =>
                let msRaw = foldl (\r, (fm, tm) => prim__rConsPairBig fm tm r) (prim__rNil 0) fl.masks
                 in prim__rConsRowLnk (cast fl.fromClass) (cast fl.toClass) (boolToInt fl.bothExcl) msRaw acc) (prim__rNil 0) fls
      rpRaw = foldl (\acc, es =>
                let esRaw = foldr (\e, r =>
                              if takesRows e.access.op
                                then case (lookupMap e.access.rel relIdxMap, lookupMap (es.program, e.pos, e.sub) effMap) of
                                       (Found ri, Found eid) =>
                                         prim__rConsProgEff (cast e.pos) (cast e.sub) ri eid (boolToInt (unordered e)) (boolToInt (manyRows e)) r
                                       _ => r
                                else r) (prim__rNil 0) es.effects
                 in prim__rConsProg esRaw acc) (prim__rNil 0) rowProgs
   in MkRowLockers rowProgs byRel prepped ls fls (cast g.programCount) maxCid numRels numEffs tIds rpsIdx rcRaw flRaw rpRaw
  where
    addTgt : (TotalMap TargetOrd Int, Int) -> LockTarget -> (TotalMap TargetOrd Int, Int)
    addTgt st@(m, next) t =
      let k = MkTargetOrd t in
      case lookupMap k m of
        Found _ => st
        Missing => (insertMap k next m, next + 1)

    indexRelKeys : Int -> TotalMap RelRef Int -> List RelRef -> (TotalMap RelRef Int, Int)
    indexRelKeys idx m [] = (m, idx)
    indexRelKeys idx m (r :: rs) = indexRelKeys (idx + 1) (insertMap r idx m) rs

    addProgEffs : (TotalMap (Nat, Nat, Nat) Int, Int) -> EffectSet -> (TotalMap (Nat, Nat, Nat) Int, Int)
    addProgEffs st es = foldl (\acc@(m, next), e =>
      if takesRows e.access.op
        then let k = (es.program, e.pos, e.sub) in
             case lookupMap k m of
               Found _ => acc
               Missing => (insertMap k next m, next + 1)
        else acc) st es.effects

||| Every row link.
export
rowLinksOf : RowLockers -> List RowLink
rowLinksOf rl = rl.rowLinks

||| The row-locking classes of one relation.
export
lockersOf : RowLockers -> RelRef -> List AccessClass
lockersOf rl r = entriesAt r rl.byRel

||| How many relations have a row-locking access (the bound on serializing rounds).
export
lockedRelationCount : RowLockers -> Nat
lockedRelationCount rl = length (mapToList rl.byRel)

||| The exposed row-lock roles under held locks, grouped by program then (statement, index in statement):
||| - `canWait`: accesses that can block waiting on some unserialized conflicting holder;
||| - `canBlock`: accesses that some unserialized conflicting waiter can block on while held.
record ExposedSets where
  constructor MkExposedSets
  canWait : TotalMap Nat (TotalMap (Nat, Nat) ())
  canBlock : TotalMap Nat (TotalMap (Nat, Nat) ())

record SubMask where
  constructor MkSubMask
  smAnySt : Integer
  smExclSt : Integer
  smAnyW : Integer
  smExclW : Integer

Eq SubMask where
  a == b = a.smAnySt == b.smAnySt && a.smExclSt == b.smExclSt && a.smAnyW == b.smAnyW && a.smExclW == b.smExclW

Ord SubMask where
  compare a b =
    case compare a.smAnySt b.smAnySt of
      EQ => case compare a.smExclSt b.smExclSt of
        EQ => case compare a.smAnyW b.smAnyW of
          EQ => compare a.smExclW b.smExclW
          o => o
        o => o
      o => o

record RowSub where
  constructor MkRowSub
  subIdx : Int
  anySt : Integer
  exclSt : Integer
  anyW : Integer
  exclW : Integer
  progs : List (Nat, List (Nat, Nat))

statusMasksFor : TotalMap TargetOrd LockMode -> List LockTarget -> (Integer, Integer)
statusMasksFor pm ts = go 0 0 0 ts
  where
    go : Int -> Integer -> Integer -> List LockTarget -> (Integer, Integer)
    go _ aw ew [] = (aw, ew)
    go i aw ew (t :: rest) = case lookupMap (MkTargetOrd t) pm of
      Missing => go (i + 1) aw ew rest
      Found SharedLock => go (i + 1) (prim__bior aw (prim__bshl 1 i)) ew rest
      Found ExclusiveLock =>
        let bit = prim__bshl 1 i
         in go (i + 1) (prim__bior aw bit) (prim__bior ew bit) rest

exposedSets : RowLockers -> Holdings -> ExposedSets
exposedSets rl h =
  let entries = mapToList h.held
      exclRels = foldl (\m, (_, xs) =>
                   foldl (\acc, x => case (x.heldMode, x.target) of
                     (ExclusiveLock, RelationLock r) => insertMap r () acc
                     _ => acc) m xs) emptyMap entries
      hasExcl = mapSize exclRels > 0
      relBit = fst (foldl (\(m, b), (r, _) => (insertMap r (prim__bshl 1 b) m, b + 1)) (emptyMap, the Int 0) (mapToList exclRels))
      (heldByProg, wholeMasks) = foldl (addProg hasExcl relBit) (emptyMap, emptyMap) entries
      relMasks = if not hasExcl then emptyMap
                 else foldl (\m, pc =>
                        if pc.canGlobal
                          then
                            let mk = foldl (\acc, (p, _) => case lookupMap p wholeMasks of
                                       Found (_, ew) => prim__bior acc ew
                                       Missing => acc) (the Integer 0) pc.byProg
                             in if mk == 0 then m else insertWithMap prim__bior pc.cls.sample.rel mk m
                          else m) emptyMap rl.rowClasses
      subs = foldl (\m, pc => insertMap pc.cls.classId (subStatuses heldByProg wholeMasks relMasks pc) m) emptyMap rl.rowClasses
      (waitSubs, blockSubs) = foldl (markLink subs) (emptyMap, emptyMap) rl.fastLinks
   in MkExposedSets (expandMarked subs waitSubs) (expandMarked subs blockSubs)
  where
    addProg : Bool -> TotalMap RelRef Integer
           -> (TotalMap Nat (TotalMap TargetOrd LockMode), TotalMap Nat (Integer, Integer))
           -> (Nat, List Held)
           -> (TotalMap Nat (TotalMap TargetOrd LockMode), TotalMap Nat (Integer, Integer))
    addProg hasExcl relBit (hm, wm) (p, xs) =
      let (pm, anyW, exclW) = foldl (\(m, aw, ew), x =>
            let m' = insertWithMap strongerMode (MkTargetOrd x.target) x.heldMode m
             in case (hasExcl, x.target) of
                  (True, RelationLock r) => case lookupMap r relBit of
                    Found bit =>
                      let aw' = prim__bior aw bit
                          ew' = case x.heldMode of { ExclusiveLock => prim__bior ew bit; SharedLock => ew }
                       in (m', aw', ew')
                    Missing => (m', aw, ew)
                  _ => (m', aw, ew)) (emptyMap, the Integer 0, the Integer 0) xs
          wm' = if anyW == 0 then wm else insertMap p (anyW, exclW) wm
       in (insertMap p pm hm, wm')

    numberSubs : Int -> List (SubMask, List (Nat, List (Nat, Nat))) -> List RowSub
    numberSubs _ [] = []
    numberSubs i ((MkSubMask as es aw ew, ps) :: rest) = MkRowSub i as es aw ew ps :: numberSubs (i + 1) rest

    subStatuses : TotalMap Nat (TotalMap TargetOrd LockMode) -> TotalMap Nat (Integer, Integer) -> TotalMap RelRef Integer -> PreppedRowClass -> List RowSub
    subStatuses heldByProg wholeMasks relMasks pc =
      let rMask = case lookupMap pc.cls.sample.rel relMasks of { Found mk => mk; Missing => 0 }
          useGlobal = andB pc.canGlobal (rMask /= 0)
       in numberSubs 0 (mapToList (foldl (addOne useGlobal rMask) emptyMap pc.byProg))
      where
        addOne : Bool -> Integer -> TotalMap SubMask (List (Nat, List (Nat, Nat))) -> (Nat, List (Nat, Nat)) -> TotalMap SubMask (List (Nat, List (Nat, Nat)))
        addOne useGlobal rMask m pe@(p, _) =
          let (as, es) = case lookupMap p heldByProg of
                           Found pm => statusMasksFor pm pc.ts
                           Missing => (0, 0)
              (aw, ew) = if useGlobal
                           then case lookupMap p wholeMasks of
                             Found (a, e) => (prim__band a rMask, prim__band e rMask)
                             Missing => (0, 0)
                           else (0, 0)
           in insertWithMap (++) (MkSubMask as es aw ew) [pe] m

    rowSer : FastRowLink -> RowSub -> RowSub -> Bool
    rowSer l a b =
      if any (\(fm, tm) =>
           prim__band a.anySt fm == fm
           && prim__band b.anySt tm == tm
           && (prim__band a.exclSt fm == fm || prim__band b.exclSt tm == tm)) l.masks
        then True
        else if l.bothExcl
          then (prim__bior (prim__band a.exclW b.anyW) (prim__band b.exclW a.anyW)) /= 0
          else
            let shA = prim__bxor a.anyW a.exclW
                shB = prim__bxor b.anyW b.exclW
             in (prim__bior (prim__band a.exclW shB) (prim__band b.exclW shA)) /= 0

    markLink : TotalMap Nat (List RowSub) -> (TotalMap Int (), TotalMap Int ()) -> FastRowLink -> (TotalMap Int (), TotalMap Int ())
    markLink subs (ws, bs) l =
      let froms = entriesAt l.fromClass subs
          tos = entriesAt l.toClass subs
          fc : Int = cast l.fromClass * 65536
          tc : Int = cast l.toClass * 65536
          ws' = foldl (\acc, a =>
                  let k = fc + a.subIdx
                   in if memberMap k acc then acc
                      else if any (\b => not (rowSer l a b)) tos then insertMap k () acc else acc) ws froms
          bs' = foldl (\acc, b =>
                  let k = tc + b.subIdx
                   in if memberMap k acc then acc
                      else if any (\a => not (rowSer l a b)) froms then insertMap k () acc else acc) bs tos
       in (ws', bs')

    expandMarked : TotalMap Nat (List RowSub) -> TotalMap Int () -> TotalMap Nat (TotalMap (Nat, Nat) ())
    expandMarked subs marked =
      let byCls = foldl (\m, (k, _) => insertWithMap (++) (cast {to = Nat} (k `div` 65536)) [k `mod` 65536] m) emptyMap (mapToList marked)
       in foldl (\acc, (cid, sidxs) =>
            let wanted = foldl (\s, x => insertMap x () s) emptyMap sidxs
             in foldl (\acc1, sub =>
                  if memberMap sub.subIdx wanted
                    then foldl (\acc2, (p, effs) =>
                           let cur = case lookupMap p acc2 of { Found pm => pm; Missing => emptyMap }
                               cur' = foldl (\pm, e => insertMap e () pm) cur effs
                            in insertMap p cur' acc2) acc1 sub.progs
                    else acc1) acc (entriesAt cid subs)) emptyMap (mapToList byCls)

||| The directed precedence edges one program requires: `(h.rel, w.rel)` for every holder `h` (`canBlock`) that can be
||| held when a waiter `w` (`canWait`) blocks — either `h` is in an earlier statement, or in the same statement before
||| `w` (or in either order when either locks many rows), or `h == w` and `unordered h` (self-loop).
precedenceForProgram : ExposedSets -> EffectSet -> List (RelRef, RelRef)
precedenceForProgram sets es =
  case (lookupMap es.program sets.canWait, lookupMap es.program sets.canBlock) of
    (Missing, Missing) => []
    (mw, mb) =>
      let wMap = case mw of { Found m => m; Missing => emptyMap }
          bMap = case mb of { Found m => m; Missing => emptyMap }
          tagged = map (\e => (e, memberMap (e.pos, e.sub) wMap, memberMap (e.pos, e.sub) bMap)) es.effects
          relevant = filter (\(_, w, b) => orB w b) tagged
       in walk emptyMap (groupByPos relevant)
  where
    groupByPos : List (Effect, Bool, Bool) -> List (List (Effect, Bool, Bool))
    groupByPos [] = []
    groupByPos (x :: xs) = go (fst x).pos [x] xs
      where
        go : Nat -> List (Effect, Bool, Bool) -> List (Effect, Bool, Bool) -> List (List (Effect, Bool, Bool))
        go _ acc [] = [reverse acc]
        go p acc (y :: ys) =
          if (fst y).pos == p
            then go p (y :: acc) ys
            else reverse acc :: go (fst y).pos [y] ys

    stmtEdges : List RelRef -> List (Effect, Bool, Bool) -> List (RelRef, RelRef)
    stmtEdges heldPrev grp =
      let waits = filter (\(_, w, _) => w) grp
          blocks = filter (\(_, _, b) => b) grp
          fromPrev = [ (r, w.access.rel) | (w, _, _) <- waits, r <- heldPrev ]
          within = concatMap (\(w, _, _) =>
                     concatMap (\(h, _, _) =>
                       if h.sub == w.sub
                         then if unordered h then [(h.access.rel, h.access.rel)] else []
                         else if orB (h.sub < w.sub) (orB (manyRows h) (manyRows w))
                                then [(h.access.rel, w.access.rel)]
                                else []) blocks) waits
       in fromPrev ++ within

    walk : TotalMap RelRef () -> List (List (Effect, Bool, Bool)) -> List (RelRef, RelRef)
    walk _ [] = []
    walk held (grp :: rest) =
      let edges = stmtEdges (mapKeys held) grp
          held' = foldl (\m, (e, _, b) => if b then insertMap e.access.rel () m else m) held grp
       in edges ++ walk held' rest

precedenceFrom : RowLockers -> ExposedSets -> List (RelRef, RelRef)
precedenceFrom rl sets = concatMap (precedenceForProgram sets) rl.programs

||| The relation order every program's exposed row locks need, under the held locks.
export
precedence : RowLockers -> Holdings -> List (RelRef, RelRef)
precedence rl h = precedenceFrom rl (exposedSets rl h)

||| The relations of a cyclic component of the precedence graph, if any.
export
precedenceCycle : List (RelRef, RelRef) -> Lookup (NonEmpty RelRef)
precedenceCycle edges =
  let g = graphFromEdges [] edges
   in firstFound cyclic (scc g)
  where
    cyclic : Component RelRef -> Lookup (NonEmpty RelRef)
    cyclic (CyclicComponent ne) = Found ne
    cyclic (Acyclic _) = Missing

||| The relations of the exposed row locks ranked by a topological order of the precedence graph, or none where
||| the precedence graph has a cycle (no order ranks it).
public export
data RowRanking : Type where
  RanksRows : (ranks : List RelRef) -> RowRanking
  RowsCycle : RowRanking

export
rowRanksOf : List (RelRef, RelRef) -> RowRanking
rowRanksOf edges = case topoSort (graphFromEdges [] edges) of
  Ordered rs => RanksRows rs
  Cyclic _ => RowsCycle

||| Whether the precedence graph ranks.
export
ranks : RowRanking -> Bool
ranks (RanksRows _) = True
ranks RowsCycle = False

||| Fast acyclicity check equivalent to `ranks (rowRanksOf (precedence rl h))`, operating over precomputed dense
||| vectors without allocating intermediate `TotalMap`s.
export
rowsHoldFast : RowLockers -> Holdings -> Bool
rowsHoldFast rl h =
  let entries = mapToList h.held
      exclRels = foldl (\m, (_, xs) =>
                   foldl (\acc, x => case (x.heldMode, x.target) of
                     (ExclusiveLock, RelationLock r) => insertMap r () acc
                     _ => acc) m xs) emptyMap entries
      hasExcl = mapSize exclRels > 0
      relBit = if not hasExcl then emptyMap
               else fst (foldl (\(m, b), (r, _) => (insertMap r (prim__bshl 1 b) m, b + 1)) (emptyMap, the Int 0) (mapToList exclRels))
      (progMasks, exclWByProg) = foldl (packProg hasExcl relBit) (prim__rNil 0, emptyMap) entries
      relMasks = if not hasExcl then prim__rNil 0
                 else foldl (\acc, (rIdx, ps) =>
                        let mk = foldl (\a, p => case lookupMap p exclWByProg of
                                   Found ew => prim__bior a ew
                                   Missing => a) (the Integer 0) ps
                         in if mk == 0 then acc else prim__rConsRelMask rIdx mk acc) (prim__rNil 0) rl.relProgsIdx
   in prim__rowsHoldFast rl.progCount rl.maxClassId rl.numRels rl.numEffs rl.rowClassesRaw rl.fastLinksRaw rl.rowProgsRaw progMasks relMasks (boolToInt hasExcl) == 1
  where
    packProg : Bool -> TotalMap RelRef Integer -> (AnyPtr, TotalMap Nat Integer) -> (Nat, List Held) -> (AnyPtr, TotalMap Nat Integer)
    packProg hasExcl relBit (pmAcc, ewMap) (p, xs) =
      let (at, et, aw, ew) = foldl (\(aT, eT, aW, eW), x =>
            let (aT', eT') = case lookupMap (MkTargetOrd x.target) rl.targetIds of
                               Found tid =>
                                 let bit = prim__bshl 1 tid
                                  in (prim__bior aT bit, case x.heldMode of { ExclusiveLock => prim__bior eT bit; SharedLock => eT })
                               Missing => (aT, eT)
                (aW', eW') = case (hasExcl, x.target) of
                               (True, RelationLock r) => case lookupMap r relBit of
                                 Found bit =>
                                   (prim__bior aW bit, case x.heldMode of { ExclusiveLock => prim__bior eW bit; SharedLock => eW })
                                 Missing => (aW, eW)
                               _ => (aW, eW)
             in (aT', eT', aW', eW')) (the Integer 0, the Integer 0, the Integer 0, the Integer 0) xs
          pmAcc' = if at == 0 && aw == 0 then pmAcc else prim__rConsProgMask (cast p) at et aw ew pmAcc
          ewMap' = if ew == 0 then ewMap else insertMap p ew ewMap
       in (pmAcc', ewMap')

