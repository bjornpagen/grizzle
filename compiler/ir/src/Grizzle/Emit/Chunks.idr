||| Which chunks a generated module carries: exactly those it calls and those they call in turn, in table order, so a
||| module declares every chunk it uses once and none it does not (Grizzle.Emit.Runtime's `Chunk`, Grizzle.Emit.ChunkText's
||| text and dependencies).
module Grizzle.Emit.Chunks

import Data.List
import Grizzle.Emit.Runtime
import Grizzle.Emit.ChunkText

%default total

||| The chunks one chunk calls.
export
anyNeeds : AnyChunk -> List AnyChunk
anyNeeds (MkAnyChunk c) = chunkNeeds c

-- One round of the closure: every name, and the names of every chunk the named ones call.
grow : List String -> List String
grow names = nub (names ++ concatMap (map anyChunkName . anyNeeds) (filter (\c => elem (anyChunkName c) names) allChunks))

-- The round applied as many times as there are chunks: a dependency path visits each chunk at most once, so that many
-- steps reach every chunk any path reaches.
closeOver : Nat -> List String -> List String
closeOver Z names = names
closeOver (S k) names = closeOver k (grow names)

||| The chunks a module carries, given the ones it calls: those and every chunk they reach through their calls, each
||| once, in table order (allChunks). A call of a chunk no file declares cannot be stated (Chunk is closed), so the
||| set is exact. At most c steps of O(c^2) name comparisons for the table's c chunks: microseconds for c = 50.
export
chunksOf : List AnyChunk -> List AnyChunk
chunksOf used =
  let reached = closeOver (length allChunks) (map anyChunkName used) in
  filter (\c => elem (anyChunkName c) reached) allChunks
