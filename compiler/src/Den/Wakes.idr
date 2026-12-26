||| Den.Wakes: the flows a committed write can make work for, read off the logical set. A generated write or load
||| carries them (`wakes`, Emit.Js), and packages/run rings each on the host's queue when the call's transaction
||| commits (run.ts, den-wake.ts), so a flow runs when its work arrives and the cron census is only the backstop. No
||| application lists them by hand.
|||
||| A wake of a flow finds work where its housekeeping or a kind's walk does (packages/run den.ts `wake`): a kind's
||| `due` or `expired` query answers a row, or its `admit`, `finishGroups` or `claim` program has a row to change. What
||| those programs read is the flow's work reads, each with its polarity (Logical.Definitions.polarityOf: through every
||| derived relation's definition, down to the installation's tables, and through each stored one's, which a program
||| reads as its table and a write moves by its maintenance: `throughStored`). A write can make work for the flow where
||| one of its changes moves a relation the way a work read gains rows by: an insert under a positive read, a delete
||| under a negative one (an antijoin's right side), either under an opaque one, an update under any. A write's moves
||| are the catalogue's effects (Analysis.Catalogue.changesEffects: each change's own, and each family owner's
||| accumulator its members advance).
|||
||| It is a static superset: a write is listed for every flow it can make work for, whatever its arguments, so a
||| ring can find nothing due (a wake is a hint, den.ts). It is never a subset for a write of this installation's
||| programs, den's own held out below aside: a row a wake would work is a row of a work read, and a row arrives there
||| only by a move listed here. Work that arrives without a write (a task due later, a lease passing, a schedule's
||| minute) and a write made outside the installation's programs are the census's.
|||
||| Two sets of den's own programs are held out, so every ring has a cause outside the wakes themselves: an
||| application's call, or one task's step.
|||
||| - The programs every wake of a flow calls whatever the flow holds (packages/run den.ts `tick` and `housekeep`: its
|||   schedules' requests, its admit, its finishGroups) wake no flow. Each commits on every wake, having changed
|||   something or not, so a ring of theirs would follow every wake: two flows whose housekeeping could each make the
|||   other work would ring each other without end. What a flow's housekeeping makes due in another flow the census
|||   finds.
||| - The programs a drain calls for one task's step (the flow's claim, spend, requeue and lapse, every kind's ends) do
|||   not wake their own flow: a drain goes on while a pass works or lapses anything and housekeeps before each pass,
|||   so what they make due the same drain reads. They wake every other flow they can, once a step.
module Den.Wakes

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Logical.SetWiseCheck
import Grizzle.Schema.Env
import Grizzle.Logical.Definitions
import Grizzle.Analysis.Delta.Term
import Grizzle.Analysis.Catalogue
import Den.Lower.Manifest

%default total

-- How a write moves a relation's rows.
data Move = Adds | Removes | Rewrites

moveOf : WriteEffect -> Move
moveOf Inserts = Adds
moveOf Deletes = Removes
moveOf (Updates _) = Rewrites

-- Whether a move of a relation can add a row to a term reading it so.
enables : Move -> ReadHow -> Bool
enables Adds ReadsPositively = True
enables Adds ReadsNegatively = False
enables Adds ReadsOpaquely = True
enables Removes ReadsPositively = False
enables Removes ReadsNegatively = True
enables Removes ReadsOpaquely = True
enables Rewrites _ = True

-- A flow's work: its name, the programs its own drain calls for a task's step, and its work reads by relation.
record FlowWork where
  constructor MkFlowWork
  flow  : Name
  own   : List Name
  reads : TotalMap QualName (List ReadHow)

endNames : EndPrograms -> List Name
armNames : List (Name, EndPrograms) -> List Name
endNames (Whole p cs) = p :: map snd cs
endNames (ByArm _ (MkNonEmpty (_, e) rest)) = endNames e ++ armNames rest
armNames [] = []
armNames ((_, e) :: rest) = endNames e ++ armNames rest

failNames : FailEnd -> List Name
failNames (Bare p) = [p]
failNames (Typed e) = endNames e

-- The programs every wake of the flow calls whatever the flow holds.
everyWake : FlowManifest -> List Name
everyWake fm = [fm.admit, fm.finishGroups] ++ map (.request) fm.schedules

-- The programs the flow's drain calls for one task's step.
ownPrograms : FlowManifest -> List Name
ownPrograms fm =
  [fm.claim, fm.spend, fm.requeue, fm.lapse]
  ++ concatMap (\k => endNames k.done ++ failNames k.failed) fm.kinds

-- The programs whose reads decide whether a wake of the flow finds work, of those den declared for it (a flow with no
-- request declares no admit).
workPrograms : FlowManifest -> List (DeclKind, Name)
workPrograms fm =
  filter (\d => elem d fm.declared)
    ([(DeclUpdateProgram, fm.claim), (DeclUpdateProgram, fm.admit), (DeclUpdateProgram, fm.finishGroups)]
     ++ concatMap (\k => [(DeclQuery, k.due), (DeclQuery, k.expired)]) fm.kinds)

opaquely : List (QualName, ReadHow) -> List (QualName, ReadHow)
opaquely = map (\(q, _) => (q, ReadsOpaquely))

-- Combine two read polarities: an outer polarity applied to an inner read.
composeHow : ReadHow -> ReadHow -> ReadHow
composeHow ReadsPositively inner = inner
composeHow ReadsNegatively inner = negated inner
composeHow ReadsOpaquely   _     = ReadsOpaquely

mutual
  -- Which outer lets (above `depth` locally bound lets/fixpoints) `rel` references, each with its read polarity.
  letUses : Nat -> ReadHow -> Rel {r} renv c h -> List (Nat, ReadHow)
  letUses depth s (Join _ atoms _ _ _ _) = atomLetUses depth s atoms
  letUses depth _ (GroupBy _ input _ _) = letUses depth ReadsOpaquely input
  letUses depth _ (OrderLimit input _ _) = letUses depth ReadsOpaquely input
  letUses depth s (FacetUnion a b rest _) = letUses depth s a ++ letUses depth s b ++ letUsesAll depth s rest
  letUses depth _ (Fix base arm _) = letUses depth ReadsOpaquely base ++ letUses (S depth) ReadsOpaquely arm
  letUses depth s (Let bound body _) =
    let boundPols = nub (concatMap (\(k, h) => case k of { Z => [h]; S _ => [] }) (letUses Z s body))
        outerBound = if isNil boundPols then []
                       else concatMap (\p => map (\(j, h) => (j, composeHow p h)) (letUses depth ReadsPositively bound)) boundPols in
    outerBound ++ letUses (S depth) s body
  letUses depth s (DJoin DAnti left right _ _) = letUses depth s left ++ letUses depth (negated s) right
  letUses depth s (DJoin DSemi left right _ _) = letUses depth s left ++ letUses depth s right
  letUses depth s (DJoin DInner left right _ _) = letUses depth s left ++ letUses depth s right
  letUses depth s (DJoin DMark left right _ _) = letUses depth s left ++ letUses depth ReadsOpaquely right

  letUsesAll : Nat -> ReadHow -> List (Rel {r} renv c h) -> List (Nat, ReadHow)
  letUsesAll _ _ [] = []
  letUsesAll depth s (x :: xs) = letUses depth s x ++ letUsesAll depth s xs

  atomLetUses : Nat -> ReadHow -> Atoms {r} renv c out -> List (Nat, ReadHow)
  atomLetUses _ _ AtomsNil = []
  atomLetUses depth s (AtomsSnoc rest (AtomLet _ (MkLetIx j _))) =
    (if j >= depth then [(minus j depth, s)] else []) ++ atomLetUses depth s rest
  atomLetUses depth s (AtomsSnoc rest _) = atomLetUses depth s rest
  atomLetUses depth s (AtomsBuiltin rest _ _) = atomLetUses depth s rest

-- Walk a write's lets from newest (index 0) to oldest, propagating each downstream let reference's polarity into its
-- body's base reads and references to earlier lets.
walkLets : Definitions r -> TotalMap Nat (List ReadHow) -> Lets r ls -> List (QualName, ReadHow)
walkLets _ _ NoLets = []
walkLets defs uses (LetThen rest _ _ _ body) =
  let myUses = nub (lookupOr [] (lookupMap Z uses))
      direct = if isNil myUses then []
                 else concatMap (\u => map (\(q, h) => (q, composeHow u h)) (polarityOf defs body)) myUses
      shifted = foldl (\m, (k, hs) => case k of { Z => m; S k' => insertWithMap (++) k' hs m }) emptyMap (mapToList uses)
      fromBody = if isNil myUses then []
                   else concatMap (\u => map (\(j, h) => (j, composeHow u h)) (letUses Z ReadsPositively body)) myUses
      nextUses = foldl (\m, (j, h) => insertWithMap (++) j [h] m) shifted fromBody in
  direct ++ walkLets defs nextUses rest

-- The outermost OrderLimit of a due/expired walk bounds how many rows one poll takes (`LIMIT 1`), never whether the
-- walk has a row to answer: adding a row to its input can turn an empty walk non-empty, removing a row cannot.
-- Nested OrderLimit inside a derived relation stays opaque via `polarityOf`.
queryReads : Definitions r -> Rel {r} renv c h -> List (QualName, ReadHow)
queryReads defs (OrderLimit input _ _) = polarityOf defs input
queryReads defs rel = polarityOf defs rel

-- What a work program reads, each with how a row of it bears on the program having work: a query's terms as they
-- read (peeling the outermost poll LIMIT); a write's change inputs and the lets they read with exact polarity, its
-- guards opaquely (a guard's rows decide a refusal either way).
workReads : Definitions r -> LogicalProgram r -> List (QualName, ReadHow)
workReads defs p@(ReadLogical _) = concatMap (\t => queryReads defs t.someRel) (programTerms p)
workReads defs (WriteLogical w) =
  let changes = writeChanges w
      direct = concatMap (\c => polarityOf defs c.input ++ concatMap (\g => opaquely (polarityOf defs (predBody g))) c.guards) changes
      initialUses = foldl (\m, (j, h) => insertWithMap (++) j [h] m) emptyMap (concatMap (\c => letUses Z ReadsPositively c.input) changes) in
  direct ++ walkLets defs initialUses w.lets

-- A program's key, as den's manifest names what it declared: its kind and its name (Compile.Pipeline keys a program's
-- module so). No name of den's is empty, so a path of an empty name is no program of a flow.
programKey : DeclPath -> Lookup (DeclKind, Name)
programKey p = case mkName p.declName.name.userNameText of
  IsName n => Found (p.declKind, n)
  EmptyName => Missing

-- Work reads through the stored derived relations among them. A program reads a stored relation as its table
-- (Analysis.Storage), so `polarityOf` lists it by its own name; its rows move only where a write moves a relation its
-- definition reads, in that write's transaction (its maintenance), and no write's moves name it. So each read of one
-- also reads, as it is read, what its definition reads (Logical.Definitions.sideReadsOf: a table's is itself), round
-- by round through the stored relations those name, until a round adds none: the definitions' count bounds the rounds.
throughStored : Definitions r -> List (QualName, ReadHow) -> List (QualName, ReadHow)
throughStored defs reads = go (S (length (mapToList defs))) (nub reads)
  where
    step : List (QualName, ReadHow) -> List (QualName, ReadHow)
    step rs = nub (rs ++ concatMap (\(q, how) => map (\(q', h) => (q', composeHow how h)) (sideReadsOf defs q)) rs)
    go : Nat -> List (QualName, ReadHow) -> List (QualName, ReadHow)
    go Z rs = rs
    go (S k) rs =
      let rs' = step rs in
      if length rs' == length rs then rs else go k rs'

flowWork : Definitions r -> TotalMap (DeclKind, Name) (LogicalProgram r) -> FlowManifest -> Outcome FlowWork
flowWork defs programs fm =
  mapOutcome (\ps => MkFlowWork fm.flow (ownPrograms fm)
                       (foldl (\m, (q, how) => insertWithMap (++) q [how] m) emptyMap (throughStored defs (concatMap (workReads defs) ps))))
             (gatherAll program (workPrograms fm))
  where
    -- a program den declared is a program of the logical set
    program : (DeclKind, Name) -> Outcome (LogicalProgram r)
    program key = case lookupMap key programs of
      Found p => Done p
      Missing => Internal (MkIce InDenLower (Missed (LookupMember MProgram WholeInstallation)))

-- A program's moves: a read makes none.
movesOf : (ls : LogicalSet) -> CatSchemaCache (schemaOf ls) -> LogicalProgram (SetRoster ls) -> List (QualName, Move)
movesOf _ _ (ReadLogical _) = []
movesOf ls cache (WriteLogical w) =
  concatMap (\(q, es) => map (\e => (q, moveOf e)) es) (mapToList (changesEffects cache (writeChanges w)).byRelation)

-- The flows a program at `path` making `moves` wakes, by name ascending: none where it is one of `quiet`, the
-- programs every wake calls.
wokenBy : (quiet : List Name) -> List FlowWork -> DeclPath -> List (QualName, Move) -> List Name
wokenBy quiet works path moves =
  if isOf quiet then [] else sortBy (\a, b => compare a.text b.text) (map (.flow) (filter wakes works))
  where
    -- whether the program at `path` is the update program of one of `names`
    isOf : List Name -> Bool
    isOf names = case programKey path of
      Found (k, n) => k == DeclUpdateProgram && elem n names
      Missing => False
    wakes : FlowWork -> Bool
    wakes f = not (isOf f.own) && any (\(q, m) => any (enables m) (lookupOr [] (lookupMap q f.reads))) moves

||| The flows each program of the logical set wakes when a call of it commits, by the program's path: none for a read,
||| and none at all where the installation declares no flow.
export
wakesOf : (ls : LogicalSet) -> List FlowManifest -> Outcome (DeclPath -> List Name)
wakesOf _ [] = Done (\_ => [])
wakesOf ls (f :: fs) =
  let programs = logicalPrograms ls
      quiet = concatMap everyWake (f :: fs)
      cache = catSchemaCacheOf (schemaOf ls) []
      byKey = mapFromList (concatMap (\p => case programKey (programPath p) of { Found k => [(k, p)]; Missing => [] }) programs) in
  mapOutcome (\works =>
      let woken = mapFromList (map (\p => (declPathKey (programPath p), wokenBy quiet works (programPath p) (movesOf ls cache p))) programs) in
      \path => lookupOr [] (lookupMap (declPathKey path) woken))
    (gatherAll (flowWork (definitionsOf ls) byKey) (f :: fs))
