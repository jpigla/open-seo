import { beforeEach, expect, it, vi } from "vitest";
import { EmbedService } from "./EmbedService";

const mocks = vi.hoisted(() => ({
  allowed: vi.fn(),
  getLink: vi.fn(),
  validPublicationToken: vi.fn(),
  getToken: vi.fn(),
  replaceLink: vi.fn(),
}));
vi.mock("@/server/everyapp/hetzner-gateway", () => ({
  hetznerEmbedCreatorAllowed: mocks.allowed,
}));
vi.mock("@/server/lib/runtime-env", () => ({
  getWorkersEnv: () => Promise.resolve({}),
}));
vi.mock("@/server/features/reports/shareAccess", () => ({
  validPublicationToken: mocks.validPublicationToken,
  mintPublicationToken: () => Promise.resolve("n".repeat(32)),
  sharesEnabled: () => Promise.resolve(true),
  hetznerPublicReportsEnabled: () => Promise.resolve(true),
}));
vi.mock("./EmbedRepository", () => ({
  EmbedRepository: {
    getLinkByToken: mocks.getLink,
    getTokenForProject: mocks.getToken,
    replaceLink: mocks.replaceLink,
  },
}));

const token = "x".repeat(32);
const origin = "https://openseo.example.test";
const link = {
  projectId: "project",
  userId: "creator",
  userEmail: "creator@example.test",
  organizationId: "organization",
  archivedAt: null,
  role: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.validPublicationToken.mockResolvedValue(true);
  mocks.getLink.mockResolvedValue(link);
  mocks.allowed.mockResolvedValue(true);
});

it("resolves the stored creator rather than a local role or visitor identity", async () => {
  const resolved = await EmbedService.resolveToken(token, origin);
  expect(resolved?.projectId).toBe("project");
  expect(resolved?.auth.userId).toBe("creator");
  expect(mocks.allowed).toHaveBeenCalledWith({}, "creator");
  mocks.allowed.mockResolvedValue(false);
  expect(await EmbedService.resolveToken(token, origin)).toBeNull();
  mocks.allowed.mockRejectedValue(new Error("gateway unavailable"));
  expect(await EmbedService.resolveToken(token, origin)).toBeNull();
});

it("does not consult the gateway for archived, absent or invalid capabilities", async () => {
  mocks.getLink.mockResolvedValueOnce({ ...link, archivedAt: "yesterday" });
  expect(await EmbedService.resolveToken(token, origin)).toBeNull();
  mocks.getLink.mockResolvedValueOnce(null);
  expect(await EmbedService.resolveToken(token, origin)).toBeNull();
  mocks.validPublicationToken.mockResolvedValueOnce(false);
  expect(await EmbedService.resolveToken(token, origin)).toBeNull();
  expect(mocks.allowed).not.toHaveBeenCalled();
  expect(mocks.getLink).toHaveBeenCalledTimes(2);
});

it("shows a restored stale link as disabled and republishing replaces only that row", async () => {
  mocks.getToken
    .mockResolvedValueOnce(token)
    .mockResolvedValueOnce(token)
    .mockResolvedValueOnce("n".repeat(32));
  mocks.validPublicationToken
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true);
  expect(await EmbedService.getLink("project")).toEqual({ token: null });
  expect(await EmbedService.enableLink("project", "new-creator")).toEqual({
    token: "n".repeat(32),
  });
  expect(mocks.replaceLink).toHaveBeenCalledWith(
    "project",
    token,
    "n".repeat(32),
    "new-creator",
  );
});
