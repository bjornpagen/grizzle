/**
 * GRADE's qti installation, version A, under the explicit key `qti` (PS-1280's timeback history, the one v1 history
 * converted): QTI's Next schema, test/fixtures/consumers/qti/timeback.schema.ts (CONSUMER-QTI's), which the GRADE run
 * copies in beside this file as is, so GRADE holds no copy of it. The key is the target contract's; a command line
 * that refuses the setting fails GRADE's qti cases, owned by NEXT-TOOLS.
 */

export default { key: "qti", modules: ["timeback.schema.ts"] }
