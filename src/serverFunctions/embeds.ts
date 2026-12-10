import { sharesEnabled } from "@/server/features/reports/shareAccess";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOrgPermission } from "@/server/auth/org-gate";
import { EmbedService } from "@/server/features/embeds/EmbedService";
import { requireProjectContext } from "@/serverFunctions/middleware";

// The project's embed link. Only the token comes back; the app builds the URLs
// from its own origin, as it does for report share links. A link publishes
// integration data, so it takes the same role as managing the integrations.

const projectSchema = z.object({ projectId: z.string().min(1) });

export const getEmbedLink = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectSchema)
  .handler(async ({ context }) => {
    requireOrgPermission(context, { integration: ["manage"] });
    return {
      ...(await EmbedService.getLink(context.projectId)),
      available: await sharesEnabled(),
    };
  });

export const setEmbedLink = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectSchema.extend({ enabled: z.boolean() }))
  .handler(async ({ data, context }) => {
    requireOrgPermission(context, { integration: ["manage"] });
    const link = data.enabled
      ? await EmbedService.enableLink(context.projectId, context.userId)
      : await EmbedService.disableLink(context.projectId);
    return { ...link, available: await sharesEnabled() };
  });
