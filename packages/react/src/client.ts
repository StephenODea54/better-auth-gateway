import type { BetterAuthClientPlugin } from "better-auth/client";

import { useAuthQuery as createAuthQuery } from "better-auth/client";
import { createAuthClient } from "better-auth/react";
import { atom } from "nanostores";

import type { AccessResponse } from "./access.ts";
import type { Statements } from "./permissions.ts";

import { toAccess } from "./access.ts";

export interface GatewayClientOptions {
  application: string;
  url: string;
}

export function createGatewayClient<S extends Statements<S> = Statements>({ application, url }: GatewayClientOptions) {
  const client = createAuthClient({
    baseURL: url,
    plugins: [applicationAccessClient<S>(application)],
  });

  function signIn(returnTo = window.location.href) {
    const target = new URL("/api/sign-in", url);

    target.searchParams.set("application", application);
    target.searchParams.set("returnTo", returnTo);
    window.location.assign(target);
  }

  return {
    signIn,
    signOut: () => client.signOut(),
    useAccess: () => toAccess<S>(client.useAccess()),
    useSession: client.useSession,
  };
}

function applicationAccessClient<S extends Statements<S>>(application: string) {
  const $accessSignal = atom(false);

  return {
    atomListeners: [{
      matcher: path => path === "/sign-out" || path.startsWith("/organization"),
      signal: "$accessSignal",
    }],
    getAtoms: $fetch => ({
      $accessSignal,
      access: createAuthQuery<AccessResponse<S>>($accessSignal, "/application/access", $fetch, {
        method: "GET",
        query: { application },
      }),
    }),
    id: "application-access",
  } satisfies BetterAuthClientPlugin;
}
