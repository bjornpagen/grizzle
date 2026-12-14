||| The Idris API's integrity constraints (the TypeScript API's constraints of schema.ts): keys beyond a relation's,
||| inclusion dependencies, tuple constraints, denial constraints, first-writer-wins keys, dense sequences, sequences and
||| hierarchies, each named and stating whether its violation is disclosed to the caller, a member owner the layer `sn`
||| listing it. A side's terms are typed term by term, so an inclusion's two sides agree at the type level.
module Grizzle.Edsl.Constraint

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Type
import Grizzle.Edsl.Expr
import Grizzle.Edsl.Schema
import Grizzle.Edsl.Rule
import Grizzle.Edsl.Query

%default total

||| An integrity constraint, a member owner layer `sn`.
public export
record Constraint (0 sn : SchemaName) where
  constructor MkConstraintDecl
  constraintName : Outcome Name
  constraintDecl : Declared

public export
Statement sn (Constraint sn) where
  statementDecl = constraintDecl

constraintOf : {sn : SchemaName} -> String -> Disclosure -> Uses -> (DeclPath -> Outcome ConstraintRuleDesc) -> Constraint sn
constraintOf s d u rule =
  let at = pathOf DeclConstraint sn s
      n = nameOf at "a constraint" s in
  MkConstraintDecl n (MkDecl at (lift2 (\nm, r => NodeConstraint (MkConstraint nm d r)) n (rule at)) u)

-- ---------------------------------------------------------------------------------------------------------------
-- Sides

||| A side's term: an attribute, a natural attribute's predecessor (`pred`), or a range attribute read for overlap
||| (`overlap`).
public export
data Term : (0 h : Heading) -> (0 t : ScalarTy) -> Type where
  AttributeTerm : Col h n t -> Term h t
  PredTerm : Col h n TyNatural -> Term h TyNatural
  OverlapTerm : Col h n (TyRange t) -> Term h (TyRange t)

||| `pred (col r "at")`: a natural attribute's value less one, defined only above zero (`g.pred`).
export
pred : Col h n TyNatural -> Term h TyNatural
pred = PredTerm

||| `overlap (col r "during")`: a range attribute, two tuples meeting where their ranges overlap (`g.overlap`).
export
overlap : Col h n (TyRange t) -> Term h (TyRange t)
overlap = OverlapTerm

namespace Terms
  ||| A side's terms, at least one, typed term by term: `[col r "item", pred (col r "at")]`.
  public export
  data Terms : (0 h : Heading) -> List ScalarTy -> Type where
    Nil : Terms h []
    TermCons : Term h t -> Terms h ts -> Terms h (t :: ts)

  ||| An attribute term before the rest.
  public export
  (::) : Col h n t -> Terms h ts -> Terms h (t :: ts)
  c :: rest = TermCons (AttributeTerm c) rest

namespace ShiftedTerms
  ||| A predecessor or overlap term before the rest.
  public export
  (::) : Term h t -> Terms h ts -> Terms h (t :: ts)
  (::) = TermCons

termDesc : Term h t -> (String, TermDesc)
termDesc (AttributeTerm c) = (text (colName c), TermAttribute (colName c))
termDesc (PredTerm c) = (text (colName c), TermPred (colName c))
termDesc (OverlapTerm c) = (text (colName c), TermOverlap (colName c))

termsDescs : Terms h ts -> List (String, TermDesc)
termsDescs [] = []
termsDescs (TermCons x rest) = termDesc x :: termsDescs rest

||| A relation's tuples meeting a selection over its own row (`g.select(R, (row) => pred)`, σ): what a side reads.
public export
record Selected (0 h : Heading) where
  constructor MkSelected
  selectedName : Outcome Name
  selectedQual : QualName
  selectedWhere : List (Expr (InTuple h) TyBool)

