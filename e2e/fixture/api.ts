import type { GatewayEnv } from "@better-auth-gateway/hono";

import { createGateway } from "@better-auth-gateway/hono";
import { serve } from "@hono/node-server";
import { Hono } from "hono";

import type { E2EStatements } from "./statements.ts";

import { API_PORT, APPLICATION, GATEWAY_URL } from "./statements.ts";

const gateway = createGateway<E2EStatements>({ application: APPLICATION, url: GATEWAY_URL });

const app = new Hono<GatewayEnv<E2EStatements>>()
  .use("/api/*", gateway.session)
  .get("/api/items", gateway.requirePermission("e2e_items", "read"), c =>
    c.json({ email: c.var.user.email, permissions: c.var.permissions }))
  .post("/api/items", gateway.requirePermission("e2e_items", "write"), c =>
    c.json({ created: true }, 201));

serve({ fetch: app.fetch, port: API_PORT });
