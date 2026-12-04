import { describe, expect, it } from "vitest";
import { deriveItemTags } from "./item-tags";
describe("shared tag derivation", () => {
  it("uses title, full description, context and existing tags", () => {
    const tags = deriveItemTags({ title: "Chickpea burger", user_note: "For our beach trip", topics: ["Indian cooking"], ai_metadata: { preview_description: "A coding tutorial", suggested_tags: ["Fitness"] } });
    expect(tags).toEqual(expect.arrayContaining(["Indian cooking", "Fitness", "recipe", "travel", "learning"]));
  });
  it("deduplicates case-insensitively and excludes platform labels", () => {
    expect(deriveItemTags({ topics: ["Travel", "travel", "Instagram", "#Travel", "Video"], ai_metadata: { suggested_tags: ["TRAVEL"] } })).toEqual(["Travel"]);
  });
  it("retains at most six meaningful tags and does not turn a note into a tag", () => {
    expect(deriveItemTags({ topics: ["one", "two", "three", "four", "five", "six", "seven"] })).toHaveLength(6);
    expect(deriveItemTags({ user_note: "Remember this for later" })).toEqual([]);
  });
});
