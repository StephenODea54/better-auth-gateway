import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadSeed, seedSchema } from "./seed-file.ts";

const options = { reservedSlugs: ["gateway"] };

function dncSync(overrides: Record<string, unknown> = {}) {
  return {
    defaultRole: "operator",
    name: "DNC Sync Local",
    origin: "http://localhost:5173/",
    resources: { dnc_runs: ["read", "start", "retry"] },
    roles: {
      operator: { dnc_runs: ["read", "start", "retry"] },
      viewer: { dnc_runs: ["read"] },
    },
    saml: {
      attributes: { firstName: "firstName", lastName: "lastName" },
      certificateFile: "keys/idp-cert.pem",
      entityId: "https://mock-okta.local/entityid/dnc-sync",
      entryPoint: "http://localhost:4000/api/namespace/dnc-sync/saml/sso",
    },
    slug: "dnc-sync",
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
  it("accepts the DNC Sync seed and normalises the origin", () => {
    const result = seedSchema(options).parse({ applications: [dncSync()] });

    expect(result.applications[0]?.origin).toBe("http://localhost:5173");
  });

  it("rejects a role that grants an undeclared action", () => {
    expect(issues({ applications: [dncSync({ defaultRole: undefined, roles: { viewer: { dnc_runs: ["delete"] } } })] }))
      .toEqual(["applications.0.roles.viewer.dnc_runs: dnc_runs:delete is not an action of this application. Declare it under resources."]);
  });

  it("allows roles to grant built-in statements", () => {
    expect(issues({ applications: [dncSync({ defaultRole: undefined, roles: { manager: { member: ["create"] } } })] })).toEqual([]);
  });

  it("rejects a default role that is not declared", () => {
    expect(issues({ applications: [dncSync({ defaultRole: "editor" })] }))
      .toEqual(["applications.0.defaultRole: Declare editor under roles, or use admin or member."]);
  });

  it("allows member as a default role", () => {
    expect(issues({ applications: [dncSync({ defaultRole: "member" })] })).toEqual([]);
  });

  it("rejects a resource key that is not an identifier", () => {
    expect(issues({ applications: [dncSync({ defaultRole: undefined, resources: { "DNC Runs": ["read"] }, roles: {} })] }))
      .toEqual(["applications.0.resources.DNC Runs: Use lowercase letters, numbers, hyphens and underscores."]);
  });

  it("rejects built-in role names", () => {
    expect(issues({ applications: [dncSync({ defaultRole: undefined, roles: { owner: {} } })] }))
      .toEqual(["applications.0.roles.owner: This is a built-in role name."]);
  });

  it("rejects a slug that the dashboard would not derive", () => {
    expect(issues({ applications: [dncSync({ slug: "DNC Sync" })] })).toHaveLength(1);
  });

  it("rejects the gateway's own provider ID and duplicate slugs", () => {
    expect(issues({ applications: [dncSync({ slug: "gateway" }), dncSync(), dncSync()] })).toEqual([
      "applications.0.slug: gateway is the gateway's own provider ID.",
      "applications.2.slug: dnc-sync is declared more than once.",
    ]);
  });

  it("requires exactly one certificate source", () => {
    const saml = { ...dncSync().saml, certificate: "pem" };

    expect(issues({ applications: [dncSync({ saml })] }))
      .toEqual(["applications.0.saml.certificate: Set exactly one of certificate or certificateFile."]);
  });

  it("rejects unknown keys", () => {
    expect(issues({ applications: [dncSync({ members: [] })] })).toHaveLength(1);
  });

  it("rejects an origin without an http scheme", () => {
    expect(issues({ applications: [dncSync({ origin: "localhost:5173" })] }))
      .toEqual(["applications.0.origin: Enter a full URL, for example http://localhost:5173."]);
  });
});

describe("loadSeed", () => {
  it("reads the certificate relative to the seed file", async () => {
    const saml = { ...dncSync().saml, certificateFile: "cert.pem" };
    const path = await writeSeed({ applications: [dncSync({ saml })] }, "-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----\n");

    const seed = await loadSeed(path, options);

    expect(seed.applications[0]?.saml.certificate).toBe("-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----");
    expect(seed.applications[0]?.saml).not.toHaveProperty("certificateFile");
  });

  it("names the missing certificate file", async () => {
    const path = await writeSeed({ applications: [dncSync()] });

    await expect(loadSeed(path, options)).rejects.toThrow(/applications\[0\]\.saml\.certificateFile: could not read .*keys\/idp-cert\.pem/);
  });

  it("reports invalid JSON", async () => {
    const path = await writeSeed("{");

    await expect(loadSeed(path, options)).rejects.toThrow(`The seed file ${path} is not valid JSON`);
  });

  it("reports every schema problem with its path", async () => {
    const path = await writeSeed({ applications: [dncSync({ origin: "localhost", slug: "" })] });

    await expect(loadSeed(path, options)).rejects.toThrow(/Invalid seed file[\s\S]*applications\[0\]\.origin[\s\S]*applications\[0\]\.slug/);
  });
});
