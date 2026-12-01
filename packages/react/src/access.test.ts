import { describe, expect, it } from "vitest";

import { toAccess } from "./access.ts";

interface Statements {
  dnc_runs: "read" | "retry" | "start";
}

describe("toAccess", () => {
  it("is pending until the gateway answers", () => {
    expect(toAccess<Statements>({ data: null, error: null, isPending: true })).toEqual({ status: "pending" });
  });

  it("is signed out on 401", () => {
    expect(toAccess<Statements>({ data: null, error: { status: 401, statusText: "Unauthorized" }, isPending: false }))
      .toEqual({ status: "signed-out" });
  });

  it("is no-access on 403", () => {
    expect(toAccess<Statements>({ data: null, error: { status: 403, statusText: "Forbidden" }, isPending: false }))
      .toEqual({ status: "no-access" });
  });

  it("reports any other failure as an error", () => {
    const error = { status: 404, statusText: "Not Found" };

    expect(toAccess<Statements>({ data: null, error, isPending: false })).toEqual({ error, status: "error" });
  });

  it("answers permission checks for a member", () => {
    const access = toAccess<Statements>({
      data: { application: "dnc-sync", permissions: { dnc_runs: ["read", "start"] }, roles: ["operator"] },
      error: null,
      isPending: false,
    });

    expect(access.status).toBe("member");
    expect(access.status === "member" && access.can("dnc_runs", "start")).toBe(true);
    expect(access.status === "member" && access.can("dnc_runs", "retry")).toBe(false);
  });
});