||| `selectOf Item (\r => eq (field r "kind") (lit (value Kind "award")))`.
export
selectOf : Relation m h -> (Row (InTuple h) h -> Expr (InTuple h) TyBool) -> Selected h
selectOf r p = MkSelected (relationName r) (relationQual r) [p TupleRow]

||| One side of a key, an inclusion dependency, a sequence or a hierarchy: a relation (or its selected tuples) of
||| heading `h` and its terms, whose types are `tys`.
public export
record Side (0 h : Heading) (0 tys : List ScalarTy) where
  constructor MkSide'
  sideDesc : DeclPath -> Outcome SideDesc
  sideUses : Uses

sideOf : Selected h -> (Row (InTuple h) h -> Terms h (t :: ts)) -> Side h (t :: ts)
sideOf s terms =
  let ts = termsDescs (terms TupleRow) in
  MkSide'
    (\at => case ts of
      [] => refuseAt at (NothingGiven "the terms of a side")
      ((_, d) :: rest) =>
        lift3 (\n, w, _ => MkSide n (MkNonEmpty d (map snd rest)) w) (selectedName s)
          (gatherAll (exprDesc at) (selectedWhere s)) (distinctAttributes at (map fst ts)))
    (MkUses [] [] [selectedQual s] <+> concatMap (\e => uses (built e)) (selectedWhere s))

||| `on Alignment (\r => [col r "item"])` (`g.on`): a side over a relation, its terms distinct attributes.
export
on : Relation m h -> (Row (InTuple h) h -> Terms h (t :: ts)) -> Side h (t :: ts)
on r = sideOf (MkSelected (relationName r) (relationQual r) [])

||| `onSelected (selectOf R p) terms` (`g.on(g.select(R, p), terms)`): a side over a relation's selected tuples.
export
onSelected : Selected h -> (Row (InTuple h) h -> Terms h (t :: ts)) -> Side h (t :: ts)
onSelected = sideOf

-- ---------------------------------------------------------------------------------------------------------------
-- Constraints

||| `key "itemTitle" hidden (on Item (\r => [col r "title"]))`: a key beyond its relation's (`g.key`).
export
key : {sn : SchemaName} -> String -> Disclosure -> Side h tys -> Constraint sn
key s d side = constraintOf s d (sideUses side) (\at => mapOutcome RuleKey (sideDesc side at))

||| An inclusion dependency (`g.inclusion`): every tuple of `from`'s terms is one of `to`'s, term by term of one type.
export
inclusion : {sn : SchemaName} -> String -> Disclosure -> (from : Side hf tys) -> (to : Side ht tys) -> Constraint sn
inclusion s d f t =
  constraintOf s d (sideUses f <+> sideUses t) (\at => lift2 RuleInclusion (sideDesc f at) (sideDesc t at))

||| A tuple constraint (`g.tupleConstraint`): every tuple of the relation meets the predicate over its own row.
export
tupleConstraint :
  {sn : SchemaName} -> String -> Disclosure -> Relation m h -> (Row (InTuple h) h -> Expr (InTuple h) TyBool) ->
  Constraint sn
tupleConstraint s d r p =
  let e = p TupleRow in
  constraintOf s d (MkUses [] [] [relationQual r] <+> uses (built e))
    (\at => lift2 RuleTuple (relationName r) (exprDesc at e))

||| A denial constraint (`g.denialConstraint`): a rule whose tuples, its violations, are none.
export
denialConstraint : {sn : SchemaName} -> String -> Disclosure -> Rule NoParams h -> Constraint sn
denialConstraint s d violations =
  constraintOf s d (ruleUses violations) (\at => mapOutcome (\r => RuleDenial (RelRules (MkNonEmpty r []))) (ruleDesc violations at))

||| A first-writer-wins key (`g.firstWriterWinsKey`): of two writes inserting one key, the first stands.
export
firstWriterWinsKey : {sn : SchemaName} -> String -> Disclosure -> Relation m h -> {auto 0 _ : Written m} -> Constraint sn
firstWriterWinsKey s d r =
  constraintOf s d (MkUses [] [] [relationQual r]) (\_ => mapOutcome RuleFirstWriterWinsKey (relationName r))

