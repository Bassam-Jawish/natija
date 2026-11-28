/**
 * The vendor's public key (Ed25519, raw 32 bytes, base64url). Natija servers check license keys
 * with it; only the matching private key (kept by the vendor, never in this repository) can make
 * them. Written by `pnpm license:keygen`.
 */
export const LICENSE_PUBLIC_KEY = '9LnPKnofa_N0llSq9jTqJvCRgoNJPp3ylQD2ttfu4Vk';
