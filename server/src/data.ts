// GET /api/data: everything the browser needs for one person, cut to the owner sets they
// belong to. Nothing of any other set is read into the answer, except the key, owners and
// number of another person's account whose number already reaches them, and the movements of
// the person's savings accounts, which `savingsOf` alone finds on accounts they do not read.
import { numbersSeen, otherAccountsOf, plainIban, setsOfPerson } from "@money/shared";

import { withSession } from "./api.ts";
import type { Context } from "./api.ts";
import type { Read } from "./app-data.ts";
import { transactionsOf } from "./archive.ts";
import { savingsOf } from "./savings.ts";
import { acceptsGzip, gzipReply, VARY } from "./http/compress.ts";
import { json, UNAVAILABLE } from "./reply.ts";
import type { Reply } from "./reply.ts";

export const data = (context: Context): Promise<Reply> =>
  withSession(context, async ({ person }, files) => {
    const { deps, request } = context;
    const { config } = files.serverConfig;
    const lenses = setsOfPerson(config, person.key);
    const accounts = [...new Set(lenses.flatMap((lens) => lens.accounts))];
    // The IBAN of each of those accounts that has one, so the browser can tell a payment to or
    // from one of them. The accounts of other people are not among them; `otherAccounts` below
    // holds those the person may name.
    const accountNumbers = Object.fromEntries(
      accounts.flatMap((key) => {
        const iban = config.accounts[key]?.iban;
        return iban === undefined ? [] : [[key, plainIban(iban)]];
      }),
    );
    // The keys of those accounts that are savings accounts.
    const savingsAccounts = accounts.filter((key) => config.accounts[key]?.savings === true);
    // The keys of those accounts that are closed.
    const closedAccounts = accounts.filter((key) => config.accounts[key]?.closed === true);
    const categories = await deps.appData.categories();
    const rules = await Promise.all(lenses.map((lens) => deps.appData.rules(lens.key)));
    const overrides = await Promise.all(lenses.map((lens) => deps.appData.overrides(lens.key)));
    const oneOffs = await Promise.all(lenses.map((lens) => deps.appData.oneOffs(lens.key)));
    const trips = await Promise.all(lenses.map((lens) => deps.appData.trips(lens.key)));
    const recurring = await Promise.all(lenses.map((lens) => deps.appData.recurring(lens.key)));
    const pots = await Promise.all(lenses.map((lens) => deps.appData.pots(lens.key)));
    const documents = <T>(reads: Read<T>[]): T[] | null => {
      const found = reads.flatMap((read) => (read.state === "ok" ? [read.document] : []));
      return found.length === reads.length ? found : null;
    };
    const ruleDocs = documents(rules);
    const overrideDocs = documents(overrides);
    const oneOffDocs = documents(oneOffs);
    const tripDocs = documents(trips);
    const recurringDocs = documents(recurring);
    const potDocs = documents(pots);
    const preferences = await deps.appData.preferences(person.key);
    if (
      categories.state !== "ok" ||
      ruleDocs === null ||
      overrideDocs === null ||
      oneOffDocs === null ||
      tripDocs === null ||
      recurringDocs === null ||
      potDocs === null ||
      preferences.state !== "ok"
    ) {
      return UNAVAILABLE;
    }
    const transactions = await transactionsOf(deps.settings.dataDir, config, accounts);
    const savingsMovements = await savingsOf(deps.settings.dataDir, config, savingsAccounts);
    // The compact number of each account on the other side of one of those movements: its key
    // already reaches the person, so it may be named as one whose number has been seen.
    const otherNumbers = Object.values(savingsMovements).flatMap((movements) =>
      movements.flatMap(({ other }) => {
        const iban = other === null ? undefined : config.accounts[other]?.iban;
        return iban === undefined ? [] : [plainIban(iban)];
      }),
    );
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
        oneOffs: keyed(oneOffDocs),
        trips: keyed(tripDocs),
        recurring: keyed(recurringDocs),
        pots: keyed(potDocs),
        savingsMovements,
        accountNumbers,
        savingsAccounts,
        closedAccounts,
        // The key, owners and number of each account of a person they share a set with, outside
        // their own sets, whose number they have already seen, so a payment to or from it can be
        // named, or that is on the other side of a movement of their savings. Nothing of its
        // transactions.
        otherAccounts: otherAccountsOf(
          config,
          person.key,
          new Set([
            ...numbersSeen(
              transactions,
              ruleDocs.flatMap((document) => document.rules),
            ),
            ...otherNumbers,
          ]),
        ),
        preferences: preferences.document,
      },
      VARY,
    );
    return acceptsGzip(request.headers["accept-encoding"]) ? gzipReply(reply) : reply;
  });
