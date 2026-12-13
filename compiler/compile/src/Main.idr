||| `grizzle-compile`, the engine (docs/engine.md section 1): it reads lines from standard input, each one request,
||| and for each writes exactly one answer line to standard output, flushed, in order; at the end of its input it
||| exits 0. One run of `grizzle generate` sends one request and closes the pipe; the editor's resident loop keeps it
||| open. The two are one protocol, so there is no flag: the engine takes no argument, reads no environment variable
||| and opens no file. Everything it computes is `Pipeline.answer`, a pure function of the request's bytes.
|||
||| Lines are framed on the byte 0x0A over the raw bytes of the pipe, never through a C string: a request's bytes
||| reach `readRequest` as they were sent, so a NUL or an invalid UTF-8 sequence is refused there (`Unreadable`), never
||| truncated or replaced on the way in.
module Main

import Data.Buffer
import System
import System.File
import System.File.Buffer
import Grizzle.Base.Bytes
import Grizzle.PgAxiom
import Grizzle.Compile.Pipeline
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer

%default total

||| The answer line of one request line (its bytes, without the terminating 0x0A).
answerLineOf : (0 pg : Pg19Assumed) -> Bytes -> String
answerLineOf pg line =
  case readRequest line of
    ReadRequest req     => printAnswer (answer pg req)
    RequestUnreadable u => printAnswer (AnswerUnreadable u)

||| Writes the engine's own fault to standard error and exits 70: the command line reports it as `GZ0920` with this
||| text (docs/engine.md section 1). No answer is written after a fault.
fault : String -> IO a
fault msg = do
  _ <- fPutStrLn stderr ("grizzle-compile: " ++ msg)
  exitWith (ExitFailure 70)

||| Writes one answer line and flushes it, checking the flush: on a pipe, stdio writes a short line only inside
||| `fflush`, whose failure `fflush` itself does not return, so the stream's error flag is read after it.
writeAnswer : String -> IO ()
writeAnswer text = do
  Right () <- fPutStr stdout (text ++ "\n")
    | Left err => fault ("writing standard output: " ++ show err)
  fflush stdout
  failed <- fileError stdout
  if failed then fault "flushing standard output failed" else pure ()

||| The bytes of the line being read, newest first.
Pending : Type
Pending = List Bits8

||| What one turn of the loop leaves: more input to read, with the line pending so far, or the end of input reached
||| cleanly (every request answered).
data Turn : Type where
  Continue : Pending -> Turn
  Finished : Turn

||| One turn: one byte from standard input. A 0x0A ends the pending line, which is answered; any other byte extends
||| it. The byte is read by `fread` of one byte from stdio's buffered stream: stdio refills its buffer with whatever
||| one `read(2)` returns, so a request shorter than any fixed block is never waited past (a block-sized `fread`
||| would wait for a full block and hang the resident loop on every request). At end of input, unterminated bytes
||| are a truncated request, and a read error (`fread` reports it as end of input) is a fault: neither is answered.
readByte : (0 pg : Pg19Assumed) -> Buffer -> Pending -> IO Turn
readByte pg buf pending = do
  Right got <- readBufferData stdin buf 0 1
    | Left err => fault ("reading standard input: " ++ show err)
  if got > 0
    then do
      b <- getBits8 buf 0
      if b == 10
        then do
          writeAnswer (answerLineOf pg (bytesFromList (reverse pending)))
          pure (Continue [])
        else pure (Continue (b :: pending))
    else do
      failed <- fileError stdin
      if failed then fault "reading standard input failed" else
        case pending of
          []       => pure Finished
          (_ :: _) => fault "standard input ended inside a request line (no terminating newline)"

||| The read-answer loop. It ends when standard input does: the one point where the engine cannot bound its run by its
||| input's structure, since the pipe's length is the command line's to choose, so it is `covering`, never `partial`
||| (lead's ruling G19); each turn is total.
covering
serve : (0 pg : Pg19Assumed) -> Buffer -> Pending -> IO ()
serve pg buf pending = do
  next <- readByte pg buf pending
  case next of
    Continue rest => serve pg buf rest
    Finished      => pure ()

covering
main : IO ()
main = do
  args <- getArgs
  case args of
    [_] => do
      pg <- assumePg19
      Just buf <- newBuffer 1
        | Nothing => fault "allocating the read buffer"
      serve pg buf []
    _ => fault "grizzle-compile takes no argument (docs/engine.md section 1)"
