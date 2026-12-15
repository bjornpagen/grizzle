||| The one derivation of a law no FOREIGN KEY checks (a set-wise inclusion, or a native one enforced at commit) as the
||| query of the rows that break it: the child's rows its side names whose paired columns meet no row the parent's side
||| names, an anti-join reading each side once, each side's selection stated where it has one, each pair by its readings
||| (a predecessor read as Plan.Catalogue's probes read it).
|||
||| A write function's commit probe holds such a law over the rows a write moved; a statement that writes rows another way
||| (the crossing's copy, a migration over populated tables) holds its rows to the law by this query (Ddl.Law's
||| LawCheck), refusing by the law's name.
module Grizzle.Lower.LawCheck

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Schema.Env
import Grizzle.Check.Catalogue
import Grizzle.Check.Program
import Grizzle.Logical.Sql
import Grizzle.Logical.Tuple
import Grizzle.Logical.Build
import Grizzle.Logical.SetWiseCheck
import Grizzle.Ddl.ConstraintName
import Grizzle.Check.Schema.Predecessor
import Grizzle.Check.Schema.SetWise
import public Grizzle.Ddl.Law

%default total

-- A side's selection over its alias: none for every row, the typed conjunction otherwise.
sideSql : CatalogRender r -> SqlIdent -> (h : Heading r) -> SideRowsIR {r} h -> Outcome (List (SqlExpr 0 NotNull))
sideSql _ _ _ EveryRowIR = Done []
sideSql render alias h (SelectedIR tc) = mapOutcome (\e => [e]) (tupleCheckSqlOver render h (\i => Done (ECol alias i)) tc)

conjoined : SqlExpr 0 NotNull -> List (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
conjoined e [] = e
conjoined e (x :: xs) = conjoined (EBinOp OpAnd e x) xs

-- Conditions joined by AND.
andAll : List Sql -> Sql
andAll [] = neutral
andAll (x :: xs) = foldl (\acc, y => acc <~> kw KAnd <~> y) x xs

-- A relation's column at a heading position the checker named: one of its columns, so a miss is an internal error.
columnAt : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Nat -> Outcome (Column s r)
columnAt s r i = case findFirst (\c => columnPos c == i) (neToList (columns s r)) of
  Found c => Done c
  Missing => Internal (MkIce InLowerProgram (PastItsEnd MColumn (SubjectRelation (declName (envOf s) r))))

-- One pair, as Plan.Catalogue's probes read it (readPaired, readGuards): the parent's column at the value the child's
-- reading gives it, and, where the child is read as its predecessor, the child above zero (a row whose value is 0 is no
-- tuple of the side). Both read as values: parent = child; both as predecessors: parent = child; the child's
-- predecessor alone: parent = child - 1; the parent's alone: parent = child + 1.
pairOf : (s : CheckedSchema) -> CatalogRender (rosterOf (envOf s)) -> (c, p : Decl (envOf s) KRelation) -> SqlIdent -> SqlIdent
      -> ProbePair -> Outcome (SqlExpr 0 NotNull, List (SqlExpr 0 NotNull))
pairOf s render c p ca pa pp =
  andThen (columnAt s c pp.childAt) (\cc =>
  mapOutcome (\pc =>
    let child = ECol ca (render.catAttribute (Authored (columnName s cc)))
        parent = ECol pa (render.catAttribute (Authored (columnName s pc)))
        one = ELit (LitInt 1)
        guarded = case pp.childRead of { AsPredecessor => [EBinOp OpGt child (ELit (LitInt 0))]; AsValue => [] } in
    case (pp.childRead, pp.parentRead) of
      (AsValue, AsValue) => (EBinOp OpEq parent child, guarded)
      (AsPredecessor, AsPredecessor) => (EBinOp OpEq parent child, guarded)
      (AsPredecessor, AsValue) => (EBinOp OpEq parent (EBinOp OpSub child one), guarded)
      (AsValue, AsPredecessor) => (EBinOp OpEq parent (EBinOp OpAdd child one), guarded))
  (columnAt s p pp.parentAt))

-- Whether a pair reads both its columns as their values.
byValue : ProbePair -> Bool
byValue pp = case (pp.childRead, pp.parentRead) of
  (AsValue, AsValue) => True
  _ => False

-- One law's check, its sides typed (a native inclusion's both name every row).
checkOf : (s : CheckedSchema) -> CatalogRender (rosterOf (envOf s)) -> TotalMap (DeclPath, SetWiseLaw) (InclusionSidesIR (rosterOf (envOf s)))
       -> SetWiseCheck s -> Outcome LawCheck
checkOf s render sides k =
  let c = checkChild k
      p = checkParent k
      ct = render.catTable (declName (envOf s) c)
      pt = render.catTable (declName (envOf s) p)
      ca = render.catAlias 0
      -- A law of a relation into itself whose pairs hold its whole primary key, each key column paired with itself by
      -- value, can only be met by the row itself: it is a condition on each row alone (Subject[digest, ran] in
      -- Subject[digest, runsHeld]), read in one scan, never a join of the relation to itself along its key.
      onOwnKey = declName (envOf s) c == declName (envOf s) p
                 && all (\kc => any (\pp => pp.childAt == columnPos kc && pp.parentAt == columnPos kc && byValue pp)
                                     (neToList (probePairs k)))
                        (neToList (primaryKey s c))
      pa = if onOwnKey then ca else render.catAlias 1
      typed = case lookupMap (declPath (envOf s) (checkPath k), checkLaw k) sides of
                Found t => t
                Missing => MkInclusionSidesIR (heading (envOf s) c) EveryRowIR (heading (envOf s) p) EveryRowIR in
  andThen (constraintIdent s (checkPath k)) (\name =>
  andThen (gatherAll (pairOf s render c p ca pa) (neToList (probePairs k))) (\pairs =>
  andThen (sideSql render ca typed.childHeading typed.childRows) (\childSel =>
  andThen (sideSql render pa typed.parentHeading typed.parentRows) (\parentSel =>
    case map fst pairs of
      [] => Internal (MkIce InLowerProgram (PastItsEnd MColumn (SubjectDecl (declPath (envOf s) (checkPath k)))))
      (q :: qs) =>
        let held = exprOf (conjoined q (qs ++ parentSel))
            met = kws [KSelect, KFrom] <~> qual pt <~> ident pa <~> kw KWhere <~> held
            unmet = if onOwnKey then kw KNot <~> parens held else kws [KNot, KExists] <~> parens met
            broken = andAll (map exprOf (childSel ++ concatMap snd pairs) ++ [unmet])
            rows = kw KSelect <~> ident ca <+> pu PDot <+> pu PStar <~> kw KFrom <~> qual ct <~> ident ca <~> kw KWhere <~> broken
            anyBroken = kw KSelect <~> kw KExists <~> parens (kws [KSelect, KFrom] <~> qual ct <~> ident ca <~> kw KWhere <~> broken) in
        Done (MkLawCheck name ct pt anyBroken rows)))))

||| Every law of the installation no FOREIGN KEY checks, each as its check: one per Logical.SetWiseCheck.setWiseChecks.
export
lawChecks : (s : CheckedSchema) -> CatalogRender (rosterOf (envOf s)) -> Outcome (List LawCheck)
lawChecks s render =
  andThen (buildInclusionSides s (setWiseOf s)) (\sides =>
  andThen (setWiseChecks s) (\ks => gatherAll (checkOf s render sides) ks))
