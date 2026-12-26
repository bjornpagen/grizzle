module ComputedRun

import Grizzle.PgAxiom
import Data.List
import Data.String
import Data.List1
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Decode
import Grizzle.Json
import Grizzle.Check.Installation
import Grizzle.Desc.History

%default total

replaceFirst : String -> String -> String -> String
replaceFirst old new s = pack (go (unpack s))
  where
    pre : List Char
    pre = unpack old
    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) = if isPrefixOf pre cs then unpack new ++ drop (length pre) cs else c :: go rest

-- The checked installation's answer: admitted, or each refusal's code and message, or the internal error.
answer : (0 pg : Pg19Assumed) -> String -> String
answer pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => "the description does not decode: " ++ u.message
  Decoded i => case (checkInstallation pg) Fresh authorsOnly i of
    Done _ => "admitted"
    Refused rs => joinBy "; " (map refusalCode (neToList rs))
    Internal m => "internal: " ++ (renderDoc (iceDoc m))

-- An answer of refusals alone (no admission, no internal error): "refused", else the answer.
refusedOnly : String -> String
refusedOnly a = if isPrefixOf "GZ" a then "refused" else a

-- An answer of refusals all of one code: that code; any other answer as it is.
oneCode : String -> String
oneCode a = case nub (map trim (forget (split (== ';') a))) of
  [c] => c
  _ => a

natural : String -> String
natural n = "{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"" ++ n ++ "\",\"type\":{\"kind\":\"natural\"}}}"

position : String
position = "{\"attribute\":\"position\",\"kind\":\"row\"}"

-- numeric(p, s) as the description writes it.
fixed : String -> String -> String
fixed p s = "{\"kind\":\"numeric\",\"precision\":{\"kind\":\"fixed\",\"precision\":" ++ p ++ ",\"scale\":" ++ s ++ "}}"

-- prior-sub with `position` of `positionType` and `prior` of `priorType` computed as `expr`.
typedSeq : String -> String -> String -> String -> String
typedSeq positionType priorType expr text =
  replaceFirst "{\"name\":\"position\",\"type\":{\"kind\":\"natural\"}" ("{\"name\":\"position\",\"type\":" ++ positionType)
    (replaceFirst "{\"name\":\"prior\",\"type\":{\"kind\":\"natural\"},\"writing\":{\"expr\":{\"args\":[{\"attribute\":\"position\",\"kind\":\"row\"},{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"1\",\"type\":{\"kind\":\"natural\"}}}],\"fn\":\"sub\",\"kind\":\"compute\"}"
      ("{\"name\":\"prior\",\"type\":" ++ priorType ++ ",\"writing\":{\"expr\":" ++ expr) text)

-- prior-sub with an int8 primary key `id` beside `position` (so unbounded `numeric` columns can stand on non-key attributes).
nonKeyTypedSeq : String -> String -> String -> String -> String
nonKeyTypedSeq positionType priorType expr text =
  replaceFirst "\"key\":[\"position\"]" "\"key\":[\"id\"]"
    (replaceFirst "{\"name\":\"position\"," "{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"position\","
      (typedSeq positionType priorType expr text))
-- prior-sub with `position` of numeric(4, 2).
numericSeq : String -> String -> String -> String
numericSeq = typedSeq (fixed "4" "2")

-- QTI ledger's PartClock.prior: cast(fn(cast(position - 1, int8), 0), natural), position a natural, fn greatest or least.
clampedPrior : String -> String
clampedPrior fn = "{\"arg\":{\"args\":[{\"arg\":{\"args\":[" ++ position ++ ",{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}],\"fn\":\"sub\",\"kind\":\"compute\"},\"kind\":\"cast\",\"to\":{\"kind\":\"int8\"}},{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}],\"fn\":\"" ++ fn ++ "\",\"kind\":\"compute\"},\"kind\":\"cast\",\"to\":{\"kind\":\"natural\"}}"

-- A range over `endpoint`, and `fn` (lower or upper) of position.
rangeOver : String -> String
rangeOver endpoint = "{\"endpoint\":" ++ endpoint ++ ",\"kind\":\"range\"}"

