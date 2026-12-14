/**
 * GRADE's metis installation, version A: a fresh Next-native install under the explicit key `metis` (CUTOVER-3: metis's
 * v1 history is purged, never adopted; its Qti, QtiTraits and Rubrics levels become metis_<level>, objects distinct
 * from qti's). The key is the target contract's explicit installation key; a command line that refuses the setting
 * fails GRADE's metis cases, owned by NEXT-TOOLS.
 */

export default { key: "metis", modules: ["qti.schema.ts"] }
