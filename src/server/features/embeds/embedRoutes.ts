import { env } from "cloudflare:workers";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod";
import { EmbedService } from "@/server/features/embeds/EmbedService";
import { hetznerPublicReportsEnabled } from "@/server/features/reports/shareAccess";
import { asAppError } from "@/server/lib/errors";
import { objectSchema } from "@/server/mcp/output-schemas";
import { getPublicOrigin } from "@/server/mcp/public-origin";
import { getRankTrackerTool } from "@/server/mcp/tools/get-rank-tracker";
import { getSearchConsolePerformanceTool } from "@/server/mcp/tools/search-console-tools";
import { toolErrorMessage } from "@/server/mcp/tool-error-message";
import {
  EMBED_PAGE_ELEMENT_ID,
  type EmbedPage,
  type EmbedWidget,
} from "@/shared/embeds";
import {
  rankTrackerSchema,
  searchConsoleSchema,
  widgetContextSchema,
  widgetSnapshotSchema,
  WidgetTool,
  type WidgetSnapshot,
} from "@/shared/mcp-contracts";

// The two public halves of an embed link, both authorized by the token alone:
// the page (the widget bundle MCP clients get, plus which widgets to draw) and
// the data endpoint the page calls, which runs the same MCP tools as the
// link's creator, for the link's project only.

const DEAD_LINK_BODY = "This OpenSEO embed link isn't active.";

/**
 * Framable by any site: the page and its data are read-only, so there is no
 * action to trick a viewer into, and agencies frame it from their own
 * white-label domains. The bundle is the one script, allowed by nonce.
 */
const embedCsp = (nonce: string) =>
  [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    "style-src 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
    "frame-ancestors *",
  ].join("; ");

const PUBLIC_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

function deadLink() {
  return new Response(DEAD_LINK_BODY, {
    status: 404,
    headers: {
      ...PUBLIC_HEADERS,
      "Content-Type": "text/plain; charset=utf-8",
      // Shown inside the dashboard that frames it, not as a refused frame.
      "Content-Security-Policy": "default-src 'none'; frame-ancestors *",
    },
  });
}

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: PUBLIC_HEADERS });
}

export async function renderEmbedPage(
  token: string,
  widgets: EmbedWidget[],
  request: Request,
) {
  if (
    widgets.length === 0 ||
    !(await EmbedService.resolveToken(token, getPublicOrigin(request)))
  )
    return deadLink();
  const { default: html } = await import("virtual:openseo-mcp-widget");
  const nonce = crypto.randomUUID();
  const page: EmbedPage = { token, widgets };
  // JSON in a data block: `<` is escaped so no value can close the tag.
  const config = `<script type="application/json" id="${EMBED_PAGE_ELEMENT_ID}">${JSON.stringify(page).replaceAll("<", "\\u003c")}</script>`;
  const body = html
    .replace("<script>", `<script nonce="${nonce}">`)
    .replace('<div id="root"></div>', `${config}<div id="root"></div>`);
  return new Response(body, {
    headers: {
      ...PUBLIC_HEADERS,
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": embedCsp(nonce),
    },
  });
}

// Only tools that read saved data or Search Console: nothing a link holder
// runs can spend the project's credits or change it.
const EMBED_TOOL_DEFINITIONS = {
  [WidgetTool.RankTracker]: getRankTrackerTool,
  [WidgetTool.SearchConsole]: getSearchConsolePerformanceTool,
} as const;

const embedToolSchema = z.enum([
  WidgetTool.RankTracker,
  WidgetTool.SearchConsole,
]);

// These are the controls the anonymous widget actually renders. In
// particular, the link is not a general-purpose Search Console proxy.
const publicDateRange = z.enum([
  "last_7_days",
  "last_28_days",
  "last_3_months",
  "last_6_months",
  "last_12_months",
  "last_16_months",
]);
const publicSearchArgs = z.strictObject({
  projectId: z.unknown().optional(), // ignored; always set from the link
  dimensions: z
    .union([
      z.tuple([z.literal("query")]),
      z.tuple([z.literal("page")]),
      z.tuple([z.literal("query"), z.literal("page")]),
    ])
    .optional(),
  dateRange: publicDateRange.optional(),
  filters: z
    .array(
      z.strictObject({
        dimension: z.literal("page"),
        operator: z.literal("equals"),
        expression: z.string().url().max(2048),
      }),
    )
    .max(1)
    .optional(),
  rowLimit: z.number().int().min(1).max(100).default(100),
  startRow: z.number().int().min(0).max(1000).optional(),
  minPosition: z.literal(5).optional(),
  maxPosition: z.literal(20).optional(),
  minImpressions: z.literal(50).optional(),
});
const publicRankArgs = z.strictObject({
  projectId: z.unknown().optional(),
  trackerId: z.string().min(1).max(80).optional(),
  offset: z.number().int().min(0).max(1000).optional(),
  limit: z.number().int().min(1).max(1000).default(100),
});