boundOf : String -> String
boundOf fn = "{\"args\":[" ++ position ++ "],\"fn\":\"" ++ fn ++ "\",\"kind\":\"compute\"}"

-- `fn` of position and `other`.
numericOf : String -> String -> String
numericOf fn other = "{\"args\":[" ++ position ++ "," ++ other ++ "],\"fn\":\"" ++ fn ++ "\",\"kind\":\"compute\"}"

-- A literal of numeric(p, s).
fixedLiteral : String -> String -> String -> String
fixedLiteral p s text = "{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"" ++ text ++ "\",\"type\":" ++ fixed p s ++ "}}"

-- QTI sittings PartStretch: during: g.range(Moment), computed from/end via lower/upper, reached via asMicros with
-- Micros.of(0) refinement literal zero arm.
rangeStretch : String
rangeStretch = "{\"description\":{\"root\":\"Sittings\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Sittings\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[{\"base\":{\"kind\":\"int8\"},\"check\":{\"kind\":\"check\",\"predicate\":{\"arg\":{\"kind\":\"value\"},\"high\":{\"kind\":\"literal\",\"value\":{\"integer\":\"253402300800000000\",\"kind\":\"integer\"}},\"kind\":\"between\",\"low\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}},\"name\":\"Moment\"},{\"base\":{\"kind\":\"numeric\",\"precision\":{\"kind\":\"fixed\",\"precision\":20,\"scale\":0}},\"check\":{\"kind\":\"none\"},\"name\":\"Micros\"}],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"before\",\"type\":{\"kind\":\"refinement\",\"name\":\"Micros\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"during\",\"type\":{\"endpoint\":{\"kind\":\"refinement\",\"name\":\"Moment\"},\"kind\":\"range\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"end\",\"type\":{\"kind\":\"refinement\",\"name\":\"Moment\"},\"writing\":{\"expr\":{\"args\":[{\"attribute\":\"during\",\"kind\":\"field\"}],\"fn\":\"upper\",\"kind\":\"compute\"},\"kind\":\"computed\"}},{\"name\":\"from\",\"type\":{\"kind\":\"refinement\",\"name\":\"Moment\"},\"writing\":{\"expr\":{\"args\":[{\"attribute\":\"during\",\"kind\":\"field\"}],\"fn\":\"lower\",\"kind\":\"compute\"},\"kind\":\"computed\"}},{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"reached\",\"type\":{\"kind\":\"refinement\",\"name\":\"Micros\"},\"writing\":{\"expr\":{\"kind\":\"cond\",\"pred\":{\"arg\":{\"args\":[{\"attribute\":\"before\",\"kind\":\"field\"},{\"arg\":{\"args\":[{\"args\":[{\"args\":[{\"attribute\":\"during\",\"kind\":\"field\"}],\"fn\":\"upper\",\"kind\":\"compute\"},{\"args\":[{\"attribute\":\"during\",\"kind\":\"field\"}],\"fn\":\"lower\",\"kind\":\"compute\"}],\"fn\":\"sub\",\"kind\":\"compute\"},{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}],\"fn\":\"sub\",\"kind\":\"compute\"},\"kind\":\"cast\",\"to\":{\"kind\":\"numeric\",\"precision\":{\"kind\":\"fixed\",\"precision\":20,\"scale\":0}}}],\"fn\":\"add\",\"kind\":\"compute\"},\"high\":{\"kind\":\"literal\",\"value\":{\"integer\":\"10000000000000000000\",\"kind\":\"integer\"}},\"kind\":\"between\",\"low\":{\"kind\":\"literal\",\"value\":{\"integer\":\"-10000000000000000000\",\"kind\":\"integer\"}}},\"whenFalse\":{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"0\",\"type\":{\"kind\":\"refinement\",\"name\":\"Micros\"}}},\"whenTrue\":{\"arg\":{\"arg\":{\"args\":[{\"attribute\":\"before\",\"kind\":\"field\"},{\"arg\":{\"args\":[{\"args\":[{\"args\":[{\"attribute\":\"during\",\"kind\":\"field\"}],\"fn\":\"upper\",\"kind\":\"compute\"},{\"args\":[{\"attribute\":\"during\",\"kind\":\"field\"}],\"fn\":\"lower\",\"kind\":\"compute\"}],\"fn\":\"sub\",\"kind\":\"compute\"},{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}],\"fn\":\"sub\",\"kind\":\"compute\"},\"kind\":\"cast\",\"to\":{\"kind\":\"numeric\",\"precision\":{\"kind\":\"fixed\",\"precision\":20,\"scale\":0}}}],\"fn\":\"add\",\"kind\":\"compute\"},\"kind\":\"cast\",\"to\":{\"kind\":\"numeric\",\"precision\":{\"kind\":\"fixed\",\"precision\":20,\"scale\":0}}},\"kind\":\"cast\",\"to\":{\"kind\":\"refinement\",\"name\":\"Micros\"}}},\"kind\":\"computed\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"PartStretch\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

