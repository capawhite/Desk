import { describe, expect, it } from "vitest";
import { translate } from "./translate";

describe("translate", () => {
  it("returns English strings", () => {
    expect(translate("en", "nav.gym")).toBe("Gym");
  });

  it("returns Spanish strings", () => {
    expect(translate("es", "nav.gym")).toBe("Gimnasio");
  });

  it("interpolates vars", () => {
    expect(translate("en", "home.cardsSaved", { count: 3 })).toBe("3 cards saved");
  });

  it("picks plural form", () => {
    expect(translate("en", "home.cardsDue", { count: 1 })).toBe("1 card due");
    expect(translate("en", "home.cardsDue", { count: 4 })).toBe("4 cards due");
  });

  it("falls back to key when missing", () => {
    expect(translate("en", "nav.gym")).toBe("Gym");
  });
});
