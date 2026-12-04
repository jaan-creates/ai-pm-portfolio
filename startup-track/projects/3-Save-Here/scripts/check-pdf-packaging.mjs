import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
for (const route of ["v1/items/[id]/reprocess", "v1/captures", "api/share", "api/jobs/process"]) {
  const { files } = JSON.parse(readFileSync(`apps/web/.next/server/app/${route}/route.js.nft.json`, "utf8"));
  assert.ok(files.some((file) => file.endsWith("/pdfjs-dist/legacy/build/pdf.mjs")), `${route}: PDF parser missing from deployment trace`);
  assert.ok(files.some((file) => file.endsWith("/pdfjs-dist/legacy/build/pdf.worker.mjs")), `${route}: PDF worker missing from deployment trace`);
  assert.ok(files.some((file) => file.includes("canvas") && file.endsWith(".node")), `${route}: native PDF polyfills missing from deployment trace`);
}
console.log("PDF deployment packaging passed for capture, share, refresh and worker routes.");
