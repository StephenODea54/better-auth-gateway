import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { z } from "zod";

import { BUILT_IN_DEFAULT_ROLES } from "@/features/applications/lib/default-role.ts";
import { slugify } from "@/features/applications/lib/slugify.ts";
import { ac, roles } from "@/features/auth/lib/access-control.ts";
import { SUPER_ADMIN_MEMBER_MARKER } from "@/features/auth/lib/super-admin.ts";

const statements = ac.statements as Record<string, readonly string[]>;

const reservedRoles = new Set<string>([...Object.keys(roles), SUPER_ADMIN_MEMBER_MARKER]);

const identifierMessage = "Use lowercase letters, numbers, hyphens and underscores.";

const identifier = z.string().regex(/^[a-z0-9][a-z0-9_-]*$/, identifierMessage);

const attributeName = z.string().trim().min(1).optional();

const samlSchema = z
  .strictObject({
    attributes: z
      .strictObject({
        email: attributeName,
        firstName: attributeName,
        lastName: attributeName,
        name: attributeName,
      })
      .default({}),
    certificate: z.string().trim().min(1).optional(),
    certificateFile: z.string().min(1).optional(),
    domain: z.string().trim().min(1).optional(),
    entityId: z.string().trim().min(1),
    entryPoint: z.url(),
  })
  .refine(
    saml => (saml.certificate === undefined) !== (saml.certificateFile === undefined),
    { message: "Set exactly one of certificate or certificateFile.", path: ["certificate"] },
  );

const applicationSchema = z
  .strictObject({
    defaultRole: identifier.optional(),
    name: z.string().trim().min(1),
    origin: z
      .url({ message: "Enter a full URL, for example http://localhost:5173.", protocol: /^https?$/ })
      .transform(value => new URL(value).origin),
    resources: z.record(z.string(), z.array(identifier).min(1, "Add at least one action.")).default({}),
    roles: z.record(z.string(), z.record(z.string(), z.array(z.string()))).default({}),
    saml: samlSchema,
    slug: z
      .string()
      .refine(
        value => value.length > 0 && slugify(value) === value,
        "Use lowercase letters and numbers separated by single hyphens, at most 48 characters.",
      ),
  })
  .superRefine((application, ctx) => {
    for (const key of Object.keys(application.resources)) {
      const problem = !identifier.safeParse(key).success
        ? identifierMessage
        : key in statements ? "This resource is built in to every application." : undefined;

      if (problem) {
        ctx.addIssue({ code: "custom", message: problem, path: ["resources", key] });
      }
    }

    for (const role of Object.keys(application.roles)) {
      const problem = !identifier.safeParse(role).success
        ? identifierMessage
        : reservedRoles.has(role) ? "This is a built-in role name." : undefined;

      if (problem) {
        ctx.addIssue({ code: "custom", message: problem, path: ["roles", role] });
      }
    }

    for (const [role, grants] of Object.entries(application.roles)) {
      for (const [key, actions] of Object.entries(grants)) {
        const available = statements[key] ?? application.resources[key] ?? [];

        for (const action of actions) {
          if (!available.includes(action)) {
            ctx.addIssue({
              code: "custom",
              message: `${key}:${action} is not an action of this application. Declare it under resources.`,
              path: ["roles", role, key],
            });
          }
        }
      }
    }

    const { defaultRole } = application;

    if (
      defaultRole !== undefined
      && !(defaultRole in application.roles)
      && !(BUILT_IN_DEFAULT_ROLES as readonly string[]).includes(defaultRole)
    ) {
      ctx.addIssue({
        code: "custom",
        message: `Declare ${defaultRole} under roles, or use ${BUILT_IN_DEFAULT_ROLES.join(" or ")}.`,
        path: ["defaultRole"],
      });
    }
  });

export interface Seed {
  applications: SeedApplication[];
}

export type SeedApplication = {
  saml: { certificate: string } & Omit<ParsedApplication["saml"], "certificate" | "certificateFile">;
} & Omit<ParsedApplication, "saml">;

type ParsedApplication = z.output<typeof applicationSchema>;

export async function loadSeed(path: string, options: { reservedSlugs: string[] }): Promise<Seed> {
  const text = await readFile(path, "utf8").catch((error: unknown) => {
    throw new Error(`Could not read the seed file ${path}: ${describe(error)}`);
  });

  let raw: unknown;

  try {
    raw = JSON.parse(text);
  }
  catch (error) {
    throw new Error(`The seed file ${path} is not valid JSON: ${describe(error)}`);
  }

  const parsed = seedSchema(options).safeParse(raw);

  if (!parsed.success) {
    throw new Error(`Invalid seed file ${path}:\n${z.prettifyError(parsed.error)}`);
  }

  const directory = dirname(path);

  return {
    applications: await Promise.all(parsed.data.applications.map(async (application, index) => {
      const { certificate, certificateFile, ...saml } = application.saml;

      return {
        ...application,
        saml: {
          ...saml,
          certificate: certificate ?? await readCertificate(resolve(directory, certificateFile!), index),
        },
      };
    })),
  };
}

export function seedSchema(options: { reservedSlugs: string[] }) {
  return z
    .strictObject({
      applications: z.array(applicationSchema).min(1, "Add at least one application."),
    })
    .superRefine((seed, ctx) => {
      const seen = new Set<string>();

      seed.applications.forEach((application, index) => {
        if (options.reservedSlugs.includes(application.slug)) {
          ctx.addIssue({
            code: "custom",
            message: `${application.slug} is the gateway's own provider ID.`,
            path: ["applications", index, "slug"],
          });
        }

        if (seen.has(application.slug)) {
          ctx.addIssue({
            code: "custom",
            message: `${application.slug} is declared more than once.`,
            path: ["applications", index, "slug"],
          });
        }

        seen.add(application.slug);
      });
    });
}

function describe(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

async function readCertificate(file: string, index: number) {
  const certificate = await readFile(file, "utf8").catch((error: unknown) => {
    throw new Error(`applications[${index}].saml.certificateFile: could not read ${file}: ${describe(error)}`);
  });

  if (certificate.trim().length === 0) {
    throw new Error(`applications[${index}].saml.certificateFile: ${file} is empty.`);
  }

  return certificate.trim();
}
