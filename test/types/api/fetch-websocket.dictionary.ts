import { dictionary } from "@bjornpagen/testing/dictionary"
import { fetchWebSocketBoxItems } from "#test/types/api/fetch-websocket.ts"

/** The box: the upgrade's headers given, given as none, and left out. */
export const fetchWebSocketBox = dictionary(fetchWebSocketBoxItems)
