import { hetznerEmbedCreatorAllowed } from "@/server/everyapp/hetzner-gateway";
import { getWorkersEnv } from "@/server/lib/runtime-env";
import { hasOrgPermission } from "@/lib/org-permissions";
import { EmbedRepository } from "@/server/features/embeds/EmbedRepository";
import {
  mintPublicationToken,
  validPublicationToken,
  hetznerPublicReportsEnabled,
  sharesEnabled,
} from "@/server/features/reports/shareAccess";
import { AppError } from "@/server/lib/errors";
import type { ToolAuthContext } from "@/server/mcp/context";

// Embed links need what report share links need: accounts and a public origin.
// The same gate keeps the two from disagreeing about where a public link works.
async function requireEmbedsEnabled() {
  if (!(await sharesEnabled())) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Embed links are not enabled on this deployment.",
    );
  }
}

async function getLink(projectId: string) {
  const token = await EmbedRepository.getTokenForProject(projectId);
  return {
    token:
      token && (await validPublicationToken("embed", token)) ? token : null,
  };
}

async function enableLink(projectId: string, userId: string) {
  await requireEmbedsEnabled();
  const previous = await EmbedRepository.getTokenForProject(projectId);
  if (previous && (await validPublicationToken("embed", previous)))
    return { token: previous };
  const token = await mintPublicationToken("embed");
  if (previous)
    await EmbedRepository.replaceLink(projectId, previous, token, userId);
  else await EmbedRepository.insertLink({ projectId, token, userId });
  return getLink(projectId);
}

/** Deleting the row is the revocation; turning it back on mints a new token. */
async function disableLink(projectId: string) {
  await EmbedRepository.deleteLink(projectId);
  return getLink(projectId);
}

/**
 * Who a public request reads as: the member who made the link, in that link's
 * project. Null for every dead end (bad shape, unknown or revoked token,
 * archived project, creator gone from the organization or no longer allowed to
 * manage integrations, embeds off), so the routes answer them all the same way.
 */
async function resolveToken(token: string, baseUrl: string) {
  if (!(await validPublicationToken("embed", token))) return null;
  const link = await EmbedRepository.getLinkByToken(token);
  if (!link || link.archivedAt !== null) return null;
  let role = link.role;
  if (await hetznerPublicReportsEnabled()) {
    // EveryApp roles are authoritative at the gateway, not in member rows.
    const allowed = await hetznerEmbedCreatorAllowed(
      (await getWorkersEnv()) ?? {},
      link.userId,
    ).catch(() => false);
    if (!allowed) return null;
    role = "admin";
  }
  if (!role || !hasOrgPermission(role, { integration: ["manage"] }))
    return null;
  const auth: ToolAuthContext = {
    userId: link.userId,
    userEmail: link.userEmail,
    organizationId: link.organizationId,
    role,
    // First-party, like Sam: the tools run in the app, not for an OAuth client.
    clientId: null,
    scopes: [],
    baseUrl,
  };
  return { projectId: link.projectId, auth };
}

export const EmbedService = {
  getLink,
  enableLink,
  disableLink,
  resolveToken,
};
