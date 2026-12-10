import { Buffer } from "node:buffer"
import { generateKeyPairSync, sign } from "node:crypto"
import { Duplex, type DuplexOptions } from "node:stream"
import { createSecureContext, type SecureContext, TLSSocket } from "node:tls"
import { Array as Arr, String as Str } from "effect"
import type { PgSocket } from "#adapter/types/driver.ts"
import type { DirectTlsTransport } from "#adapter/types/layer.ts"

/**
 * TLS that a test terminates itself, in memory, on grizzle's public transport: a test's own certificate authority and a
 * server certificate it signs, and an endpoint whose every connection is a pair of streams in memory, the client's end
 * a socket the driver connects (PgSocket), the server's end answering the SSLRequest with S and terminating
 * verify-full TLS. grizzle reaches it as it reaches any server (memoryTransport), its CA given as `ca`, so a test's
 * protocol tap or fake server sits behind the same SSLRequest and verify-full TLS every connection makes.
 *
 * In memory, a byte one end's stream writes reaches the other end in the same call, and through the TLS over it the
 * driver reads it there. But a TLS socket writes one chunk at a time: a write made while an earlier one is unfinished,
 * whose completion comes a turn after its bytes went out, waits for it. So the driver has read a TLS write's bytes
 * once that write's callback has run, and a test that counts what it let through counts it then (wire-tap.ts).
 *
 * A DER element: its tag, its length (short form below 128, long form from it), and its content.
 */
const der = (tag: number, content: Uint8Array): Buffer => {
	const length: Array<number> = []
	for (let rest = content.length; rest > 0; rest = Math.floor(rest / 256)) {
		length.unshift(rest % 256)
	}
	const head = content.length < 0x80 ? [content.length] : [0x80 | length.length, ...length]
	return Buffer.concat([Buffer.from([tag, ...head]), content])
}

const sequence = (parts: ReadonlyArray<Uint8Array>): Buffer => der(0x30, Buffer.concat(parts))

const ascii = (text: string): Buffer => Buffer.from(text, "latin1")

/** The OID 1.2.840.10045.4.3.2, ecdsa-with-SHA256 (RFC 5758 section 3.2), as its DER element. */
const ecdsaWithSha256 = Buffer.from([0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02])

/** The OID 2.5.4.3, commonName (RFC 5280 appendix A.1), as its DER element. */
const commonName = Buffer.from([0x06, 0x03, 0x55, 0x04, 0x03])

/** The OID 2.5.29.17, subjectAltName (RFC 5280 section 4.2.1.6), as its DER element. */
const subjectAltName = Buffer.from([0x06, 0x03, 0x55, 0x1d, 0x11])

/** The OID 2.5.29.19, basicConstraints (RFC 5280 section 4.2.1.9), as its DER element. */
const basicConstraints = Buffer.from([0x06, 0x03, 0x55, 0x1d, 0x13])

/** DER's TRUE. */
const derTrue = Buffer.from([0x01, 0x01, 0xff])

/** A certificate's version, v3: [0] EXPLICIT INTEGER 2. */
const version3 = der(0xa0, der(0x02, Buffer.from([0x02])))

/** The signature algorithm of every certificate here: ecdsa-with-SHA256, with no parameters. */
const signatureAlgorithm = sequence([ecdsaWithSha256])

/** A Name of one relative distinguished name, its common name `name`. */
const nameOf = (name: string): Buffer =>
	sequence([der(0x31, sequence([commonName, der(0x0c, Buffer.from(name, "utf8"))]))])

/** From 2000-01-01 to 2049-12-31, UTCTime's last year: a validity no test outlives, read from no clock. */
const validity = sequence([der(0x17, ascii("000101000000Z")), der(0x17, ascii("491231235959Z"))])

/** An extension: its OID, critical or not, and its value's DER, wrapped in an OCTET STRING. */
const extension = (oid: Buffer, critical: boolean, value: Buffer): Buffer =>
	sequence(critical ? [oid, derTrue, der(0x04, value)] : [oid, der(0x04, value)])

/** A P-256 key pair: its SubjectPublicKeyInfo in DER, and its private key in PKCS #8 PEM. */
const keyPair = () =>
	generateKeyPairSync("ec", {
		namedCurve: "prime256v1",
		publicKeyEncoding: { type: "spki", format: "der" },
		privateKeyEncoding: { type: "pkcs8", format: "pem" }
	})

/**
 * A certificate (RFC 5280 section 4.1): `serial`, issued by `issuer` to `subject`, whose key is `spki`, with
 * `extensions`, signed with the issuer's private key `signer`.
 */
