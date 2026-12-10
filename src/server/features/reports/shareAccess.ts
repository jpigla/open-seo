import { createHmac, timingSafeEqual } from "node:crypto";
import { mintShareToken } from "@/shared/report-share";
import {
  getOptionalEnvValue,
  usesBetterAuthServer,
} from "@/server/lib/runtime-env";

// The two server-side gates every share path runs: is sharing on at all, and
// does this path segment even look like a token. Server-only, so reading the
// env here cannot drag `cloudflare:workers` into the client bundle — the
// client half of sharing is `sharePath` in @/shared/report-share.

/** Standalone/password keeps its original behavior. The Hetzner port uses
 * verified anonymous perimeter requests instead of adding local accounts. */
export async function hetznerPublicReportsEnabled(): Promise<boolean> {
  return (
    (await getOptionalEnvValue("AUTH_MODE")) === "everyapp" &&
    Boolean(await getOptionalEnvValue("OPENSEO_HETZNER_GATEWAY")) &&
    (await getOptionalEnvValue("OPENSEO_PUBLIC_REPORTS")) === "1"
  );
}

export async function sharesEnabled(): Promise<boolean> {
  return (
    (await usesBetterAuthServer()) || (await hetznerPublicReportsEnabled())
  );
}

/**
 * The shape check both public entry points run before touching the database, so
 * a scanner walking `/s/<anything>` is answered without a query. Matches what
 * mintShareToken emits: 32 base64url characters.
 */
export const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;

type Publication = "report" | "embed";

async function publicationTag(kind: Publication, nonce: string) {
  const secret = await getOptionalEnvValue("OPENSEO_PUBLIC_REPORT_KEY");
  if (!secret || !/^[a-f0-9]{64}$/.test(secret)) return null;
  return createHmac("sha256", secret)
    .update(kind + ":" + nonce)
    .digest("base64url")
    .slice(0, 10);
}

/** A restore rotates the deployment's publication key independently of D1.
 * Older backups cannot silently reactivate their capability links. */
export async function mintPublicationToken(kind: Publication) {
  const random = mintShareToken();
  if (!(await hetznerPublicReportsEnabled())) return random;
  // 22 base64url characters from the random token carry 132 random bits.
  const nonce = random.slice(0, 22);
  const tag = await publicationTag(kind, nonce);
  if (!tag) throw new Error("Missing public report signing key");
  return nonce + tag;
}

export async function validPublicationToken(kind: Publication, token: string) {
  if (!SHARE_TOKEN_PATTERN.test(token) || !(await sharesEnabled()))
    return false;
  if (!(await hetznerPublicReportsEnabled())) return true;
  const tag = await publicationTag(kind, token.slice(0, 22));
  return (
    tag !== null &&
    timingSafeEqual(Buffer.from(tag), Buffer.from(token.slice(22)))
  );
}
