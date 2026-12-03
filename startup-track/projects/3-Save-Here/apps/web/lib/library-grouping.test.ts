import { describe, expect, it } from "vitest";
import { libraryGroup, matchesLibraryGroup, semanticTags } from "./library-grouping";
describe("purpose-based library groups", () => {
  it("groups a travel reel under Places instead of To watch", () => {
    const item = { title: "Stay in Munnar", source_domain: "www.instagram.com", content_type: "instagram_reel", intent: "unknown" };
    expect(libraryGroup(item)).toBe("places");
    expect(matchesLibraryGroup(item,"watch")).toBe(false);
    expect(semanticTags(item)).toContain("travel");
  });
  it("honors an explicit user category over automatic guesses", () => {
    expect(libraryGroup({ title: "Travel video", intent: "watch" })).toBe("watch");
    expect(libraryGroup({ title: "Video", intent: "visit" })).toBe("places");
  });
  it("uses personal context and title for learning and recipes", () => {
    expect(libraryGroup({ title: "Workflow for AI Coding", source_domain: "youtu.be" })).toBe("ideas");
    expect(libraryGroup({ title: "Saved reel", user_note: "Try this recipe", source_domain: "instagram.com" })).toBe("recipes");
  });
  it("keeps unknown videos watchable and does not invent semantic tags", () => {
    const item = { title: "Saved video", source_domain: "youtube.com" };
    expect(libraryGroup(item)).toBe("watch");
    expect(semanticTags(item)).toEqual([]);
  });
});