const certificate = (options: {
	readonly serial: number
	readonly issuer: Buffer
	readonly subject: Buffer
	readonly spki: Buffer
	readonly extensions: ReadonlyArray<Buffer>
	readonly signer: string
}): Buffer => {
	const tbs = sequence([
		version3,
		der(0x02, Buffer.from([options.serial])),
		signatureAlgorithm,
		options.issuer,
		validity,
		options.subject,
		options.spki,
		der(0xa3, sequence(options.extensions))
	])
	const signature = sign("sha256", tbs, options.signer)
	return sequence([
		tbs,
		signatureAlgorithm,
		der(0x03, Buffer.concat([Buffer.from([0x00]), signature]))
	])
}

/** A certificate's DER as PEM text. */
const pem = (certificateDer: Buffer): string => {
	const text = certificateDer.toString("base64")
	const lines: Array<string> = []
	for (let at = 0; at < text.length; at += 64) {
		lines.push(Str.slice(at, at + 64)(text))
	}
	return `-----BEGIN CERTIFICATE-----\n${Arr.join(lines, "\n")}\n-----END CERTIFICATE-----\n`
}

/**
 * What a test's TLS endpoint presents: its CA's certificate, which a client verifies against as `ca`, the name its
 * server certificate carries, which a client verifies as `servername`, and the server's context.
 */
interface TlsMaterial {
	readonly ca: string
	readonly servername: string
	readonly context: SecureContext
	/** The server's context under `profile`'s TLS options, beside its key and certificate (ServerProfile). */
	readonly contextUnder: (profile: ServerProfile) => SecureContext
}

/**
 * The TLS a test's server offers: its versions, key exchange groups and ciphersuites as Node's TLS options name them,
 * and its ALPN protocols, none where it selects no protocol. The policy's own (policyServer) meets grizzle's TLS policy;
 * a weaker one lacks some part of it.
 */
export interface ServerProfile {
	readonly minVersion: "TLSv1.2" | "TLSv1.3"
	readonly maxVersion: "TLSv1.2" | "TLSv1.3"
	readonly ecdhCurve: string
	readonly ciphers: string
	readonly alpn: ReadonlyArray<string>
}

/** A server that meets grizzle's TLS policy: TLS 1.3, X25519MLKEM768, both policy ciphersuites, ALPN postgresql. */
export const policyServer: ServerProfile = {
	minVersion: "TLSv1.3",
	maxVersion: "TLSv1.3",
	ecdhCurve: "X25519MLKEM768",
	ciphers: "TLS_AES_256_GCM_SHA384:TLS_CHACHA20_POLY1305_SHA256",
	alpn: ["postgresql"]
}

/**
 * A fresh certificate authority, and a server certificate it signs for `servername` (a DNS name, its only
 * subjectAltName), both P-256 with ECDSA-SHA256, and the server's TLS context presenting it.
 */
export const tlsMaterial = (servername: string): TlsMaterial => {
	const authority = keyPair()
	const authorityName = nameOf("grizzle test CA")
	const caDer = certificate({
		serial: 1,
		issuer: authorityName,
		subject: authorityName,
		spki: authority.publicKey,
		extensions: [extension(basicConstraints, true, sequence([derTrue]))],
		signer: authority.privateKey
	})
	const server = keyPair()
	const serverDer = certificate({
		serial: 2,
		issuer: authorityName,
		subject: nameOf(servername),
		spki: server.publicKey,
		extensions: [extension(subjectAltName, false, sequence([der(0x82, ascii(servername))]))],
		signer: authority.privateKey
	})
	const cert = pem(serverDer)
	const contextUnder = (profile: ServerProfile): SecureContext =>
		createSecureContext({
			key: server.privateKey,
			cert,
			minVersion: profile.minVersion,
			maxVersion: profile.maxVersion,
			ecdhCurve: profile.ecdhCurve,
			ciphers: profile.ciphers
		})
	return {
		ca: pem(caDer),
		servername,
		context: contextUnder(policyServer),
		contextUnder
	}
}

/**
 * The client's end of a connection in memory: a socket pg connects, whose connect reports the connection on the next
 * turn, once the server's end is accepted, and whose no-delay, keep-alive and ref are nothing in memory.
 */
class MemorySocket extends Duplex implements PgSocket {
	readonly #connected: () => void

	constructor(options: DuplexOptions, connected: () => void) {
		super(options)
		this.#connected = connected
	}

	connect(): this {
		process.nextTick(() => {
			this.#connected()
			this.emit("connect")
		})
		return this
	}

	setNoDelay(): this {
		return this
	}

	setKeepAlive(): this {
		return this
	}

	ref(): this {
		return this
	}

	unref(): this {
		return this
	}
}

/** When a connection's client end reports its close once destroyed (memoryConnection). */
type Closing = "at once" | "a turn later"

/**
 * What a connection's link does with the client's writes (memoryConnection): `whole`, carries every one; `broken after
 * its handshake`, fails the client's write that carries its first application record past its TLS handshake, the record
 * after its Finished (TLS 1.3 sends both as application data, record type 23), as a reset or a broken pipe fails a
 * socket's write, carrying none of it.
 */
export type Link = "whole" | "broken after its handshake"

/** The TLS record type of application data, which a TLS 1.3 Finished and every record after it carry. */
const applicationData = 23