export function publicEmbedArgs(tool: WidgetTool, value: unknown) {
  const validated = (
    tool === WidgetTool.SearchConsole ? publicSearchArgs : publicRankArgs
  ).safeParse(value);
  if (!validated.success) return null;
  const { projectId: _project, ...args } = validated.data;
  return args;
}

const search = searchConsoleSchema.shape;
const rank = rankTrackerSchema.shape;
const publicSearchOutput = z.object({
  ok: search.ok,
  reason: search.reason,
  connectionRequired: search.connectionRequired,
  connectUrl: search.connectUrl,
  setupDocsUrl: search.setupDocsUrl,
  siteUrl: search.siteUrl,
  startDate: search.startDate,
  endDate: search.endDate,
  dimensions: search.dimensions,
  rowCount: search.rowCount,
  rows: search.rows,
  nextStartRow: search.nextStartRow,
  hasMore: search.hasMore,
});
const publicRankOutput = z.object({
  configs: rank.configs,
  config: rank.config,
  results: rank.results,
});

type EmbedToolArgs = Parameters<
  (typeof EMBED_TOOL_DEFINITIONS)[keyof typeof EMBED_TOOL_DEFINITIONS]["handler"]
>[0];

function resultText(result: CallToolResult) {
  return result.content
    .flatMap((item) => (item.type === "text" ? [item.text] : []))
    .join("\n");
}

/** Runs one widget tool call for the link's project and returns its snapshot. */
export async function runEmbedCall(token: string, request: Request) {
  const link = await EmbedService.resolveToken(token, getPublicOrigin(request));
  if (!link) return deadLink();

  // Search Console calls go to Google on the project's connection, so one
  // link can't be used to spend its quota.
  const limiter = env.EMBED_RATE_LIMIT;
  if (limiter && !(await limiter.limit({ key: token })).success)
    return jsonResponse(
      { error: "Too many requests. Wait a minute, then refresh." },
      429,
    );

  const call = widgetContextSchema.safeParse(
    await request.json().catch(() => null),
  );
  const tool = embedToolSchema.safeParse(call.data?.tool);
  if (!call.success || !tool.success)
    return jsonResponse({ error: "This widget isn't available here." }, 400);

  const restricted = await hetznerPublicReportsEnabled();
  const publicArgs = restricted
    ? publicEmbedArgs(tool.data, call.data.arguments)
    : null;
  if (restricted && !publicArgs)
    return jsonResponse({ error: "This widget request isn't valid." }, 400);
  const definition = EMBED_TOOL_DEFINITIONS[tool.data];
  const args = objectSchema(definition.config.inputSchema).safeParse({
    ...(publicArgs ?? call.data.arguments),
    projectId: link.projectId,
  });
  if (!args.success)
    return jsonResponse({ error: "This widget request isn't valid." }, 400);

  let result: CallToolResult;
  try {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- parsed against this tool's own inputSchema just above
    result = await definition.handler(args.data as EmbedToolArgs, {
      auth: restricted ? { ...link.auth, publicEmbed: true } : link.auth,
    });
  } catch (error) {
    if (!asAppError(error)) {
      console.error("embed.call failed:", error);
      return jsonResponse({ error: "Couldn't load this widget." }, 500);
    }
    return jsonResponse({ error: toolErrorMessage(error) }, 400);
  }
  if (result.isError || !result.structuredContent)
    return jsonResponse(
      { error: resultText(result) || "Couldn't load this widget." },
      400,
    );
  const projected = restricted
    ? (tool.data === WidgetTool.SearchConsole
        ? publicSearchOutput
        : publicRankOutput
      ).safeParse(result.structuredContent)
    : null;
  if (projected && !projected.success)
    return jsonResponse({ error: "Widget response unavailable." }, 502);
  const snapshot: WidgetSnapshot = widgetSnapshotSchema.parse({
    context: { tool: tool.data, arguments: publicArgs ?? args.data },
    data: projected?.data ?? result.structuredContent,
    text: restricted ? "" : resultText(result),
  });
  if (
    restricted &&
    new TextEncoder().encode(JSON.stringify(snapshot)).length > 1024 * 1024
  ) {
    return jsonResponse({ error: "Widget response is too large." }, 422);
  }
  return jsonResponse(snapshot);
}
