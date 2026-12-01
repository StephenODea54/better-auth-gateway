import { createAuthClient } from "better-auth/client";
import { createMiddleware } from "hono/factory";

import type { Permissions, Statements } from "./permissions.ts";

import { can } from "./permissions.ts";

export interface GatewayEnv<S extends Statements<S> = Statements> {
  Variables: {
    permissions: Permissions<S>;
    user: GatewayUser;
  };
}

export interface GatewayOptions {
  application: string;
  url: string;
}

export type GatewayUser = ReturnType<typeof createClient>["$Infer"]["Session"]["user"];

interface AccessResponse<S extends Statements<S>> {
  application: string;
  permissions: Permissions<S>;
  roles: string[];
}

export function createGateway<S extends Statements<S> = Statements>({ application, url }: GatewayOptions) {
  const client = createClient(url);

  const session = createMiddleware<GatewayEnv<S>>(async (c, next) => {
    const cookie = c.req.header("cookie");

    if (!cookie) {
      return c.json({ error: "Sign in to the gateway first." }, 401);
    }

    const headers = { cookie };

    const [current, access] = await Promise.all([
      client.getSession({ fetchOptions: { headers } }),
      client.$fetch<AccessResponse<S>>("/application/access", { headers, method: "GET", query: { application } }),
    ]);

    if (current.error) {
      throw new Error(`The gateway could not read the session: ${current.error.status} ${current.error.statusText}`);
    }

    if (!current.data || access.error?.status === 401) {
      return c.json({ error: "Sign in to the gateway first." }, 401);
    }

    if (access.error?.status === 403) {
      return c.json({ error: `You are not a member of ${application}.` }, 403);
    }

    if (access.error) {
      throw new Error(`The gateway could not read access to ${application}: ${access.error.status} ${access.error.statusText}`);
    }

    c.set("user", current.data.user);
    c.set("permissions", access.data.permissions);
    await next();
  });

  function requirePermission<R extends keyof S & string>(resource: R, action: S[R]) {
    return createMiddleware<GatewayEnv<S>>(async (c, next) => {
      if (!can(c.var.permissions, resource, action)) {
        return c.json({ error: `You need ${resource}:${action} in ${application}.` }, 403);
      }

      await next();
    });
  }

  return { requirePermission, session };
}

function createClient(url: string) {
  return createAuthClient({ baseURL: url });
}