/** The count of application data records among the whole TLS records `chunk` holds. */
const applicationRecords = (chunk: Uint8Array): number => {
	const bytes = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
	let count = 0
	let at = 0
	while (at + 5 <= bytes.length) {
		if (bytes.readUInt8(at) === applicationData) {
			count += 1
		}
		at += 5 + bytes.readUInt16BE(at + 3)
	}
	return count
}

/**
 * A connection in memory: the client's end, and the server's, which `accept` is handed when the client connects. A
 * write to either end reaches the other in the same call; ending either ends the other's reading, and an end whose
 * reading ends ends its own writing, as Node's TCP socket does (allowHalfOpen false), so a connection either side ends
 * closes on both, the TLS over each end with it; destroying either destroys both. Under `closing` "a turn later", the
 * client's end reports its close a turn after it is destroyed, as a TCP socket under TLS does: the TLS over it destroys
 * it on a fatal alert and reports the alert first, so pg, which hears the socket's close as the end of the connection,
 * hears the alert before it. Under "at once" it reports its close as it is destroyed.
 */
const memoryConnection = (
	accept: (server: Duplex) => void,
	closing: Closing,
	link: Link
): MemorySocket => {
	let carried = 0
	const server: Duplex = new Duplex({
		allowHalfOpen: false,
		read() {},
		write(chunk: Uint8Array, ...[, callback]) {
			client.push(chunk)
			callback()
		},
		final(callback) {
			client.push(null)
			callback()
		},
		destroy(error, callback) {
			client.destroy()
			callback(error)
		}
	})
	const client: MemorySocket = new MemorySocket(
		{
			allowHalfOpen: false,
			read() {},
			write(chunk: Uint8Array, ...[, callback]) {
				carried += applicationRecords(chunk)
				if (link === "broken after its handshake" && carried >= 2) {
					callback(new Error("the link broke past its handshake"))
					return
				}
				server.push(chunk)
				callback()
			},
			final(callback) {
				server.push(null)
				callback()
			},
			destroy(error, callback) {
				server.destroy()
				if (closing === "at once") {
					callback(error)
					return
				}
				setImmediate(() => {
					callback(error)
				})
			}
		},
		() => {
			accept(server)
		}
	)
	return client
}

/**
 * A TLS endpoint in memory: `open` makes the client's end of a new connection, whose server's end terminates TLS from
 * the first byte, as PostgreSQL does a direct connection, with `material` under `profile` (ServerProfile), selecting
 * the profile's ALPN protocol, and hands `serve` the TLS socket, whose plaintext is the client's, its link the one
 * `linkOf` gives the connection's index among the endpoint's, from 0. Nothing is ever served in plaintext.
 */
export const memoryEndpointUnder = (
	material: TlsMaterial,
	profile: ServerProfile,
	closing: Closing,
	linkOf: (connection: number) => Link,
	serve: (secure: TLSSocket) => void
): (() => PgSocket) => {
	const context = material.contextUnder(profile)
	const accept = (server: Duplex): void => {
		const secure = new TLSSocket(server, {
			isServer: true,
			secureContext: context,
			...(profile.alpn.length > 0 ? { ALPNProtocols: [...profile.alpn] } : {})
		})
		secure.on("error", () => undefined)
		serve(secure)
	}
	let opened = 0
	return () => {
		const link = linkOf(opened)
		opened += 1
		return memoryConnection(accept, closing, link)
	}
}

/** A TLS endpoint in memory under grizzle's TLS policy (memoryEndpointUnder, policyServer). */
export const memoryEndpoint = (
	material: TlsMaterial,
	serve: (secure: TLSSocket) => void
): (() => PgSocket) => memoryEndpointUnder(material, policyServer, "at once", () => "whole", serve)

/**
 * A connection to a server the network no longer reaches: it ends as its first bytes, the TLS ClientHello, arrive,
 * unanswered, as a connection whose host the operating system reports unreachable fails before any answer.
 */
export const unreachableConnection = (): PgSocket =>
	memoryConnection(
		(server) => {
			server.once("data", () => {
				server.destroy()
			})
		},
		"at once",
		"whole"
	)

/**
 * A network transport but for its credential: where a test's server is reached, verify-full TLS to its CA, which a
 * case's connection completes with the credential it signs in with.
 */
export type TlsEndpoint = Omit<DirectTlsTransport, "credential">

/**
 * The transport that reaches a memory endpoint: its sockets, and its CA and servername, verified as any server's. Its
 * host is the servername and its port PostgreSQL's, which a socket in memory never dials. It is routed directly: no
 * router stands between a test and its endpoint.
 */
export const memoryTransport = (material: TlsMaterial, open: () => PgSocket): TlsEndpoint => ({
	kind: "directTls",
	host: material.servername,
	port: 5432,
	open,
	ca: material.ca,
	servername: material.servername,
	routing: { kind: "direct" }
})
