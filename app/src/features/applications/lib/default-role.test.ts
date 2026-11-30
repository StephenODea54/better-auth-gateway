import { describe, expect, it } from "vitest";

import { readDefaultRole, withDefaultRole } from "./default-role.ts";

describe("readDefaultRole", () => {
  it("reads the role from organization metadata", () => {
    expect(readDefaultRole("{\"defaultRole\":\"operator\"}")).toBe("operator");
  });

  it.each([null, undefined, "", "not json", "[]", "{\"defaultRole\":3}"])("ignores %j", (metadata) => {
    expect(readDefaultRole(metadata)).toBeUndefined();
  });
});

describe("withDefaultRole", () => {
  it("keeps other metadata", () => {
    expect(JSON.parse(withDefaultRole("{\"team\":\"ops\",\"defaultRole\":\"viewer\"}", "operator")))
      .toEqual({ defaultRole: "operator", team: "ops" });
  });

  it("starts from empty metadata", () => {
    expect(withDefaultRole(null, "operator")).toBe("{\"defaultRole\":\"operator\"}");
  });
});
