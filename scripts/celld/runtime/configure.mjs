import { createHmac, createPublicKey, randomBytes } from "node:crypto";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";

const root = "/config";
await mkdir(root, { recursive: true, mode: 0o700 });
const secretsFile = `${root}/secrets.json`;
let secrets;
try {
  secrets = JSON.parse(await readFile(secretsFile, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
  secrets = Object.fromEntries(
    [
      "BETTER_AUTH_SECRET",
      "OPENSEO_OPERATOR_SECRET",
      "CRAWL_GATEWAY_SECRET",
    ].map((key) => [key, randomBytes(32).toString("hex")]),
  );
  await writeFile(secretsFile, JSON.stringify(secrets), {
    mode: 0o600,
    flag: "wx",
  });
}
// password: email and password accounts (the first visitor creates the
// admin's, invitations add the rest). local_noauth: no sign-in and one admin
// user, as the old Docker image ran (private networks only).
const authMode = process.env.AUTH_MODE || "password";
if (!["password", "local_noauth", "everyapp"].includes(authMode))
  throw new Error("AUTH_MODE must be password, local_noauth or everyapp");
if (
  (authMode === "everyapp") !==
  (process.env.OPENSEO_BUILD_AUTH_MODE === "everyapp")
)
  throw new Error(
    "EveryApp runtime mode requires an EveryApp-built standalone image",
  );
const url = new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:3001");
if (
  url.protocol !== "https:" &&
  !(
    url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  )
) {
  throw new Error("BETTER_AUTH_URL must use HTTPS, except on loopback");
}
if (
  url.pathname !== "/" ||
  url.search ||
  url.hash ||
  url.username ||
  url.password
)
  throw new Error("BETTER_AUTH_URL must be an origin");
await cp("/opt/openseo", `${root}/app`, { recursive: true });
const config = JSON.parse(await readFile(`${root}/app/wrangler.json`, "utf8"));
const allowed = [
  "DATAFORSEO_API_KEY",
  "TREG_API_TOKEN",
  "CONTEXT_API_KEY",
  "OPENROUTER_API_KEY",
  "OPENROUTER_BASE_URL",
  "OPENROUTER_MODEL",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GOOGLE_MAPS_API_KEY",
  "CRAWLER_ACCESS_SECRET",
];
config.vars = {
  ...secrets,
  BETTER_AUTH_URL: url.origin,
  CRAWL_GATEWAY_URL: "http://crawl-gateway:8090",
  AUTH_MODE: authMode,
  DATABASE_PROVIDER: "d1",
  OPENSEO_TELEMETRY_DISABLED: "true",
  DO_NOT_TRACK: "1",
};
if (authMode === "everyapp") {
  const origin = new URL(process.env.GATEWAY_URL ?? "");
  if (
    origin.protocol !== "https:" ||
    origin.origin !== process.env.GATEWAY_URL ||
    url.origin !== `https://openseo.${origin.host}`
  )
    throw new Error(
      "EveryApp requires HTTPS origins on the portal and its OpenSEO subdomain",
    );
  const pem = await readFile("/everyapp/identity-public.pem", "utf8");
  const publicKey = createPublicKey(pem);
  if (
    !pem.startsWith("-----BEGIN PUBLIC KEY-----") ||
    publicKey.asymmetricKeyType !== "rsa" ||
    publicKey.asymmetricKeyDetails.modulusLength < 2048
  )
    throw new Error(
      "EveryApp requires an RSA SPKI public key of at least 2048 bits",
    );
  await writeFile(`${root}/crawl-secret`, secrets.CRAWL_GATEWAY_SECRET, {
    mode: 0o600,
  });
  const token = (await readFile("/everyapp/provider-token", "utf8")).trim();
  if (!/^[0-9a-f]{64}$/.test(token))
    throw new Error("Invalid EveryApp provider token");
  delete config.vars.BETTER_AUTH_SECRET;
  delete config.vars.OPENSEO_OPERATOR_SECRET;
  const publicationGeneration =
    process.env.OPENSEO_PUBLIC_REPORT_GENERATION ?? "";
  if (
    process.env.OPENSEO_PUBLIC_REPORTS === "1" &&
    !/^[0-9a-f]{32}$/.test(publicationGeneration)
  ) {
    throw new Error(
      "OPENSEO_PUBLIC_REPORT_GENERATION must be a 32-character hex value",
    );
  }
  if (publicationGeneration) {
    config.vars.OPENSEO_PUBLIC_REPORT_KEY = createHmac(
      "sha256",
      secrets.OPENSEO_OPERATOR_SECRET,
    )
      .update("openseo/publications/v1:" + publicationGeneration)
      .digest("hex");
  }
  Object.assign(config.vars, {
    GATEWAY_URL: origin.origin,
    OPENSEO_HETZNER_GATEWAY: origin.origin,
    OPENSEO_HETZNER_PROVIDER_TOKEN: token,
    EVERYAPP_IDENTITY_PUBLIC_KEYS: JSON.stringify([pem]),
    EVERYAPP_IDENTITY_ISSUER: origin.origin,
    EVERYAPP_AUDIENCE: "every-ard-openseo",
    EVERY_APP_ORG_ID: "ard",
    EVERYAPP_APP_ID: "openseo",
    OPENSEO_REPORT_MAP_GRANT_KEY: createHmac(
      "sha256",
      secrets.OPENSEO_OPERATOR_SECRET,
    )
      .update("openseo/hetzner/report-maps/v1:" + publicationGeneration)
      .digest("hex"),
  });
  // These are app preferences, not provider credentials.
  for (const key of [
    "OPENROUTER_MODEL",
    "CRAWLER_ACCESS_SECRET",
    "OPENSEO_PUBLIC_REPORTS",
  ])
    if (process.env[key]) config.vars[key] = process.env[key];
} else {
  for (const key of allowed)
    if (process.env[key]) config.vars[key] = process.env[key];
}
await writeFile(`${root}/app/wrangler.json`, JSON.stringify(config), {
  mode: 0o600,
});
console.log(
  `Standalone configuration prepared for AUTH_MODE=${authMode} (secret values omitted).`,
);
