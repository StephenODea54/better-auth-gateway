import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";

import { env } from "@/config/env.ts";
import { db } from "@/db/clients/db-client.ts";
import { organization } from "@/db/schema/index.ts";
import { readMemberAccess } from "@/features/access/lib/member-access.ts";
import { auth } from "@/features/auth/clients/server-client.ts";
import { corsHeaders } from "@/lib/cors.ts";

const METHODS = "GET, OPTIONS";

async function findApplication(slug: string) {
  const [application] = await db
    .select({ id: organization.id, origin: organization.origin, slug: organization.slug })
    .from(organization)
    .where(eq(organization.slug, slug))
    .limit(1);

  return application;
}

function problem(status: number, message: string, origin?: string) {
  return Response.json(
    { error: message },
    { headers: origin ? corsHeaders(origin, METHODS) : undefined, status },
  );
}

export const Route = createFileRoute("/api/token")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const slug = new URL(request.url).searchParams.get("application");
        const origin = request.headers.get("origin");

        if (!slug) {
          return problem(400, "Pass ?application=<slug>.");
        }

        const application = await findApplication(slug);

        if (!application) {
          return problem(404, `No application is registered as ${slug}.`);
        }

        if (origin && origin !== application.origin) {
          return problem(403, `${origin} is not the registered origin for ${slug}.`);
        }

        const allowed = origin ?? application.origin;
        const session = await auth.api.getSession({ headers: request.headers });

        if (!session) {
          return problem(401, "Sign in to the gateway first.", allowed);
        }

        const access = await readMemberAccess(application.id, session.user.id);

        if (!access) {
          return problem(403, `You are not a member of ${application.slug}.`, allowed);
        }

        const { token } = await auth.api.signJWT({
          body: {
            overrideOptions: {
              jwt: {
                audience: application.origin,
                expirationTime: env.TOKEN_LIFETIME,
                issuer: env.BETTER_AUTH_URL,
              },
            },
            payload: {
              application: application.slug,
              email: session.user.email,
              name: session.user.name,
              permissions: access.permissions,
              roles: access.roles,
              sub: session.user.id,
            },
          },
        });

        return Response.json({ token }, { headers: corsHeaders(allowed, METHODS) });
      },
      OPTIONS: async ({ request }) => {
        const slug = new URL(request.url).searchParams.get("application");
        const application = slug ? await findApplication(slug) : undefined;
        const origin = request.headers.get("origin");

        if (!application || (origin && origin !== application.origin)) {
          return new Response(null, { status: 403 });
        }

        return new Response(null, { headers: corsHeaders(application.origin, METHODS), status: 204 });
      },
    },
  },
});
