import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("native/web share API contract", () => {
  it("points the iPhone extension to an implemented authenticated web route", () => {
    const swift = readFileSync(new URL("../../ios/ShareExtension/ShareViewController.swift", import.meta.url), "utf8");
    const path = swift.match(/appending\(path: "([^"]+)"\)/)?.[1];
    expect(path).toBeTruthy();
    const route = new URL("../app/" + path + "/route.ts", import.meta.url);
    expect(existsSync(route)).toBe(true);
    const routeSource = readFileSync(route, "utf8");
    expect(routeSource).toContain("getAuthenticatedUser(request)");
    const auth = readFileSync(new URL("../../lib/authenticated-user.ts", import.meta.url), "utf8");
    expect(auth).toMatch(/\.auth\.getUser\(/);
  });
});
