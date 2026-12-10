import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { describe, expect, it, vi } from "vitest";
import { createWorkersOAuthMcpProps } from "./context";
import { createOpenSeoMcpServer } from "./server";
import { handleHetznerOpenSeoMcpRequest } from "./transport";

vi.mock("cloudflare:workers", () => ({
  env: {},
  waitUntil: vi.fn(),
  DurableObject: class {
    readonly ctx = null;
  },
}));

vi.mock("virtual:openseo-mcp-widget", () => ({
  default: "<html><head></head><body></body></html>",
}));

vi.mock("@/middleware/ensure-user/everyApp", () => ({
  resolveEveryAppUserContext: async () => ({
    userId: "user_test",
    userEmail: "test@example.com",
    organizationId: "org_test",
    role: "member",
  }),
}));

// Walk schema keywords, not arbitrary JSON: examples/defaults and property
// names can contain the same words without imposing a schema constraint.
function closedOutputPaths(schema: unknown, path: string): string[] {
  if (typeof schema !== "object" || schema === null) return [];
  const failures: string[] = [];
  const entries: [string, unknown][] = Object.entries(schema);
  for (const [key, value] of entries) {
    if (
      (key === "additionalProperties" || key === "unevaluatedProperties") &&
      value === false
    ) {
      failures.push(`${path}.${key}`);
    }
    if (
      [
        "properties",
        "patternProperties",
        "$defs",
        "definitions",
        "dependentSchemas",
      ].includes(key) &&
      typeof value === "object" &&
      value !== null
    ) {
      for (const [name, child] of Object.entries(value)) {
        failures.push(...closedOutputPaths(child, `${path}.${key}.${name}`));
      }
    } else if (
      [
        "items",
        "prefixItems",
        "anyOf",
        "oneOf",
        "allOf",
        "contains",
        "additionalProperties",
        "unevaluatedProperties",
        "not",
        "if",
        "then",
        "else",
        "propertyNames",
      ].includes(key)
    ) {
      const children = Array.isArray(value) ? value : [value];
      children.forEach((child, index) => {
        failures.push(...closedOutputPaths(child, `${path}.${key}[${index}]`));
      });
    }
  }
  return failures;
}

