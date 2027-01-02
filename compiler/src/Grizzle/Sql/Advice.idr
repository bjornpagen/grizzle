module Grizzle.Sql.Advice

import Data.List
import Data.List1
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Name
import Grizzle.Sql.Ast

%default total

-- pg_plan_advice's text, as data (PostgreSQL 19.0 contrib/pg_plan_advice, pgpa_parser.y and pgpa_scanner.l). grizzle
-- emits only what its plans decide: one target per decomposable item, with `#occurrence` when a pulled-up barrierless
-- import repeats an alias (e.g. `g__0#2`) in one query block, no partitions (no `/partition`), a subplan's name only
-- where the target sits in one. The advice and the SQL are two projections of one plan (Plan.Project), and the advice
-- is part of the statement's content address.

||| Where a target sits: the outermost query, the named subplan (a fenced sub-problem: a MATERIALIZED CTE or a LATERAL
||| subquery under OFFSET 0, or a barrier view's first body subplan), or PostgreSQL's `n`th duplicate (`n >= 1`) of a
||| subplan name (`<plan>_<n>`, as `choose_plan_name` names a barrier view's second and later expansions in one statement).
public export
data PlanOf = Outermost | Subplan SqlIdent | SubplanNth SqlIdent Bits32

export
Eq PlanOf where
  Outermost == Outermost = True
  Subplan a == Subplan b = a == b
  SubplanNth a i == SubplanNth b j = a == b && i == j
  _ == _ = False

export
Ord PlanOf where
  compare Outermost Outermost = EQ
  compare Outermost _ = LT
  compare _ Outermost = GT
  compare (Subplan a) (Subplan b) = compare a b
  compare (Subplan _) (SubplanNth _ _) = LT
  compare (SubplanNth _ _) (Subplan _) = GT
  compare (SubplanNth a i) (SubplanNth b j) = case compare a b of
    EQ => compare i j
    o => o

||| An advice target: a relation's alias, optional occurrence number (`1` for `MkAdviceTarget`, `> 1` for
||| `MkAdviceTargetOcc` when pulled-up barrierless imports share alias `g__0` in one query block), and its plan.
public export
data AdviceTarget : Type where
  MkAdviceTarget : (alias : SqlIdent) -> (planOf : PlanOf) -> AdviceTarget
  MkAdviceTargetOcc : (alias : SqlIdent) -> (occ : Bits32) -> (planOf : PlanOf) -> AdviceTarget

public export
targetAlias : AdviceTarget -> SqlIdent
targetAlias (MkAdviceTarget a _) = a
targetAlias (MkAdviceTargetOcc a _ _) = a

public export
targetOcc : AdviceTarget -> Bits32
targetOcc (MkAdviceTarget _ _) = 1
targetOcc (MkAdviceTargetOcc _ n _) = if n <= 1 then 1 else n

public export
targetPlan : AdviceTarget -> PlanOf
targetPlan (MkAdviceTarget _ p) = p
targetPlan (MkAdviceTargetOcc _ _ p) = p

public export
mkAdviceTargetOcc : SqlIdent -> Bits32 -> PlanOf -> AdviceTarget
mkAdviceTargetOcc a n p = if n <= 1 then MkAdviceTarget a p else MkAdviceTargetOcc a n p

export
Eq AdviceTarget where
  x == y = targetAlias x == targetAlias y && targetOcc x == targetOcc y && targetPlan x == targetPlan y

export
Ord AdviceTarget where
  compare x y = case compare (targetAlias x) (targetAlias y) of
    EQ => case compare (targetOcc x) (targetOcc y) of
      EQ => compare (targetPlan x) (targetPlan y)
      o => o
    o => o

||| A JOIN_ORDER member: a relation, a fixed inner sub-join `( )`, or an unordered one `{ }` (whose members are
||| relations only: curly lists hold no sublists in pgpa_parser.y).
public export
data JoinOrderItem = OrderRel AdviceTarget | OrderFixed (List1 JoinOrderItem) | OrderFree (List1 AdviceTarget)

||| A join's inner side: one relation, or the set of relations of a bushy inner sub-join.
public export
data InnerSide = InnerRel AdviceTarget | InnerSet (List1 AdviceTarget)

public export
data JoinMethodTag
  = HashJoinTag | NestedLoopPlainTag | NestedLoopMaterializeTag | NestedLoopMemoizeTag | MergeJoinPlainTag
  | MergeJoinMaterializeTag

||| One advice item. FOREIGN_JOIN, PARTITIONWISE, GATHER, GATHER_MERGE and DO_NOT_SCAN have no
||| constructor: grizzle's plans never choose them.
public export
data AdviceItem
  = JoinOrder (List1 JoinOrderItem)
  | JoinMethodItem JoinMethodTag InnerSide
  | IndexScanItem AdviceTarget QualIdent
  | IndexOnlyScanItem AdviceTarget QualIdent
  | BitmapHeapScanItem AdviceTarget
  | SeqScanItem AdviceTarget
  | TidScanItem AdviceTarget
  | SemijoinUniqueItem InnerSide
  | SemijoinNonUniqueItem InnerSide
  | NoGatherItem AdviceTarget

||| A statement's whole advice, items in the order its plan states them. The empty list is "plans no choice".
public export
record Advice where
  constructor MkAdvice
  items : List AdviceItem

export
noAdvice : Advice
noAdvice = MkAdvice []

||| The plan-advice mode an installation's plans were made under: pg_plan_advice off (plans as PostgreSQL makes
||| them, the verifier checking each; the server loads no pg_plan_advice, as PlanetScale's does not yet) or on (each
||| statement's advice set, the server loading it).
public export
data AdviceMode = AdviceOff | AdviceOn

export
Eq AdviceMode where
  AdviceOff == AdviceOff = True
  AdviceOn == AdviceOn = True
  _ == _ = False

||| A plan-advice mode's canonical text spelling ("off" or "on"), shared by content hashes and snapshots.
public export
adviceModeText : AdviceMode -> String
adviceModeText AdviceOff = "off"
adviceModeText AdviceOn = "on"

------------------------------------------------------------------------------------------------------------------------
-- Re-rooting: a statement planned as a subplan of another

-- An outermost advice target re-rooted under plan `p`. A target under another plan keeps it: PostgreSQL's plan
-- names are unique in the whole statement, never nested (pgpa_identifier.c, `alias@plan_name`).
rerootTarget : PlanOf -> AdviceTarget -> AdviceTarget
rerootTarget p (MkAdviceTarget a Outermost) = MkAdviceTarget a p
rerootTarget p (MkAdviceTargetOcc a n Outermost) = mkAdviceTargetOcc a n p
rerootTarget _ t = t

rerootSide : PlanOf -> InnerSide -> InnerSide
rerootSide p (InnerRel t) = InnerRel (rerootTarget p t)
rerootSide p (InnerSet ts) = InnerSet (map (rerootTarget p) ts)

mutual
  rerootOrder : PlanOf -> JoinOrderItem -> JoinOrderItem
  rerootOrder p (OrderRel t) = OrderRel (rerootTarget p t)
  rerootOrder p (OrderFixed (x ::: xs)) = OrderFixed (rerootOrder p x ::: rerootOrders p xs)
  rerootOrder p (OrderFree ts) = OrderFree (map (rerootTarget p) ts)

  rerootOrders : PlanOf -> List JoinOrderItem -> List JoinOrderItem
  rerootOrders _ [] = []
  rerootOrders p (x :: xs) = rerootOrder p x :: rerootOrders p xs

||| An advice item of a statement re-rooted under plan `p`.
export
rerootItemPlan : PlanOf -> AdviceItem -> AdviceItem
rerootItemPlan p (JoinOrder (x ::: xs)) = JoinOrder (rerootOrder p x ::: rerootOrders p xs)
rerootItemPlan p (JoinMethodItem m s) = JoinMethodItem m (rerootSide p s)
rerootItemPlan p (IndexScanItem t q) = IndexScanItem (rerootTarget p t) q
rerootItemPlan p (IndexOnlyScanItem t q) = IndexOnlyScanItem (rerootTarget p t) q
rerootItemPlan p (BitmapHeapScanItem t) = BitmapHeapScanItem (rerootTarget p t)
rerootItemPlan p (SeqScanItem t) = SeqScanItem (rerootTarget p t)
rerootItemPlan p (TidScanItem t) = TidScanItem (rerootTarget p t)
rerootItemPlan p (SemijoinUniqueItem s) = SemijoinUniqueItem (rerootSide p s)
rerootItemPlan p (SemijoinNonUniqueItem s) = SemijoinNonUniqueItem (rerootSide p s)
rerootItemPlan p (NoGatherItem t) = NoGatherItem (rerootTarget p t)

||| An advice item of a statement re-rooted under plan name `p`, where that statement is planned as subplan `p`.
export
rerootItem : SqlIdent -> AdviceItem -> AdviceItem
rerootItem p = rerootItemPlan (Subplan p)

||| A statement's advice where a statement wrapping it reads it as the fenced subquery (or WITH entry) `w`, which
||| PostgreSQL plans as the subplan named `w`: its outermost items under `w`, and `w`'s own scan in the wrapping
||| statement, which reads no other relation. A statement stating no advice states none wrapped (`''` plans no choice).
export
wrappedIn : SqlIdent -> Advice -> Advice
wrappedIn _ (MkAdvice []) = MkAdvice []
wrappedIn w (MkAdvice is) = MkAdvice (map (rerootItem w) is ++ [NoGatherItem (MkAdviceTarget w Outermost)])

------------------------------------------------------------------------------------------------------------------------
-- Printing

-- Identifiers print as Sql.Print prints them (bare or double-quoted); pg_plan_advice's scanner reads the same
-- spellings (pgpa_scanner.l takes SQL identifiers, quoted or not).
quoteIdent : SqlIdent -> String
quoteIdent i = case identQuoting i of
  Bare => identText i
  Quoted => "\"" ++ pack (concatMap (\c => if c == '"' then ['"', '"'] else [c]) (unpack (identText i))) ++ "\""

quoteIdentSuffixed : SqlIdent -> Bits32 -> String
quoteIdentSuffixed i n =
  let suffix = "_" ++ show n in
  case identQuoting i of
    Bare => identText i ++ suffix
    Quoted => "\"" ++ pack (concatMap (\c => if c == '"' then ['"', '"'] else [c]) (unpack (identText i))) ++ suffix ++ "\""

printTargetHead : AdviceTarget -> String
printTargetHead t =
  let occ = targetOcc t in
  if occ > 1 then quoteIdent (targetAlias t) ++ "#" ++ show occ else quoteIdent (targetAlias t)

printTarget : AdviceTarget -> String
printTarget t = case targetPlan t of
  Outermost => printTargetHead t
  Subplan p => printTargetHead t ++ "@" ++ quoteIdent p
  SubplanNth p n => printTargetHead t ++ "@" ++ quoteIdentSuffixed p n

printQual : QualIdent -> String
printQual (MkQualIdent s n) = quoteIdent s ++ "." ++ quoteIdent n

spaced : List String -> String
spaced = joinBy " "

mutual
  printOrderItem : JoinOrderItem -> String
  printOrderItem (OrderRel t) = printTarget t
  printOrderItem (OrderFixed (x ::: xs)) = "(" ++ spaced (printOrderItem x :: printOrderItems xs) ++ ")"
  printOrderItem (OrderFree ts) = "{" ++ spaced (map printTarget (forget ts)) ++ "}"

  printOrderItems : List JoinOrderItem -> List String
  printOrderItems [] = []
  printOrderItems (x :: xs) = printOrderItem x :: printOrderItems xs

printInner : InnerSide -> String
printInner (InnerRel t) = printTarget t
printInner (InnerSet ts) = "(" ++ spaced (map printTarget (forget ts)) ++ ")"

export
methodTagName : JoinMethodTag -> String
methodTagName HashJoinTag = "HASH_JOIN"
methodTagName NestedLoopPlainTag = "NESTED_LOOP_PLAIN"
methodTagName NestedLoopMaterializeTag = "NESTED_LOOP_MATERIALIZE"
methodTagName NestedLoopMemoizeTag = "NESTED_LOOP_MEMOIZE"
methodTagName MergeJoinPlainTag = "MERGE_JOIN_PLAIN"
methodTagName MergeJoinMaterializeTag = "MERGE_JOIN_MATERIALIZE"

export
printItem : AdviceItem -> String
printItem (JoinOrder (x ::: xs)) = "JOIN_ORDER(" ++ spaced (printOrderItem x :: printOrderItems xs) ++ ")"
printItem (JoinMethodItem m s) = methodTagName m ++ "(" ++ printInner s ++ ")"
printItem (IndexScanItem t i) = "INDEX_SCAN(" ++ printTarget t ++ " " ++ printQual i ++ ")"
printItem (IndexOnlyScanItem t i) = "INDEX_ONLY_SCAN(" ++ printTarget t ++ " " ++ printQual i ++ ")"
printItem (BitmapHeapScanItem t) = "BITMAP_HEAP_SCAN(" ++ printTarget t ++ ")"
printItem (SeqScanItem t) = "SEQ_SCAN(" ++ printTarget t ++ ")"
printItem (TidScanItem t) = "TID_SCAN(" ++ printTarget t ++ ")"
printItem (SemijoinUniqueItem s) = "SEMIJOIN_UNIQUE(" ++ printInner s ++ ")"
printItem (SemijoinNonUniqueItem s) = "SEMIJOIN_NON_UNIQUE(" ++ printInner s ++ ")"
printItem (NoGatherItem t) = "NO_GATHER(" ++ printTarget t ++ ")"

||| The advice text: items separated by one space, "" for none.
export
printAdvice : Advice -> String
printAdvice (MkAdvice is) = spaced (map printItem is)

------------------------------------------------------------------------------------------------------------------------
-- Parsing: the verifier compares supplied and generated advice as parsed decision sets, never as strings. The parser
-- reads pg_plan_advice's grammar (pgpa_scanner.l, pgpa_parser.y) for the items above: a multi-target item is split one
-- target per decision; optional `#<n>` (`n >= 1`) records the occurrence number; anything else (another tag, a
-- partition, `#0`, an empty item) is unreadable. Each round consumes a token, so the token count bounds the work.

-- A token of the advice text.
data Tok = TIdent String | TInt String | TOpen | TClose | TCurlyOpen | TCurlyClose | TAt | THash | TDot

-- pgpa_scanner.l: an identifier starts with a letter, `_` or a non-ASCII byte, and continues with those, digits and `$`.
isIdentStart : Char -> Bool
isIdentStart c = orB (isAlpha c) (orB (c == '_') (ord c >= 128))

isIdentCont : Char -> Bool
isIdentCont c = orB (isIdentStart c) (orB (isDigit c) (c == '$'))

-- A quoted identifier's characters ("" is one quote); the empty identifier is refused.
quoted : List Char -> List Char -> Lookup (List Char, List Char)
quoted ('"' :: '"' :: rest) acc = quoted rest ('"' :: acc)
quoted ('"' :: rest) [] = Missing
quoted ('"' :: rest) acc = Found (reverse acc, rest)
quoted (c :: rest) acc = quoted rest (c :: acc)
quoted [] _ = Missing

spanWhile : (Char -> Bool) -> List Char -> List Char -> (List Char, List Char)
spanWhile p (c :: rest) acc = if p c then spanWhile p rest (c :: acc) else (reverse acc, c :: rest)
spanWhile _ [] acc = (reverse acc, [])

-- One scan, fuelled by the input's length: each round consumes at least one character.
tokenize : List Char -> Lookup (List Tok)
tokenize cs = go (length cs) cs []
  where
    go : Nat -> List Char -> List Tok -> Lookup (List Tok)
    go _ [] acc = Found (reverse acc)
    go Z _ _ = Missing
    go (S k) (c :: rest) acc =
      if isSpace c then go k rest acc
      else if c == '(' then go k rest (TOpen :: acc)
      else if c == ')' then go k rest (TClose :: acc)
      else if c == '{' then go k rest (TCurlyOpen :: acc)
      else if c == '}' then go k rest (TCurlyClose :: acc)
      else if c == '@' then go k rest (TAt :: acc)
      else if c == '#' then go k rest (THash :: acc)
      else if c == '.' then go k rest (TDot :: acc)
      else if c == '"' then case quoted rest [] of
        Found (q, rest') => go k rest' (TIdent (pack q) :: acc)
        Missing => Missing
      else if isDigit c then case spanWhile isDigit rest [c] of
        (n, rest') => case rest' of
          (d :: _) => if isIdentCont d then Missing else go k rest' (TInt (pack n) :: acc)
          [] => go k rest' (TInt (pack n) :: acc)
      else if isIdentStart c then case spanWhile isIdentCont rest [c] of
        (w, rest') => go k rest' (TIdent (toLower (pack w)) :: acc)
      else Missing

||| An identifier as PostgreSQL resolves it: an unquoted one lowercased, a quoted one as written.
public export
record ParsedIdent where
  constructor MkParsedIdent
  spelling : String

||| A parsed target's plan: the outermost query or a named subplan.
public export
data ParsedPlan = ParsedOutermost | ParsedSubplan ParsedIdent

||| A parsed target, unresolved: the verifier resolves spellings against the statement's own names.
public export
record ParsedTarget where
  constructor MkParsedTarget
  alias : ParsedIdent
  occ : Bits32
  planOf : ParsedPlan

||| An index, schema-qualified or not.
public export
data ParsedIndex = ParsedUnqualIndex ParsedIdent | ParsedQualIndex ParsedIdent ParsedIdent

||| A JOIN_ORDER member, as the printer's JoinOrderItem.
public export
data ParsedOrderItem
  = ParsedOrderRel ParsedTarget
  | ParsedOrderFixed (List1 ParsedOrderItem)
  | ParsedOrderFree (List1 ParsedTarget)

||| A join's inner side.
public export
data ParsedInner = ParsedInnerRel ParsedTarget | ParsedInnerSet (List1 ParsedTarget)

||| One parsed decision, one per target of a decomposable tag.
public export
data ParsedItem
  = ParsedJoinOrder (List1 ParsedOrderItem)
  | ParsedJoinMethod JoinMethodTag ParsedInner
  | ParsedIndexScan ParsedTarget ParsedIndex
  | ParsedIndexOnlyScan ParsedTarget ParsedIndex
  | ParsedBitmapHeapScan ParsedTarget
  | ParsedSeqScan ParsedTarget
  | ParsedTidScan ParsedTarget
  | ParsedSemijoinUnique ParsedInner
  | ParsedSemijoinNonUnique ParsedInner
  | ParsedNoGather ParsedTarget

||| The answer of `parseAdvice`.
public export
data AdviceParse = AdviceParsed (List ParsedItem) | AdviceUnreadable String

-- What a parser read and the tokens after it.
data Reading a = Read a (List Tok) | Unread

identOf : Tok -> Lookup ParsedIdent
identOf (TIdent w) = Found (MkParsedIdent w)
identOf _ = Missing

parsePosBits32 : String -> Lookup Bits32
parsePosBits32 s = case unpack s of
  [] => Missing
  cs => go 0 cs
  where
    go : Integer -> List Char -> Lookup Bits32
    go acc [] = if acc >= 1 && acc <= 4294967295 then Found (cast acc) else Missing
    go acc (c :: rest) =
      if isDigit c then
        let acc' = acc * 10 + cast (ord c - ord '0') in
        if acc' > 4294967295 then Missing else go acc' rest
      else Missing

-- A target: ident [# <n>=1..] [@ ident].
target : List Tok -> Reading ParsedTarget
target (t :: rest) = case identOf t of
    Missing => Unread
    Found a => occurrence a rest
  where
    plan : ParsedIdent -> Bits32 -> List Tok -> Reading ParsedTarget
    plan a occ (TAt :: p :: rest') = case identOf p of
      Found pn => Read (MkParsedTarget a occ (ParsedSubplan pn)) rest'
      Missing => Unread
    plan a occ rest' = Read (MkParsedTarget a occ ParsedOutermost) rest'

    occurrence : ParsedIdent -> List Tok -> Reading ParsedTarget
    occurrence a (THash :: TInt digits :: rest') = case parsePosBits32 digits of
      Found occ => plan a occ rest'
      Missing => Unread
    occurrence _ (THash :: _) = Unread
    occurrence a rest' = plan a 1 rest'
target [] = Unread

-- One or more targets up to the closing token.
targets1 : Nat -> Tok -> List Tok -> Reading (List1 ParsedTarget)
targets1 Z _ _ = Unread
targets1 (S k) close ts = case target ts of
  Unread => Unread
  Read t rest => case rest of
    (c :: rest') => if sameTok c close then Read (t ::: []) rest' else case targets1 k close rest of
      Read (u ::: us) rest'' => Read (t ::: u :: us) rest''
      Unread => Unread
    [] => Unread
  where
    sameTok : Tok -> Tok -> Bool
    sameTok TClose TClose = True
    sameTok TCurlyClose TCurlyClose = True
    sameTok _ _ = False

-- An inner side: one target, or a parenthesized set.
inner : Nat -> List Tok -> Reading ParsedInner
inner k (TOpen :: rest) = case targets1 k TClose rest of
  Read ts rest' => Read (ParsedInnerSet ts) rest'
  Unread => Unread
inner _ ts = case target ts of
  Read t rest => Read (ParsedInnerRel t) rest
  Unread => Unread

index : List Tok -> Reading ParsedIndex
index (s :: TDot :: n :: rest) = case (identOf s, identOf n) of
  (Found si, Found ni) => Read (ParsedQualIndex si ni) rest
  _ => Unread
index (n :: rest) = case identOf n of
  Found ni => Read (ParsedUnqualIndex ni) rest
  Missing => Unread
index [] = Unread

mutual
  orderItem : Nat -> List Tok -> Reading ParsedOrderItem
  orderItem Z _ = Unread
  orderItem (S k) (TOpen :: rest) = case orderItems1 k rest of
    Read xs rest' => Read (ParsedOrderFixed xs) rest'
    Unread => Unread
  orderItem (S k) (TCurlyOpen :: rest) = case targets1 k TCurlyClose rest of
    Read ts rest' => Read (ParsedOrderFree ts) rest'
    Unread => Unread
  orderItem (S _) ts = case target ts of
    Read t rest => Read (ParsedOrderRel t) rest
    Unread => Unread

  -- One or more items up to `)`.
  orderItems1 : Nat -> List Tok -> Reading (List1 ParsedOrderItem)
  orderItems1 Z _ = Unread
  orderItems1 (S k) ts = case orderItem k ts of
    Unread => Unread
    Read x (TClose :: rest) => Read (x ::: []) rest
    Read x rest => case orderItems1 k rest of
      Read (y ::: ys) rest' => Read (x ::: y :: ys) rest'
      Unread => Unread

-- Several `target` or `target index` decisions of one tag, up to `)`, at least one.
scans : Nat -> (ParsedTarget -> ParsedItem) -> List Tok -> Reading (List ParsedItem)
scans k mk ts = case targets1 k TClose ts of
  Read xs rest => Read (map mk (forget xs)) rest
  Unread => Unread

indexScans : Nat -> (ParsedTarget -> ParsedIndex -> ParsedItem) -> List Tok -> Reading (List ParsedItem)
indexScans Z _ _ = Unread
indexScans (S k) mk ts = case target ts of
  Unread => Unread
  Read t rest => case index rest of
    Unread => Unread
    Read i (TClose :: rest') => Read [mk t i] rest'
    Read i rest' => case indexScans k mk rest' of
      Read more rest'' => Read (mk t i :: more) rest''
      Unread => Unread

inners : Nat -> (ParsedInner -> ParsedItem) -> List Tok -> Reading (List ParsedItem)
inners Z _ _ = Unread
inners (S k) mk ts = case inner k ts of
  Unread => Unread
  Read s (TClose :: rest) => Read [mk s] rest
  Read s rest => case inners k mk rest of
    Read more rest' => Read (mk s :: more) rest'
    Unread => Unread

methodTag : String -> Lookup JoinMethodTag
methodTag "hash_join" = Found HashJoinTag
methodTag "nested_loop_plain" = Found NestedLoopPlainTag
methodTag "nested_loop_materialize" = Found NestedLoopMaterializeTag
methodTag "nested_loop_memoize" = Found NestedLoopMemoizeTag
methodTag "merge_join_plain" = Found MergeJoinPlainTag
methodTag "merge_join_materialize" = Found MergeJoinMaterializeTag
methodTag _ = Missing

-- One tag's decisions. The fuel `k` bounds every sub-parser (it is at least the tokens left).
item : Nat -> String -> List Tok -> Reading (List ParsedItem)
item k "join_order" ts = case orderItems1 k ts of
  Read xs rest => Read [ParsedJoinOrder xs] rest
  Unread => Unread
item k "seq_scan" ts = scans k ParsedSeqScan ts
item k "bitmap_heap_scan" ts = scans k ParsedBitmapHeapScan ts
item k "tid_scan" ts = scans k ParsedTidScan ts
item k "no_gather" ts = scans k ParsedNoGather ts
item k "index_scan" ts = indexScans k ParsedIndexScan ts
item k "index_only_scan" ts = indexScans k ParsedIndexOnlyScan ts
item k "semijoin_unique" ts = inners k ParsedSemijoinUnique ts
item k "semijoin_non_unique" ts = inners k ParsedSemijoinNonUnique ts
item k tag ts = case methodTag tag of
  Found m => inners k (ParsedJoinMethod m) ts
  Missing => Unread

items : Nat -> List Tok -> Lookup (List ParsedItem)
items _ [] = Found []
items Z _ = Missing
items (S k) (TIdent tag :: TOpen :: rest) = case item k tag rest of
  Read is rest' => mapLookup (is ++) (items k rest')
  Unread => Missing
items (S _) _ = Missing

||| Parse advice text (supplied, or generated by EXPLAIN (PLAN_ADVICE)) into its decisions.
export
parseAdvice : String -> AdviceParse
parseAdvice s = case tokenize (unpack s) of
  Missing => AdviceUnreadable s
  Found ts => case items (length ts) ts of
    Found is => AdviceParsed is
    Missing => AdviceUnreadable s
