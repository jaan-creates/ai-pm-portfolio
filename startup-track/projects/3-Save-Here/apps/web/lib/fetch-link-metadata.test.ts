import { beforeEach, describe, expect, it, vi } from "vitest";

const { requestPublicSourceMock } = vi.hoisted(() => ({ requestPublicSourceMock: vi.fn() }));
vi.mock("./public-source", () => ({
  requestPublicSource: requestPublicSourceMock,
  isSafePublicUrl: () => true,
}));

import { fetchLinkMetadata } from "./fetch-link-metadata";

const videoUrl = "https://www.youtube.com/watch?v=video123";
const genericPage = '<html><head><meta property="og:title" content="- YouTube"><meta property="og:description" content="Enjoy the videos and music you love, upload original content, and share it all with friends, family, and the world on YouTube."></head></html>';

function response(url: string, body: string, mime: string) {
  return { response: { url, body: Buffer.from(body), mime } };
}

describe("YouTube title metadata", () => {
  beforeEach(() => requestPublicSourceMock.mockReset());

  it("uses the video oEmbed title when YouTube page metadata is only '- YouTube'", async () => {
    requestPublicSourceMock
      .mockResolvedValueOnce(response(videoUrl, genericPage, "text/html"))
      .mockResolvedValueOnce(response("https://www.youtube.com/oembed", JSON.stringify({ title: "The Only 37 Minutes You Need To Stop Living Someone Else's Life | Robert Greene Motivation", thumbnail_url: "https://i.ytimg.com/vi/video123/hqdefault.jpg" }), "application/json"));

    const result = await fetchLinkMetadata(videoUrl);
    expect(result.metadata?.title).toBe("The Only 37 Minutes You Need To Stop Living Someone Else's Life | Robert Greene Motivation");
    expect(result.metadata?.imageUrl).toBe("https://i.ytimg.com/vi/video123/hqdefault.jpg");
  });

  it("does not promote a platform shell title when YouTube oEmbed is unavailable", async () => {
    requestPublicSourceMock
      .mockResolvedValueOnce(response(videoUrl, genericPage, "text/html"))
      .mockResolvedValueOnce({ reason: "restricted" });

    const result = await fetchLinkMetadata(videoUrl);
    expect(result.metadata?.title).toBeNull();
  });
});
