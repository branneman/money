import { promisify } from "node:util";
import { gzip } from "node:zlib";

import type { Reply } from "../reply.ts";

const gzipped = promisify(gzip);

// Whether the client takes gzip: `gzip` listed, or `*` when gzip is not named, with a
// q-value that is not 0. A header sent twice arrives as a list.
export const acceptsGzip = (header: string | string[] | undefined): boolean => {
  if (header === undefined) return false;
  const text = Array.isArray(header) ? header.join(",") : header;
  const weights = new Map<string, number>();
  for (const item of text.split(",")) {
    const [coding, ...parameters] = item.split(";").map((part) => part.trim().toLowerCase());
    if (coding === "") continue;
    const q = parameters.find((parameter) => /^q\s*=/.test(parameter));
    const weight = q === undefined ? 1 : Number(q.replace(/^q\s*=\s*/, ""));
    weights.set(coding, Number.isNaN(weight) ? 0 : weight);
  }
  return (weights.get("gzip") ?? weights.get("*") ?? 0) > 0;
};

export const VARY = { Vary: "Accept-Encoding" } as const;

export const gzipReply = async (reply: Reply): Promise<Reply> => ({
  ...reply,
  headers: { ...reply.headers, ...VARY, "Content-Encoding": "gzip" },
  body: await gzipped(reply.body),
});
