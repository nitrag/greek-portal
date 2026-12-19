import { describe, expect, it } from "vitest";
import { labelForRole, labelForStatus } from "@/lib/format";

describe("labelForStatus / labelForRole", () => {
  it("renders Capital Case labels", () => {
    expect(["active", "inactive", "deceased"].map(labelForStatus)).toEqual(["Active", "Inactive", "Deceased"]);
    expect(["member", "officer", "alumni"].map(labelForRole)).toEqual(["Member", "Officer", "Alumni"]);
  });
  it("tolerates odd input", () => {
    expect(labelForRole(null)).toBe("");
    expect(labelForStatus("ACTIVE")).toBe("Active");
  });
});
