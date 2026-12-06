import { describe, expect, it } from "vitest";
import { compactTitle, descriptionPreview, isGenericPlatformDescription, isGenericSourceTitle, titleValidation, titleWordCount } from "./item-text";
describe("saved title limits", () => {
  it("accepts 29 words and rejects 30", () => {
    expect(titleValidation(Array(29).fill("a").join(" "))).toBeNull();
    expect(titleValidation(Array(30).fill("a").join(" "))).toContain("under 30");
  });
  it("normalizes Unicode whitespace and retains whole words within both limits", () => {
    expect(titleWordCount("hello\u00a0world\nagain")).toBe(3);
    const text = compactTitle(Array(40).fill("longword").join(" "));
    expect(text.length).toBeLessThanOrEqual(240);
    expect(titleWordCount(text)).toBeLessThanOrEqual(29);
    expect(text.endsWith("longword")).toBe(true);
  });
  it("removes social attribution and rejects empty or oversized edits", () => {
    expect(compactTitle('Nidhi Khosa on Instagram: “Chickpea burger”')).toBe("Chickpea burger");
    expect(titleValidation("  ")).toBeTruthy();
    expect(titleValidation("a".repeat(241))).toContain("240");
  });
  it("preserves intentionally edited provider wording", () => {
    const title = 'My trip on Instagram: "A custom title"';
    expect(compactTitle(title, false)).toBe(title);
  });
  it("recognizes punctuation-wrapped platform shells as generic titles", () => {
    expect(isGenericSourceTitle("- YouTube")).toBe(true);
    expect(isGenericSourceTitle("— Instagram —")).toBe(true);
    expect(isGenericSourceTitle("The Art of Knowing Yourself")).toBe(false);
  });
  it("recognizes YouTube's generic landing-page description", () => {
    expect(isGenericPlatformDescription("Enjoy the videos and music you love, upload original content, and share it all with friends, family, and the world on YouTube.")).toBe(true);
    expect(isGenericPlatformDescription("The Art of Knowing Yourself is a conversation about self-awareness.")).toBe(false);
  });
  it("shortens display previews without changing stored descriptions", () => {
    const original = "A full paragraph.\n\n" + "word ".repeat(200);
    expect(descriptionPreview(original).length).toBeLessThanOrEqual(501);
    expect(descriptionPreview(original)).toMatch(/…$/);
    expect(original).toContain("\n\n");
  });
});