||| How a migration that adds positions numbers a group's stored tuples (`g.unordered`, `g.by(r.col)`): none may share a
||| group, or ascending by an attribute of the relation.
public export
data PositionOrder : (0 h : Heading) -> Type where
  Unordered : PositionOrder h
  OrderedBy : (Row (InTuple h) h -> Col h n t) -> PositionOrder h

||| How a dense sequence's, a sequence's or a hierarchy's positions are written (`g.callerWritten`,
||| `g.positionWritten(order)`): by the caller (the constraint checks them), or as the relation's `Positioned` attribute
||| the constraint owns, numbered by its order.
public export
data SequenceWriting : (0 h : Heading) -> Type where
  CallerWritten : SequenceWriting h
  PositionWritten : PositionOrder h -> SequenceWriting h

sequenceWritingDesc : SequenceWriting h -> SequenceWritingDesc
sequenceWritingDesc CallerWritten = SequenceCaller
sequenceWritingDesc (PositionWritten Unordered) = SequencePosition PositionUnordered
sequenceWritingDesc (PositionWritten (OrderedBy by)) = SequencePosition (PositionBy (colName (by TupleRow)))

||| A dense sequence (`g.denseSequence`): a natural attribute numbering its relation's tuples 0, 1, 2, ... with no gap,
||| written as `w` states.
export
denseSequence :
  {sn : SchemaName} -> String -> Disclosure -> Relation m h -> {auto 0 _ : Written m} ->
  (Row (InTuple h) h -> Col h n TyNatural) -> SequenceWriting h -> Constraint sn
denseSequence s d r attr w =
  constraintOf s d (MkUses [] [] [relationQual r])
    (\_ => mapOutcome (\rn => RuleDenseSequence rn (colName (attr TupleRow)) (sequenceWritingDesc w)) (relationName r))

||| A sequence's or hierarchy's owner: its relation and the natural attribute holding its members' count.
public export
record Slots where
  constructor MkSlots'
  slotsDesc : Outcome SlotsDesc
  slotsUses : Uses

||| `slots Node (\r => col r "children")` (`g.slots`).
export
slots : Relation m h -> (Row (InTuple h) h -> Col h n TyNatural) -> Slots
slots r count =
  MkSlots' (mapOutcome (\rn => MkSlots rn (colName (count TupleRow))) (relationName r)) (MkUses [] [] [relationQual r])

||| A sequence (`g.sequence`): each owner's members at positions 0 ... n-1, n its count, written as `w` states.
export
sequence : {sn : SchemaName} -> String -> Disclosure -> Side h tys -> Slots -> SequenceWriting h -> Constraint sn
sequence s d member owner w =
  constraintOf s d (sideUses member <+> slotsUses owner)
    (\at => lift2 (\m, sl => RuleSequence m sl (sequenceWritingDesc w)) (sideDesc member at) (slotsDesc owner))

||| A hierarchy (`g.hierarchy`): a rooted, ordered, acyclic tree whose members are `member`'s tuples, each owner's
||| children at 0 ... n-1, partitioned by `root`, attributes of the member's relation, written as `w` states.
export
hierarchy :
  {sn : SchemaName} -> String -> Disclosure -> Side h tys -> Slots -> KeyOf h (k :: ks) -> {auto 0 _ : Distinct (k :: ks)} ->
  SequenceWriting h -> Constraint sn
hierarchy s d member owner root w =
  constraintOf s d (sideUses member <+> slotsUses owner)
    (\at => lift2 (\m, sl => RuleHierarchy m sl (colsNamesNE (root TupleRow)) (sequenceWritingDesc w)) (sideDesc member at)
              (slotsDesc owner))
