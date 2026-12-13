# Verdicts: t-utf8

Status: exhausted (v2 exhausted at length, no Neon answer; reviewed by NCUT-b04 alone) | Neon answers used: none | Cost: $0.00

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Holds | decode.ts reads bytes only through a fatal TextDecoder (WHATWG UTF-8 decoder refuses overlongs, encoded surrogates, > U+10FFFF and truncated sequences); utf8Chunks streams one decoder (stream: true) so a sequence cut across chunks is carried, and end() refuses a cut tail; a refusal stops the reader for good. |
| 2 | Holds | ignoreBOM: true keeps U+FEFF; writeUtf8/widthAt encode each scalar in its one UTF-8 form (surrogate pairs as 4 bytes), utf8Length counts the same; chunksOf cuts only where no surrogate pair parts (pairSafe) and checks each chunk well-formed. |
| 3 | Holds | base64Bytes accepts whole groups of the standard alphabet with at most two trailing '=' and only where toBase64 of the result reproduces the text (padding bits zero, no whitespace, no other alphabet); framing writes each field's length as a 64-bit big-endian word, injective. |

## Findings

None: every question Holds on the code read (see the table).
