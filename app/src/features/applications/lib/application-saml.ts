import type { SamlAttributeNames } from "@/features/auth/lib/saml-mapping.ts";

import { env } from "@/config/env.ts";
import { buildSamlMapping } from "@/features/auth/lib/saml-mapping.ts";

export interface ApplicationSamlInput {
  attributes: SamlAttributeNames;
  certificate: string;
  entityId: string;
  entryPoint: string;
  origin: string;
}

export function applicationIssuer(slug: string) {
  return `${env.BETTER_AUTH_URL}/saml/sp/${slug}`;
}

export function applicationSamlConfig(input: ApplicationSamlInput) {
  return {
    cert: input.certificate,
    entryPoint: input.entryPoint,
    identifierFormat: "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress",
    idpInitiatedCallbackUrl: input.origin,
    idpMetadata: { entityID: input.entityId },
    mapping: buildSamlMapping(input.attributes),
    wantAssertionsSigned: true,
  };
}
