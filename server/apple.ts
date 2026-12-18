import crypto from "node:crypto";

export function appleReady() {
  return Boolean(
    process.env.APPLE_CLIENT_ID &&
      process.env.APPLE_TEAM_ID &&
      process.env.APPLE_KEY_ID &&
      process.env.APPLE_PRIVATE_KEY,
  );
}

function b64url(input: Buffer | string) {
  return Buffer.from(input).toString("base64url");
}

/** Sign in with Apple client secret (ES256 JWT). Only called when appleReady() is true. */
export function appleClientSecret() {
  const header = b64url(JSON.stringify({ alg: "ES256", kid: process.env.APPLE_KEY_ID }));
  const issued = Math.floor(Date.now() / 1000);
  const payload = b64url(
    JSON.stringify({
      iss: process.env.APPLE_TEAM_ID,
      iat: issued,
      exp: issued + 60 * 60 * 24 * 150,
      aud: "https://appleid.apple.com",
      sub: process.env.APPLE_CLIENT_ID,
    }),
  );
  const data = `${header}.${payload}`;
  const key = crypto.createPrivateKey(process.env.APPLE_PRIVATE_KEY!.replace(/\\n/g, "\n"));
  const sig = crypto.sign("sha256", Buffer.from(data), { key, dsaEncoding: "ieee-p1363" });
  return `${data}.${b64url(sig)}`;
}

type Jwk = { kid: string; kty: string; n?: string; e?: string; x?: string; y?: string; crv?: string };

export async function verifyAppleIdentityToken(idToken: string) {
  const [h, p, s] = idToken.split(".");
  if (!h || !p || !s) throw new Error("Apple did not return a usable identity token.");
  const header = JSON.parse(Buffer.from(h, "base64url").toString()) as { kid?: string; alg?: string };
  const response = await fetch("https://appleid.apple.com/auth/keys");
  if (!response.ok) throw new Error("Apple's public keys could not be loaded.");
  const body = (await response.json()) as { keys: Jwk[] };
  const jwk = body.keys.find((key) => key.kid === header.kid);
  if (!jwk) throw new Error("Apple's signing key was not in the published set.");
  const publicKey = crypto.createPublicKey({ key: jwk as crypto.JsonWebKey, format: "jwk" });
  const ok = crypto.verify("sha256", Buffer.from(`${h}.${p}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"));
  if (!ok) throw new Error("Apple's identity token signature did not verify.");
  const claims = JSON.parse(Buffer.from(p, "base64url").toString()) as {
    iss?: string;
    aud?: string;
    exp?: number;
    email?: string;
    sub?: string;
  };
  if (claims.iss !== "https://appleid.apple.com") throw new Error("Unexpected Apple token issuer.");
  if (claims.aud !== process.env.APPLE_CLIENT_ID) throw new Error("Apple token was not issued for this app.");
  if (!claims.exp || claims.exp * 1000 < Date.now()) throw new Error("Apple token has expired.");
  if (!claims.sub) throw new Error("Apple token had no subject.");
  return claims;
}
