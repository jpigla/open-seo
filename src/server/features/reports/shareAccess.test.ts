import { beforeEach, expect, it, vi } from "vitest";
import {
  mintPublicationToken,
  sharesEnabled,
  validPublicationToken,
} from "./shareAccess";

const config = vi.hoisted(() => new Map<string, string>());
vi.mock("@/server/lib/runtime-env", () => ({
  getOptionalEnvValue: (key: string) => Promise.resolve(config.get(key)),
  usesBetterAuthServer: () =>
    Promise.resolve(config.get("AUTH_MODE") === "password"),
}));

beforeEach(() => {
  config.clear();
  config.set("AUTH_MODE", "everyapp");
  config.set("OPENSEO_PUBLIC_REPORTS", "1");
});

it("requires the Hetzner perimeter, opt-in and publication key", async () => {
  expect(await sharesEnabled()).toBe(false);
  config.set("OPENSEO_HETZNER_GATEWAY", "https://portal.example.test");
  config.set("OPENSEO_PUBLIC_REPORTS", "0");
  expect(await sharesEnabled()).toBe(false);
  config.set("OPENSEO_PUBLIC_REPORTS", "1");
  await expect(mintPublicationToken("report")).rejects.toThrow(
    "Missing public report signing key",
  );
  expect(await validPublicationToken("report", "a".repeat(32))).toBe(false);
});

it("isolates report and embed tokens and invalidates backup links after generation rotation", async () => {
  config.set("OPENSEO_HETZNER_GATEWAY", "https://portal.example.test");
  config.set("OPENSEO_PUBLIC_REPORT_KEY", "a".repeat(64));
  const report = await mintPublicationToken("report");
  const embed = await mintPublicationToken("embed");
  expect(report).toMatch(/^[A-Za-z0-9_-]{32}$/);
  expect(await validPublicationToken("report", report)).toBe(true);
  expect(await validPublicationToken("embed", embed)).toBe(true);
  expect(await validPublicationToken("embed", report)).toBe(false);
  expect(await validPublicationToken("report", embed)).toBe(false);
  config.set("OPENSEO_PUBLIC_REPORT_KEY", "b".repeat(64));
  expect(await validPublicationToken("report", report)).toBe(false);
  expect(await validPublicationToken("embed", embed)).toBe(false);
  expect(
    await validPublicationToken("report", await mintPublicationToken("report")),
  ).toBe(true);
});

it("keeps the original standalone capability format and validation", async () => {
  config.set("AUTH_MODE", "password");
  const report = await mintPublicationToken("report");
  expect(await validPublicationToken("report", report)).toBe(true);
});
