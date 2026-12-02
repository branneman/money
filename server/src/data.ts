// GET /api/data: everything the browser needs for one person, cut to the owner sets they
// belong to. Nothing of any other set is read into the answer.
import { setsOfPerson } from "@money/shared";

import { withSession } from "./api.ts";
import type { Context } from "./api.ts";
import { transactionsOf } from "./archive.ts";
import { acceptsGzip, gzipReply, VARY } from "./http/compress.ts";
import { json, UNAVAILABLE } from "./reply.ts";
import type { Reply } from "./reply.ts";

export const data = (context: Context): Promise<Reply> =>
  withSession(context, async ({ person }, files) => {
    const { deps, request } = context;
    const { config } = files.serverConfig;
    const lenses = setsOfPerson(config, person.key);
    const accounts = [...new Set(lenses.flatMap((lens) => lens.accounts))];
    const transactions = await transactionsOf(deps.settings.dataDir, config, accounts);
    const categories = await deps.appData.categories();
    const rules = await Promise.all(lenses.map((lens) => deps.appData.rules(lens.key)));
    const overrides = await Promise.all(lenses.map((lens) => deps.appData.overrides(lens.key)));
    if (categories.state !== "ok") return UNAVAILABLE;
    const documents = <T>(reads: { state: string; document?: T }[]): T[] | null => {
      const found = reads.flatMap((read) => (read.state === "ok" ? [read.document as T] : []));
      return found.length === reads.length ? found : null;
    };
    const ruleDocs = documents(rules);
    const overrideDocs = documents(overrides);
    if (ruleDocs === null || overrideDocs === null) return UNAVAILABLE;
    const keyed = <T>(docs: T[]): Record<string, T> =>
      Object.fromEntries(lenses.map((lens, index) => [lens.key, docs[index]]));
    const reply = json(
      200,
      {
        person: person.key,
        lenses,
        transactions,
        categories: categories.document,
        rules: keyed(ruleDocs),
        overrides: keyed(overrideDocs),
      },
      VARY,
    );
    return acceptsGzip(request.headers["accept-encoding"]) ? gzipReply(reply) : reply;
  });