covering
main : IO ()
main = do
  pg <- assumePg19
  Right cond <- readFile "computed/prior-cond.desc"
    | Left e => do putStrLn ("FAIL computed/prior-cond.desc is unreadable: " ++ show e); exitFailure
  Right sub <- readFile "computed/prior-sub.desc"
    | Left e => do putStrLn ("FAIL computed/prior-sub.desc is unreadable: " ++ show e); exitFailure
  Right stretch <- readFile "computed/stretch.desc"
    | Left e => do putStrLn ("FAIL computed/stretch.desc is unreadable: " ++ show e); exitFailure
  Right ranged <- readFile "../lower/fixtures/range-of.desc"
    | Left e => do putStrLn ("FAIL range-of.desc is unreadable: " ++ show e); exitFailure
  let minus = \n => "{\"args\":[" ++ position ++ "," ++ natural n ++ "],\"fn\":\"sub\",\"kind\":\"compute\"}"
      condOf = \p, t, f => "{\"kind\":\"cond\",\"pred\":" ++ p ++ ",\"whenFalse\":" ++ f ++ ",\"whenTrue\":" ++ t ++ "}"
      between = \x, lo, hi => "{\"arg\":" ++ x ++ ",\"high\":" ++ hi ++ ",\"kind\":\"between\",\"low\":" ++ lo ++ "}"
      cmp = \l, op, r => "{\"kind\":\"compare\",\"left\":" ++ l ++ ",\"op\":\"" ++ op ++ "\",\"right\":" ++ r ++ "}"
      theCond = condOf (cmp position "eq" (natural "0")) (natural "0") (minus "1")
      castAt = \a => "{\"arg\":{\"atom\":1,\"attribute\":\"" ++ a ++ "\",\"kind\":\"attribute\"},\"kind\":\"cast\",\"to\":{\"kind\":\"int8\"}}"
      guardOf = \l, op, r => "\"selection\":[" ++ cmp (castAt l) op (castAt r) ++ "]"
      theGuard = guardOf "at" "lt" "end"
      int8Lit = \t => "{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"" ++ t ++ "\",\"type\":{\"kind\":\"int8\"}}}"
      cases =
        [ ("rangeOf(at, end) where the selection states lt(cast(int8, at), cast(int8, end)), and rangeOf(at, at + 1): admitted",
            (answer pg) (trim ranged), "admitted")
        , ("rangeOf(at, end) where no guard states at below end may be empty: refused GZ0520, never a range of no value",
            (answer pg) (replaceFirst theGuard "\"selection\":[]" (trim ranged)), "GZ0520")
        , ("le(at, end) leaves at = end, the empty range [at, at): refused GZ0520",
            (answer pg) (replaceFirst theGuard (guardOf "at" "le" "end") (trim ranged)), "GZ0520")
        , ("lt(end, at) states the other order: refused GZ0520",
            (answer pg) (replaceFirst theGuard (guardOf "end" "lt" "at") (trim ranged)), "GZ0520")
        , ("gt(end, at) states at below end as lt(at, end) does: admitted",
            (answer pg) (replaceFirst theGuard (guardOf "end" "gt" "at") (trim ranged)), "admitted")
        , ("rangeOf(at, at + 0) is empty: refused GZ0520",
            (answer pg) (replaceFirst (int8Lit "1") (int8Lit "0") (trim ranged)), "GZ0520")
        , ("position - 1 where position is not 0 is a natural: cond(position = 0, 0, position - 1) is admitted",
            (answer pg) (trim cond), "admitted")
        , ("position - 1 unguarded may be -1: refused GZ0205, not admitted", (answer pg) (trim sub), "GZ0205")
        , ("position - 2 where position is not 0 may be -1 (position 1): refused at the arm, never an internal error",
            (answer pg) (replaceFirst theCond (condOf (cmp position "eq" (natural "0")) (natural "0") (minus "2")) (trim cond)), "GZ0205")
        , ("the guard read where it holds, the literal first: cond(0 < position, position - 1, 0) is admitted",
            (answer pg) (replaceFirst theCond (condOf (cmp (natural "0") "lt" position) (minus "1") (natural "0")) (trim cond)), "admitted")
        , ("the guard's other arm knows nothing of it: cond(position > 0, 0, position - 1) is refused GZ0205",
            (answer pg) (replaceFirst theCond (condOf (cmp position "gt" (natural "0")) (natural "0") (minus "1")) (trim cond)), "GZ0205")
        , ("a sum's tag of a natural is refused GZ0238 at its argument, never an internal error",
            (answer pg) (replaceFirst theCond ("{\"arg\":" ++ position ++ ",\"kind\":\"sumTag\"}") (trim cond)), "GZ0238")
        , ("a between whose bound is a bool beside a natural is refused, never an internal error",
            refusedOnly ((answer pg) (replaceFirst theCond (condOf (between position (cmp position "eq" (natural "0")) (natural "5")) (natural "0") (natural "1")) (trim cond))), "refused")
        , ("numeric(4, 2) + numeric(4, 2) is numeric(5, 2): stored in numeric(5, 2), admitted",
            (answer pg) (numericSeq (fixed "5" "2") (numericOf "add" position) (trim sub)), "admitted")
        , ("and in numeric(6, 3), which holds it unrounded (a cast that neither rounds nor raises), admitted",
            (answer pg) (numericSeq (fixed "6" "3") (numericOf "add" position) (trim sub)), "admitted")
        , ("never in numeric(4, 2): 99.99 + 99.99 would raise 22003, refused GZ0205",
            (answer pg) (numericSeq (fixed "4" "2") (numericOf "add" position) (trim sub)), "GZ0205")
        , ("never in numeric(5, 1): 0.01 + 0.01 would round, refused GZ0205",
            (answer pg) (numericSeq (fixed "5" "1") (numericOf "add" position) (trim sub)), "GZ0205")
        , ("numeric(4, 2) * numeric(4, 2) is numeric(8, 4), admitted there",
            (answer pg) (numericSeq (fixed "8" "4") (numericOf "mul" position) (trim sub)), "admitted")
        , ("numeric(4, 2) + numeric(12, 3) meet at numeric(12, 3) (numeric(4, 2) fits it): numeric(13, 3), admitted there",
            (answer pg) (numericSeq (fixed "13" "3") (numericOf "add" (fixedLiteral "12" "3" "1.000")) (trim sub)), "admitted")
        , ("a quotient's display scale its values decide (numeric of no typmod): never in numeric(10, 2), refused GZ0205",
            (answer pg) (numericSeq (fixed "10" "2") (numericOf "div" (fixedLiteral "4" "2" "2.00")) (trim sub)), "GZ0205")
        -- qti-pie's PartStretch.reached (QTI A-ledger): asMicros(before + cast(numeric(20, 0), to - from - 1)), `from` and
        -- `to` Moments (int8 checked within [0, clockTop]), `before` a Micros (numeric(20, 0), unchecked)
        , ("a span of two checked Moments, cast to numeric(20, 0), added to a Micros and cast back under a between guard on that sum, is admitted (no GZ0520)",
            (answer pg) (trim stretch), "admitted")
        , ("the same span of Moments with no check: to - from may leave int8, refused GZ0520",
            oneCode ((answer pg) (replaceFirst "\"check\":{\"kind\":\"check\",\"predicate\":{\"arg\":{\"kind\":\"value\"},\"high\":{\"kind\":\"literal\",\"value\":{\"integer\":\"253402300800000000\",\"kind\":\"integer\"}},\"kind\":\"between\",\"low\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}}" "\"check\":{\"kind\":\"none\"}" (trim stretch))), "GZ0520")
        , ("a guard wider than numeric(20, 0) holds proves no cast of the sum into it, refused GZ0520",
            oneCode ((answer pg) (replaceFirst "\"high\":{\"kind\":\"literal\",\"value\":{\"integer\":\"10000000000000000000\"" "\"high\":{\"kind\":\"literal\",\"value\":{\"integer\":\"100000000000000000000\"" (trim stretch))), "GZ0520")
        , ("upper of a range is a value (every range is bounded and non-empty): Blueprint's PartStretch, admitted",
            (answer pg) (typedSeq (rangeOver "{\"kind\":\"int8\"}") "{\"kind\":\"int8\"}" (boundOf "upper") (trim sub)), "admitted")
        , ("lower of a range of dates is a date, admitted",
            (answer pg) (typedSeq (rangeOver "{\"kind\":\"date\"}") "{\"kind\":\"date\"}" (boundOf "lower") (trim sub)), "admitted")
        , ("negative control: upper of an int8 range is no date, refused GZ0205",
            (answer pg) (typedSeq (rangeOver "{\"kind\":\"int8\"}") "{\"kind\":\"date\"}" (boundOf "upper") (trim sub)), "GZ0205")
        , ("greatest(position - 1, 0) is at least 0, so its cast to a natural is total: QTI ledger's PartClock.prior, admitted",
            (answer pg) (typedSeq "{\"kind\":\"natural\"}" "{\"kind\":\"natural\"}" (clampedPrior "greatest") (trim sub)), "admitted")
        , ("negative control: least(position - 1, 0) may be -1 (position 0), so its cast to a natural is refused GZ0520",
            (answer pg) (typedSeq "{\"kind\":\"natural\"}" "{\"kind\":\"natural\"}" (clampedPrior "least") (trim sub)), "GZ0520")
        -- Guarded NumericIntegral casts: combining AtLeast + AtMost on an Unbounded NumericIntegral into Between lo hi
        , ("guarded NumericIntegral in [-10^19, 10^19] cast to numeric(20, 0): admitted",
            (answer pg) (nonKeyTypedSeq "{\"kind\":\"numeric\",\"precision\":{\"kind\":\"integral\"}}" (fixed "20" "0")
              (condOf (between position "{\"kind\":\"literal\",\"value\":{\"integer\":\"-10000000000000000000\",\"kind\":\"integer\"}}"
                                        "{\"kind\":\"literal\",\"value\":{\"integer\":\"10000000000000000000\",\"kind\":\"integer\"}}")
                      ("{\"arg\":" ++ position ++ ",\"kind\":\"cast\",\"to\":" ++ fixed "20" "0" ++ "}")
                      (fixedLiteral "20" "0" "0")) (trim sub)), "admitted")
        , ("guarded NumericIntegral in [-999, 999] cast to numeric(5, 2) fits 10^(p-s) unrounded: admitted",
            (answer pg) (nonKeyTypedSeq "{\"kind\":\"numeric\",\"precision\":{\"kind\":\"integral\"}}" (fixed "5" "2")
              (condOf (between position "{\"kind\":\"literal\",\"value\":{\"integer\":\"-999\",\"kind\":\"integer\"}}"
                                        "{\"kind\":\"literal\",\"value\":{\"integer\":\"999\",\"kind\":\"integer\"}}")
                      ("{\"arg\":" ++ position ++ ",\"kind\":\"cast\",\"to\":" ++ fixed "5" "2" ++ "}")
                      (fixedLiteral "5" "2" "0.00")) (trim sub)), "admitted")
        , ("negative control: guarded NumericIntegral in [-1000, 1000] overflows numeric(5, 2): refused GZ0520",
            (answer pg) (nonKeyTypedSeq "{\"kind\":\"numeric\",\"precision\":{\"kind\":\"integral\"}}" (fixed "5" "2")
              (condOf (between position "{\"kind\":\"literal\",\"value\":{\"integer\":\"-1000\",\"kind\":\"integer\"}}"
                                        "{\"kind\":\"literal\",\"value\":{\"integer\":\"1000\",\"kind\":\"integer\"}}")
                      ("{\"arg\":" ++ position ++ ",\"kind\":\"cast\",\"to\":" ++ fixed "5" "2" ++ "}")
                      (fixedLiteral "5" "2" "0.00")) (trim sub)), "GZ0520")
        , ("negative control: guarded NumericAny in [-10^19, 10^19] may have fractions, never CastTotal to numeric(20, 0): refused GZ0520",
            (answer pg) (nonKeyTypedSeq "{\"kind\":\"numeric\",\"precision\":{\"kind\":\"any\"}}" (fixed "20" "0")
              (condOf (between position "{\"kind\":\"literal\",\"value\":{\"integer\":\"-10000000000000000000\",\"kind\":\"integer\"}}"
                                        "{\"kind\":\"literal\",\"value\":{\"integer\":\"10000000000000000000\",\"kind\":\"integer\"}}")
                      ("{\"arg\":" ++ position ++ ",\"kind\":\"cast\",\"to\":" ++ fixed "20" "0" ++ "}")
                      (fixedLiteral "20" "0" "0")) (trim sub)), "GZ0520")
        , ("negative control: half-bounded NumericIntegral (>= -10^19 only) stays Unbounded: refused GZ0520",
            (answer pg) (nonKeyTypedSeq "{\"kind\":\"numeric\",\"precision\":{\"kind\":\"integral\"}}" (fixed "20" "0")
              (condOf (cmp position "ge" "{\"kind\":\"literal\",\"value\":{\"integer\":\"-10000000000000000000\",\"kind\":\"integer\"}}")
                      ("{\"arg\":" ++ position ++ ",\"kind\":\"cast\",\"to\":" ++ fixed "20" "0" ++ "}")
                      (fixedLiteral "20" "0" "0")) (trim sub)), "GZ0520")
        -- QTI sittings PartStretch: g.range(Moment) with lower/upper computed columns + asMicros carrying Micros.of(0)
        , ("PartStretch with g.range(Moment) lower/upper bounds and asMicros Micros.of(0) zero arm: admitted (no GZ0090 or GZ0205)",
            (answer pg) rangeStretch, "admitted")
        , ("negative control: PartStretch whenFalse decayed from Micros literal to base numeric(20, 0) literal: refused GZ0205",
            (answer pg) (replaceFirst "\"whenFalse\":{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"0\",\"type\":{\"kind\":\"refinement\",\"name\":\"Micros\"}}}"
                                      ("\"whenFalse\":" ++ fixedLiteral "20" "0" "0") rangeStretch), "GZ0205")
        , ("negative control: Moment.of(-1) outside checked refinement [0, clockTop]: refused GZ0206",
            (answer pg) (replaceFirst "{\"args\":[{\"attribute\":\"during\",\"kind\":\"field\"}],\"fn\":\"upper\",\"kind\":\"compute\"}"
                                      "{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"-1\",\"type\":{\"kind\":\"refinement\",\"name\":\"Moment\"}}}" rangeStretch), "GZ0206")
        , ("negative control: PartStretch over unchecked Moment range may overflow int8 on upper(during) - lower(during): refused GZ0520",
            oneCode ((answer pg) (replaceFirst "\"check\":{\"kind\":\"check\",\"predicate\":{\"arg\":{\"kind\":\"value\"},\"high\":{\"kind\":\"literal\",\"value\":{\"integer\":\"253402300800000000\",\"kind\":\"integer\"}},\"kind\":\"between\",\"low\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}}" "\"check\":{\"kind\":\"none\"}" rangeStretch)), "GZ0520") ]
  results <- traverse (\(l, got, want) => do
               let ok = got == want
               putStrLn ((if ok then "ok   " else "FAIL ") ++ l ++ (if ok then "" else "\n     want " ++ want ++ "\n     got  " ++ got))
               pure ok) cases
  if all id results then putStrLn (show (length results) ++ " guarded computed checks hold") else exitFailure
