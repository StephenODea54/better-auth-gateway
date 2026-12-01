import type { BetterAuthPlugin } from "better-auth";

import { APIError, createAuthEndpoint, sessionMiddleware } from "better-auth/api";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db/clients/db-client.ts";
import { organization } from "@/db/schema/index.ts";
import { readMemberAccess } from "@/features/access/lib/member-access.ts";
import { setEvent } from "@/lib/wide-event.ts";

export function applicationAccess() {
  return {
    endpoints: {
      getApplicationAccess: createAuthEndpoint("/application/access", {
        method: "GET",
        query: z.object({ application: z.string().min(1) }),
        use: [sessionMiddleware],
      }, async (ctx) => {
        const slug = ctx.query.application;

        const [application] = await db
          .select({ id: organization.id })
          .from(organization)
          .where(eq(organization.slug, slug))
          .limit(1);

        if (!application) {
          throw new APIError("NOT_FOUND", { message: `No application is registered as ${slug}.` });
        }

        setEvent({ "organization.id": application.id });

        const access = await readMemberAccess(application.id, ctx.context.session.user.id);

        if (!access) {
          throw new APIError("FORBIDDEN", { message: `You are not a member of ${slug}.` });
        }

        return ctx.json({ application: slug, ...access });
      }),
    },
    id: "application-access",
  } satisfies BetterAuthPlugin;
}
