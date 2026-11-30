import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadSeed, seedSchema } from "./seed-file.ts";

const options = { reservedSlugs: ["gateway"] };

function billingApp(overrides: Record<string, unknown> = {}) {
  return {
    defaultRole: "operator",
    name: "Billing Local",
    origin: "http://localhost:5173/",
    resources: { invoices: ["read", "issue", "void"] },
    roles: {
      operator: { invoices: ["read", "issue", "void"] },
      viewer: { invoices: ["read"] },
    },
    saml: {
      attributes: { firstName: "firstName", lastName: "lastName" },
      certificateFile: "keys/idp-cert.pem",
      entityId: "https://mock-okta.local/entityid/billing",
      entryPoint: "http://localhost:4000/api/namespace/billing/saml/sso",
    },
    slug: "billing",
    ...overrides,
  };
}

function issues(raw: unknown) {
  const result = seedSchema(options).safeParse(raw);

  return result.success ? [] : result.error.issues.map(issue => `${issue.path.join(".")}: ${issue.message}`);
}

async function writeSeed(seed: unknown, certificate?: string) {
  const directory = await mkdtemp(join(tmpdir(), "seed-"));

  if (certificate !== undefined) {
    await writeFile(join(directory, "cert.pem"), certificate);
  }

  const path = join(directory, "seed.json");
  await writeFile(path, typeof seed === "string" ? seed : JSON.stringify(seed));

  return path;
}

describe("seedSchema", () => {
  it("accepts the billing seed and normalises the origin", () => {
    const result = seedSchema(options).parse({ applications: [billingApp()] });

    expect(result.applications[0]?.origin).toBe("http://localhost:5173");
  });

  it("rejects a role that grants an undeclared action", () => {
    expect(issues({ applications: [billingApp({ defaultRole: undefined, roles: { viewer: { invoices: ["delete"] } } })] }))
      .toEqual(["applications.0.roles.viewer.invoices: invoices:delete is not an action of this application. Declare it under resources."]);
  });

  it("allows roles to grant built-in statements", () => {
    expect(issues({ applications: [billingApp({ defaultRole: undefined, roles: { manager: { member: ["create"] } } })] })).toEqual([]);
  });

  it("rejects a default role that is not declared", () => {
    expect(issues({ applications: [billingApp({ defaultRole: "editor" })] }))
      .toEqual(["applications.0.defaultRole: Declare editor under roles, or use admin or member."]);
  });

  it("allows member as a default role", () => {
    expect(issues({ applications: [billingApp({ defaultRole: "member" })] })).toEqual([]);
  });

  it("rejects a resource key that is not an identifier", () => {
    expect(issues({ applications: [billingApp({ defaultRole: undefined, resources: { "Invoice Runs": ["read"] }, roles: {} })] }))
      .toEqual(["applications.0.resources.Invoice Runs: Use lowercase letters, numbers, hyphens and underscores."]);
  });

  it("rejects built-in role names", () => {
    expect(issues({ applications: [billingApp({ defaultRole: undefined, roles: { owner: {} } })] }))
      .toEqual(["applications.0.roles.owner: This is a built-in role name."]);
  });

  it("rejects a slug that the dashboard would not derive", () => {
    expect(issues({ applications: [billingApp({ slug: "Billing Portal" })] })).toHaveLength(1);
  });

  it("rejects the gateway's own provider ID and duplicate slugs", () => {
    expect(issues({ applications: [billingApp({ slug: "gateway" }), billingApp(), billingApp()] })).toEqual([
      "applications.0.slug: gateway is the gateway's own provider ID.",
      "applications.2.slug: billing is declared more than once.",
    ]);
  });

  it("requires exactly one certificate source", () => {
    const saml = { ...billingApp().saml, certificate: "pem" };

    expect(issues({ applications: [billingApp({ saml })] }))
      .toEqual(["applications.0.saml.certificate: Set exactly one of certificate or certificateFile."]);
  });

  it("rejects unknown keys", () => {
    expect(issues({ applications: [billingApp({ members: [] })] })).toHaveLength(1);
  });

  it("rejects an origin without an http scheme", () => {
    expect(issues({ applications: [billingApp({ origin: "localhost:5173" })] }))
      .toEqual(["applications.0.origin: Enter a full URL, for example http://localhost:5173."]);
  });
});

describe("loadSeed", () => {
  it("reads the certificate relative to the seed file", async () => {
    const saml = { ...billingApp().saml, certificateFile: "cert.pem" };
    const path = await writeSeed({ applications: [billingApp({ saml })] }, "-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----\n");

    const seed = await loadSeed(path, options);

    expect(seed.applications[0]?.saml.certificate).toBe("-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----");
    expect(seed.applications[0]?.saml).not.toHaveProperty("certificateFile");
  });

  it("names the missing certificate file", async () => {
    const path = await writeSeed({ applications: [billingApp()] });

    await expect(loadSeed(path, options)).rejects.toThrow(/applications\[0\]\.saml\.certificateFile: could not read .*keys\/idp-cert\.pem/);
  });

  it("reports invalid JSON", async () => {
    const path = await writeSeed("{");

    await expect(loadSeed(path, options)).rejects.toThrow(`The seed file ${path} is not valid JSON`);
  });

  it("reports every schema problem with its path", async () => {
    const path = await writeSeed({ applications: [billingApp({ origin: "localhost", slug: "" })] });

    await expect(loadSeed(path, options)).rejects.toThrow(/Invalid seed file[\s\S]*applications\[0\]\.origin[\s\S]*applications\[0\]\.slug/);
  });
});
