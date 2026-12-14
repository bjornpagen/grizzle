/**
 * GRADE's analytics installation, version A: a fresh Next-native install under the explicit key `analytics` (CUTOVER-3:
 * old analytics was never installed, so nothing of it is adopted). The key is the target contract's; a command line
 * that refuses the setting fails GRADE's analytics cases, owned by NEXT-TOOLS.
 */

export default { key: "analytics", modules: ["warehouse.schema.ts"] }
