import { describe, expect, it } from "vitest";
import { formatCardCategory } from "./library-card-presentation";

describe("library card category", () => {
  it("combines the source and format into one compact category", () => {
    expect(formatCardCategory("Instagram", "Reel")).toBe("Instagram Reel");
    expect(formatCardCategory("GitHub", "Article")).toBe("GitHub Article");
  });

  it("omits a missing source or format without extra whitespace", () => {
    expect(formatCardCategory("YouTube", "")).toBe("YouTube");
    expect(formatCardCategory("", "Video")).toBe("Video");
  });
});
