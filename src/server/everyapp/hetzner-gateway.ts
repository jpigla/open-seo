import { ConfigurationError } from "@every-app/sdk/server";

const BINDING_ORIGIN = "http://every-app-gateway.internal";
const PROVIDER_PATH = "/_ard/providers/openseo";

/** Adapt the same SDK contract to the Hetzner gateway's HTTPS endpoint.
 * Only workers get the app credential, never an upstream provider key.
 */
export function withHetznerGateway(env: object): object {
  const gatewayUrl = Reflect.get(env, "OPENSEO_HETZNER_GATEWAY");
  if (gatewayUrl === undefined) return env;
  const token = Reflect.get(env, "OPENSEO_HETZNER_PROVIDER_TOKEN");
  if (
    typeof gatewayUrl !== "string" ||
    typeof token !== "string" ||
    !/^[0-9a-f]{64}$/.test(token)
  ) {
    throw new ConfigurationError(
      "Invalid Hetzner provider transport configuration",
    );
  }
  let gateway: URL;
  try {
    gateway = new URL(gatewayUrl);
    if (gateway.protocol !== "https:" || gateway.origin !== gatewayUrl)
      throw new Error();
  } catch {
    throw new ConfigurationError("Hetzner gateway must be an HTTPS origin");
  }
  return Object.assign(Object.create(env) as object, {
    EVERY_APP_GATEWAY: {
      fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
        const request = new Request(input, init);
        const source = new URL(request.url);
        if (
          source.origin !== BINDING_ORIGIN ||
          !/^\/api\/(?:ai|integrations)\//.test(source.pathname)
        ) {
          throw new ConfigurationError(
            "Invalid Hetzner provider transport route",
          );
        }
        const target = new URL(gateway);
        target.pathname = PROVIDER_PATH + source.pathname;
        target.search = source.search;
        const headers = new Headers();
        for (const name of [
          "accept",
          "content-type",
          "x-everyapp-identity",
          "x-everyapp-org",
          "x-everyapp-user",
        ]) {
          const value = request.headers.get(name);
          if (value) headers.set(name, value);
        }
        headers.set("authorization", `Bearer ${token}`);
        return fetch(
          new Request(target, {
            method: request.method,
            body: request.body,
            headers,
            redirect: "error",
            signal: request.signal,
            ...(request.body ? { duplex: "half" } : {}),
          }),
        );
      },
    },
  });
}

/** The Hetzner gateway's first-party Map Tiles integration. Unlike the cloud
 * SDK catalog, this gateway provisions Maps with its own API-key policy. */
export function fetchHetznerMaps(
  env: object,
  path: string,
  init: RequestInit,
  caller: Request | null,
) {
  const binding: unknown = Reflect.get(
    withHetznerGateway(env),
    "EVERY_APP_GATEWAY",
  );
  if (
    !binding ||
    typeof binding !== "object" ||
    !("fetch" in binding) ||
    typeof binding.fetch !== "function"
  ) {
    throw new ConfigurationError("Hetzner Maps needs the gateway transport");
  }
  const target = new URL(BINDING_ORIGIN);
  const tile = new URL(path, "https://tile.googleapis.com");
  if (tile.origin !== "https://tile.googleapis.com")
    throw new ConfigurationError("Invalid Maps origin");
  target.pathname =
    "/api/integrations/google-maps/tile.googleapis.com" + tile.pathname;
  target.search = tile.search;
  const headers = new Headers(init.headers);
  const identity = caller?.headers.get("x-everyapp-identity");
  if (identity) headers.set("x-everyapp-identity", identity);
  return binding.fetch(target, {
    ...init,
    headers,
    signal: AbortSignal.timeout(10_000),
  }) as Promise<Response>;
}
