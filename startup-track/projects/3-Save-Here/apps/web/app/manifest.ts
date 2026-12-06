import type { MetadataRoute } from "next";

type ShareTargetManifest = MetadataRoute.Manifest & {
  share_target: {
    action: string;
    method: "GET";
    params: { title: string; text: string; url: string };
  };
};

export default function manifest(): ShareTargetManifest {
  return {
    name: "Save & Recall",
    short_name: "Save & Recall",
    description: "A private place for everything worth remembering.",
    start_url: "/",
    display: "standalone",
    background_color: "#121713",
    theme_color: "#121713",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
    share_target: {
      action: "/share",
      method: "GET",
      params: { title: "title", text: "text", url: "url" },
    },
  };
}
