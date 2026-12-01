import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { GatewayEnv } from "./gateway.ts";

import { createGateway } from "./gateway.ts";

interface Statements {
  invoices: "issue" | "read" | "void";
}

const GATEWAY_URL = "https://auth-gateway.example.test";

const USER = {
  createdAt: "2026-01-01T00:00:00.000Z",
  email: "ada@example.com",
  emailVerified: true,
  id: "user_1",
  name: "Ada Lovelace",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function appUnderTest() {
  const { requirePermission, session } = createGateway<Statements>({ application: "billing", url: GATEWAY_URL });

  return new Hono<GatewayEnv<Statements>>()
    .use(session)
    .get("/invoices", requirePermission("invoices", "read"), c =>
      c.json({ email: c.var.user.email, permissions: c.var.permissions }))
    .post("/invoices/void", requirePermission("invoices", "void"), c => c.json({ voided: true }));
}

function fakeGateway(members: Record<string, Record<string, string[]>>) {
  const received: { cookie?: string; path: string }[] = [];

  const gateway = new Hono()
    .use(async (c, next) => {
      received.push({ cookie: c.req.header("cookie"), path: c.req.path });
      await next();
    })
    .get("/api/auth/get-session", (c) => {
      const cookie = c.req.header("cookie") ?? "";

      return cookie.includes("session=valid")
        ? c.json({ session: { id: "session_1", userId: USER.id }, user: USER })
        : c.json(null);
    })
    .get("/api/auth/application/access", (c) => {
      if (!(c.req.header("cookie") ?? "").includes("session=valid")) {
        return c.json({ message: "Unauthorized" }, 401);
      }

      const application = c.req.query("application")!;
      const permissions = members[application];

      return permissions
        ? c.json({ application, permissions, roles: ["operator"] })
        : c.json({ message: `You are not a member of ${application}.` }, 403);
    });

  return { gateway, received };
}

function stubGateway(members: Record<string, Record<string, string[]>>) {
  const { gateway, received } = fakeGateway(members);

  vi.stubGlobal("fetch", (input: Request | string | URL, init?: RequestInit) =>
    gateway.request(new Request(input, init)));

  return received;
}

describe("createGateway", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("responds 401 without a cookie and never calls the gateway", async () => {
    const received = stubGateway({ billing: { invoices: ["read"] } });

    const response = await appUnderTest().request("/invoices");

    expect(response.status).toBe(401);
    expect(received).toEqual([]);
  });

  it("responds 401 when the gateway has no session for the cookie", async () => {
    stubGateway({ billing: { invoices: ["read"] } });

    const response = await appUnderTest().request("/invoices", { headers: { cookie: "session=expired" } });

    expect(response.status).toBe(401);
  });

  it("responds 403 when the user is not a member of the application", async () => {
    stubGateway({ "other-app": { invoices: ["read"] } });

    const response = await appUnderTest().request("/invoices", { headers: { cookie: "session=valid" } });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "You are not a member of billing." });
  });

  it("sets the user and the application's permissions for a member", async () => {
    const received = stubGateway({ billing: { invoices: ["read", "issue"] } });

    const response = await appUnderTest().request("/invoices", { headers: { cookie: "session=valid; theme=dark" } });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      email: USER.email,
      permissions: { invoices: ["read", "issue"] },
    });
    expect(received).toEqual(expect.arrayContaining([
      { cookie: "session=valid; theme=dark", path: "/api/auth/get-session" },
      { cookie: "session=valid; theme=dark", path: "/api/auth/application/access" },
    ]));
  });

  it("responds 403 from requirePermission when the member lacks the action", async () => {
    stubGateway({ billing: { invoices: ["read", "issue"] } });

    const response = await appUnderTest().request("/invoices/void", {
      headers: { cookie: "session=valid" },
      method: "POST",
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "You need invoices:void in billing." });
  });

  it("passes requirePermission when the member holds the action", async () => {
    stubGateway({ billing: { invoices: ["void"] } });

    const response = await appUnderTest().request("/invoices/void", {
      headers: { cookie: "session=valid" },
      method: "POST",
    });

    expect(response.status).toBe(200);
  });
});
