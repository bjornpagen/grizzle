/**
 * The one TLS policy of every network connection, which no setting weakens: TLS 1.3 alone, the key exchange
 * X25519MLKEM768 alone, the hybrid of X25519 and ML-KEM-768 (OpenSSL 3.5's, which Node 26 carries), and the TLS 1.3
 * ciphersuites TLS_AES_256_GCM_SHA384 and TLS_CHACHA20_POLY1305_SHA256 alone. It is a secure context's own setting:
 * Node's tls.connect reads the version, group and cipher options only when it makes the context itself, and ignores
 * them beside a context it is given, so the context every connection verifies with (config.ts, `authority`) is made
 * under it, and the options a connection is opened with restate it.
 */
export const tlsPolicy = {
	minVersion: "TLSv1.3",
	maxVersion: "TLSv1.3",
	ecdhCurve: "X25519MLKEM768",
	ciphers: "TLS_AES_256_GCM_SHA384:TLS_CHACHA20_POLY1305_SHA256"
} as const
