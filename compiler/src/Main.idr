||| `grizzle-compile`, the engine: it reads lines from standard input, each one request,
||| and for each writes exactly one answer line to standard output, flushed, in order; at the end of its input it
||| exits 0. One run of `grizzle generate` sends one request and closes the pipe; the editor's resident loop keeps it
||| open. The two are one protocol, so there is no flag: the engine takes no argument, reads no environment variable
||| and opens no file. Everything it computes is `Pipeline.answer`, a pure function of the request's bytes.
|||
||| Lines are framed on the byte 0x0A over the raw bytes of the pipe, never through a C string: a request's bytes
||| reach `readRequestBuf` as they were sent, so a NUL or an invalid UTF-8 sequence is refused there (`Unreadable`), never
||| truncated or replaced on the way in.
module Main

import Data.Buffer
import System
import System.File
import Grizzle.Base.Bytes
import Grizzle.PgAxiom
import Grizzle.Compile.Pipeline
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer

%default total

%foreign "scheme:standard-input-port"
prim__stdinPort : PrimIO AnyPtr

-- Read 1..max raw bytes from the binary stdin port into `bv` at offset 0 without waiting past what one read(2)
-- delivers (safe on open resident pipes); returns >0 bytes read, 0 on EOF, or -1 on I/O error.
%foreign "scheme:(lambda (p bv n) (guard (e (#t -1)) (let ((r (get-bytevector-some! p bv 0 n))) (if (eof-object? r) 0 r))))"
prim__readSome : AnyPtr -> Buffer -> Int -> PrimIO Int

-- Return the first index `i` in `[off .. lim)` where `bv[i] == 10` (0x0A), or -1 if none.
%foreign "scheme:(lambda (bv off lim) (let loop ((i off)) (if (fx>= i lim) -1 (if (fx= (bytevector-u8-ref bv i) 10) i (loop (fx+ i 1))))))"
prim__findNewline : Buffer -> Int -> Int -> PrimIO Int

chunkSize : Int
chunkSize = 65536

||| The answer line of one request line (its immutable flat bytes, without the terminating 0x0A).
answerLineBuf : (0 pg : Pg19Assumed) -> ByteBuf -> String
answerLineBuf pg line =
  case readRequestBuf line of
    ReadRequest req     => printAnswer (answer pg req)
    RequestUnreadable u => printAnswer (AnswerUnreadable u)

||| Writes the engine's own fault to standard error and exits 70: the command line reports it as `GZ0920` with this
||| text. No answer is written after a fault.
fault : String -> IO a
fault msg = do
  _ <- fPutStrLn stderr ("grizzle-compile: " ++ msg)
  exitWith (ExitFailure 70)

||| Writes one answer line and flushes it, checking the flush: on a pipe, stdio writes a short line only inside
||| `fflush`, whose failure `fflush` itself does not return, so the stream's error flag is read after it.
writeAnswer : String -> IO ()
writeAnswer text = do
  Right () <- fPutStr stdout text
    | Left err => fault ("writing standard output: " ++ show err)
  Right () <- fPutStr stdout "\n"
    | Left err => fault ("writing standard output: " ++ show err)
  fflush stdout
  failed <- fileError stdout
  if failed then fault "flushing standard output failed" else pure ()

||| Accumulated raw chunks of the line currently being read, newest first, each with its exact byte length.
Pending : Type
Pending = List (Buffer, Int)

copyChunks : Buffer -> Int -> List (Buffer, Int) -> IO Int
copyChunks _ off [] = pure off
copyChunks dst off ((src, n) :: rest) = do
  copyData src 0 n dst off
  copyChunks dst (off + n) rest

||| Assemble one complete line from `pending` (newest first) followed by `tailBuf[tailOff .. tailOff + tailLen)` into a
||| fresh immutable `ByteBuf`.
assembleLine : Pending -> Int -> Buffer -> Int -> Int -> IO ByteBuf
assembleLine pending pendingBytes tailBuf tailOff tailLen = do
  let totalLen = pendingBytes + tailLen
  Just lineBuf <- newBuffer totalLen
    | Nothing => fault "allocating the request buffer"
  off <- copyChunks lineBuf 0 (reverse pending)
  if tailLen > 0 then copyData tailBuf tailOff tailLen lineBuf off else pure ()
  freezeBuffer lineBuf totalLen

||| Process bytes `[off .. lim)` in `readBuf`, answering every complete 0x0A-terminated line and returning any
||| remaining unterminated bytes appended onto `pending`.
drainSlice : (0 pg : Pg19Assumed) -> Buffer -> Nat -> Int -> Int -> Pending -> Int -> IO (Pending, Int)
drainSlice _ _ Z _ _ pending pendingBytes = pure (pending, pendingBytes)
drainSlice pg readBuf (S fuel) off lim pending pendingBytes =
  if off >= lim then pure (pending, pendingBytes)
  else do
    nl <- primIO (prim__findNewline readBuf off lim)
    if nl >= 0
      then do
        line <- assembleLine pending pendingBytes readBuf off (nl - off)
        writeAnswer (answerLineBuf pg line)
        drainSlice pg readBuf fuel (nl + 1) lim [] 0
      else do
        let remLen = lim - off
        Just saved <- newBuffer remLen
          | Nothing => fault "allocating a chunk buffer"
        copyData readBuf off remLen saved 0
        pure ((saved, remLen) :: pending, pendingBytes + remLen)

||| The read-answer loop. It ends when standard input does: the one point where the engine cannot bound its run by its
||| input's structure, since the pipe's length is the command line's to choose, so it is `covering`, never `partial`
||| (lead's ruling G19); each turn is total.
covering
serve : (0 pg : Pg19Assumed) -> AnyPtr -> Buffer -> Pending -> Int -> IO ()
serve pg port readBuf pending pendingBytes = do
  got <- primIO (prim__readSome port readBuf chunkSize)
  if got > 0
    then do
      (nextPending, nextBytes) <- drainSlice pg readBuf (S (cast {to = Nat} got)) 0 got pending pendingBytes
      serve pg port readBuf nextPending nextBytes
    else if got == 0
      then case pending of
        []       => pure ()
        (_ :: _) => fault "standard input ended inside a request line (no terminating newline)"
      else fault "reading standard input failed"

covering
main : IO ()
main = do
  args <- getArgs
  case args of
    [_] => do
      pg <- assumePg19
      port <- primIO prim__stdinPort
      Just readBuf <- newBuffer chunkSize
        | Nothing => fault "allocating the read buffer"
      serve pg port readBuf [] 0
    _ => fault "grizzle-compile takes no argument"