describe("published MCP output schemas", () => {
  it("allows added fields in every registered tool, including nested objects", async () => {
    const server = createOpenSeoMcpServer(
      createWorkersOAuthMcpProps({
        userId: "user_test",
        userEmail: "test@example.com",
        organizationId: "org_test",
        baseUrl: "https://open-seo.test",
        clientId: "client_test",
        scopes: ["mcp"],
      }),
    );
    const client = new Client({ name: "output-schema-contract", version: "1" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    try {
      await server.connect(serverTransport);
      await client.connect(clientTransport);
      const { tools } = await client.listTools();
      expect(tools.length).toBeGreaterThan(0);
      const failures = tools.flatMap((tool) => {
        expect(
          tool.outputSchema,
          `${tool.name} must publish an output schema`,
        ).toBeDefined();
        return closedOutputPaths(tool.outputSchema, tool.name);
      });
      expect(
        failures,
        "Use z.looseObject() or .passthrough() for these MCP output objects; cached clients must accept added fields.",
      ).toEqual([]);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("finds constraints inside arrays, unions, and referenced definitions", () => {
    expect(
      closedOutputPaths(
        {
          properties: {
            rows: {
              items: { anyOf: [{ $ref: "#/$defs/row" }, { type: "null" }] },
            },
          },
          $defs: { row: { type: "object", additionalProperties: false } },
          allOf: [{ unevaluatedProperties: false }],
        },
        "tool",
      ),
    ).toEqual([
      "tool.$defs.row.additionalProperties",
      "tool.allOf[0].unevaluatedProperties",
    ]);
    expect(
      closedOutputPaths(
        {
          properties: {
            rows: {
              items: {
                anyOf: [
                  { type: "object", additionalProperties: false },
                  { type: "null" },
                ],
              },
            },
          },
        },
        "tool",
      ),
    ).toEqual(["tool.properties.rows.items[0].anyOf[0].additionalProperties"]);
  });
});

async function widgetHtml(client: Client) {
  const { resources } = await client.listResources();
  const resource = resources[0];
  if (!resource) throw new Error("Missing MCP widget resource");
  const { contents } = await client.readResource({ uri: resource.uri });
  const content = contents[0];
  if (!content || !("text" in content))
    throw new Error("Missing MCP widget HTML");
  return content.text;
}

describe("Hetzner Gateway tool catalog", () => {
  async function connect(readOnly?: boolean, widgets = false) {
    const server = createOpenSeoMcpServer(
      createWorkersOAuthMcpProps({
        userId: "user_test",
        userEmail: "test@example.com",
        organizationId: "org_test",
        baseUrl: "https://open-seo.test",
        clientId: "client_test",
        scopes: readOnly ? ["mcp", "mcp:read"] : ["mcp"],
      }),
      widgets,
      readOnly === undefined ? undefined : { readOnly },
    );
    const client = new Client({ name: "hetzner-catalog-test", version: "1" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    return {
      client,
      async close() {
        await client.close();
        await server.close();
      },
    };
  }

  it("uses the native Every App namespace without changing the standalone catalog", async () => {
    const standalone = await connect(),
      write = await connect(false),
      read = await connect(true);
    try {
      const tools = (await standalone.client.listTools()).tools;
      const writes = (await write.client.listTools()).tools.map(
        (tool) => tool.name,
      );
      const reads = (await read.client.listTools()).tools.map(
        (tool) => tool.name,
      );
      expect(writes).toEqual(tools.map((tool) => `openseo_${tool.name}`));
      expect(reads).toEqual(
        tools
          .filter((tool) => tool.annotations?.readOnlyHint === true)
          .map((tool) => `openseo_${tool.name}`),
      );
      expect(reads).toContain("openseo_list_projects");
      expect(reads).not.toContain("openseo_create_project");
      expect(writes).toContain("openseo_create_project");
      await expect(
        read.client.callTool({
          name: "openseo_create_project",
          arguments: { name: "must-not-run" },
        }),
      ).rejects.toThrow(/not found/i);
    } finally {
      await Promise.all([standalone.close(), write.close(), read.close()]);
    }
  });

  it("only publishes widget resource metadata for MCP Apps clients", async () => {
    const plain = await connect(true);
    const widget = await connect(true, true);
    try {
      const byName = (
        tools: Awaited<ReturnType<Client["listTools"]>>["tools"],
      ) =>
        tools.find(
          ({ name }) => name === "openseo_show_search_console_performance",
        );
      expect(byName((await plain.client.listTools()).tools)).toBeUndefined();
      expect(
        byName((await widget.client.listTools()).tools)?._meta,
      ).toMatchObject({
        ui: { resourceUri: "ui://openseo/research-v1.html" },
      });
    } finally {
      await Promise.all([plain.close(), widget.close()]);
    }
  });

  it("only exposes resultId in the widget-capable source schema", async () => {
    const plain = await connect(true);
    const widget = await connect(true, true);
    try {
      const source = (
        tools: Awaited<ReturnType<Client["listTools"]>>["tools"],
      ) =>
        tools.find(
          ({ name }) => name === "openseo_get_search_console_performance",
        )?.outputSchema?.properties;
      expect(source((await plain.client.listTools()).tools)).not.toHaveProperty(
        "resultId",
      );
      expect(source((await widget.client.listTools()).tools)).toHaveProperty(
        "resultId",
      );
    } finally {
      await Promise.all([plain.close(), widget.close()]);
    }
  });

  it("does not grant credit-spending SERP calls to read-only widget clients", async () => {
    const read = await connect(true, true);
    try {
      const { tools } = await read.client.listTools();
      expect(
        tools.some(({ name }) => name === "openseo_get_serp_results"),
      ).toBe(false);
    } finally {
      await read.close();
    }
  });

  it("returns JSON for the signed gateway's internal widget resource request", async () => {
    const uri = "ui://openseo/research-v1.html";
    const mimeType = "text/html;profile=mcp-app";
    const response = await handleHetznerOpenSeoMcpRequest(
      new Request("https://open-seo.test/mcp", {
        method: "POST",
        headers: {
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "resources/read",
          params: {
            uri,
            _meta: {
              "io.modelcontextprotocol/clientCapabilities": {
                extensions: {
                  "io.modelcontextprotocol/ui": { mimeTypes: [mimeType] },
                },
              },
            },
          },
        }),
      }),
      {
        id: "user_test",
        email: "test@example.com",
        orgId: "ard",
        orgRole: "member",
        channel: "api",
        actor: { sub: "oauth:fixture" },
        scopes: ["mcp", "mcp:read"],
        jti: "fixture",
      },
      {},
      { waitUntil() {}, passThroughOnException() {}, props: {} },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toMatchObject({
      jsonrpc: "2.0",
      id: 1,
      result: {
        contents: [
          { uri, mimeType, text: expect.stringContaining("read-only") },
        ],
      },
    });
  });

  it("serves a mode-specific MCP widget document without changing standalone", async () => {
    const standalone = await connect(undefined, true);
    const write = await connect(false, true);
    const read = await connect(true, true);
    try {
      expect(await widgetHtml(standalone.client)).toBe(
        "<html><head></head><body></body></html>",
      );
      expect(await widgetHtml(write.client)).toContain(
        'name="openseo-gateway-tools" content="read-write"',
      );
      expect(await widgetHtml(read.client)).toContain(
        'name="openseo-gateway-tools" content="read-only"',
      );
    } finally {
      await Promise.all([standalone.close(), write.close(), read.close()]);
    }
  });
});
