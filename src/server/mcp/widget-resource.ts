import type { McpServer } from "@modelcontextprotocol/server";
import { MCP_WIDGET_URI } from "@/shared/mcp-contracts";

export function registerWidgetResource(
  server: McpServer,
  gateway?: { readOnly: boolean },
) {
  const meta = {
    ui: {
      prefersBorder: true,
      csp: { connectDomains: [], resourceDomains: [] },
    },
    "openai/widgetDescription":
      "OpenSEO Search Console performance and Google search results. Users can connect Search Console in OpenSEO, inspect results, and send a selection back to the conversation.",
  };
  server.registerResource(
    "OpenSEO research",
    MCP_WIDGET_URI,
    { mimeType: "text/html;profile=mcp-app", _meta: meta },
    async () => {
      const { default: html } = await import("virtual:openseo-mcp-widget");
      return {
        contents: [
          {
            uri: MCP_WIDGET_URI,
            mimeType: "text/html;profile=mcp-app",
            text: gateway
              ? html.replace(
                  /<head>/i,
                  `$&<meta name="openseo-gateway-tools" content="${gateway.readOnly ? "read-only" : "read-write"}">`,
                )
              : html,
            _meta: meta,
          },
        ],
      };
    },
  );
}
