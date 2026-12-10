import { afterEach, describe, expect, it, vi } from "vitest";
import { createGatewayFetch, integrationFetch } from "@every-app/sdk/server";
import { withHetznerGateway } from "./hetzner-gateway";

const token = "a".repeat(64);
const env = {
  OPENSEO_HETZNER_GATEWAY: "https://portal.example.test",
  OPENSEO_HETZNER_PROVIDER_TOKEN: token,
  EVERY_APP_ORG_ID: "ard",
};

afterEach(() => vi.unstubAllGlobals());

describe("Hetzner provider transport", () => {
  it("uses the SDK's provider route, sending only the gateway credential and attribution", async () => {
    const fetch = vi.fn(async (_input: Request) =>
      Response.json({ tasks: [] }),
    );
    vi.stubGlobal("fetch", fetch);
    const forRequest = new Request("https://openseo.portal.example.test/", {
      headers: { "x-everyapp-identity": "signed-identity" },
    });
    const data = integrationFetch({
      provider: "dataforseo",
      env: withHetznerGateway(env),
      for: forRequest,
    });
    const result = await data(
      "https://api.dataforseo.com/v3/keywords_data/google_ads/search_volume/live",
      {
        method: "POST",
        body: '[{"keywords":["example"]}]',
        headers: {
          "content-type": "application/json",
          authorization: "Basic never-forward",
          cookie: "secret=never-forward",
        },
      },
    );
    const [outgoing] = fetch.mock.calls[0]!;
    expect(outgoing.url).toBe(
      "https://portal.example.test/_ard/providers/openseo/api/integrations/dataforseo/api.dataforseo.com/v3/keywords_data/google_ads/search_volume/live",
    );
    expect(outgoing.redirect).toBe("error");
    expect(outgoing.headers.get("authorization")).toBe(`Bearer ${token}`);
    expect(outgoing.headers.get("x-everyapp-identity")).toBe("signed-identity");
    expect(outgoing.headers.has("cookie")).toBe(false);
    expect(await outgoing.json()).toEqual([{ keywords: ["example"] }]);
    expect(await result.json()).toEqual({ tasks: [] });
  });

  it("passes through an AI stream refusal for background work without a user header", async () => {
    const fetch = vi.fn(async (_input: Request) =>
      Response.json(
        {},
        {
          status: 503,
          headers: { "x-everyapp-error": "ai_provider_not_configured" },
        },
      ),
    );
    vi.stubGlobal("fetch", fetch);
    const ai = createGatewayFetch({
      env: withHetznerGateway(env),
      for: { background: true },
    });
    const result = await ai(
      "https://every-app-gateway.invalid/api/ai/openrouter/api/v1/chat/completions",
      {
        method: "POST",
        body: "{}",
      },
    );
    expect(result.headers.get("x-everyapp-error")).toBe(
      "ai_provider_not_configured",
    );
    const [outgoing] = fetch.mock.calls[0]!;
    expect(outgoing.url).toContain(
      "/_ard/providers/openseo/api/ai/openrouter/",
    );
    expect(outgoing.headers.has("x-everyapp-identity")).toBe(false);
    expect(outgoing.headers.has("x-everyapp-user")).toBe(false);
  });

  it("does not construct a transport with a credential-bearing or plain HTTP origin", () => {
    for (const OPENSEO_HETZNER_GATEWAY of [
      "http://portal.example.test",
      "https://creds@portal.example.test",
    ]) {
      expect(() =>
        withHetznerGateway({ ...env, OPENSEO_HETZNER_GATEWAY }),
      ).toThrow("HTTPS origin");
    }
  });

  it("leaves the native service binding alone outside Hetzner", () => {
    const native = { EVERY_APP_GATEWAY: { fetch: vi.fn() } };
    expect(withHetznerGateway(native)).toBe(native);
  });
});
