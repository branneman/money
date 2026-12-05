// How far back each account's archive reaches, and where it has holes.
//
//   node scripts/archive-coverage.ts <data dir>
//   node --input-type=module-typescript - <data dir> < scripts/archive-coverage.ts
//
// The second form runs it where the repository is not, such as inside a container, so the
// file imports nothing but Node's own modules. It reads only each record's `source` and
// `date`, and prints counts, dates and account keys: never an amount, a name or a text.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const SOURCES = ["api", "import"] as const;
type Source = (typeof SOURCES)[number];

export interface Entry {
  readonly account: string;
  readonly source: Source;
  readonly date: string;
}

export interface SourceSummary {
  readonly source: Source;
  readonly records: number;
  readonly first: string;
  readonly last: string;
}

export interface AccountSummary {
  readonly account: string;
  readonly records: number;
  readonly bytes: number;
  readonly sources: readonly SourceSummary[];
  readonly first: string;
  readonly last: string;
  /** Months between the first and the last with no record from either source. */
  readonly emptyMonths: readonly string[];
  /** The longest run of days without a booking, between the first and the last. */
  readonly quietest: { readonly from: string; readonly to: string; readonly days: number } | null;
  /** Import records dated on or after the API start, which the app's view leaves out. */
  readonly hiddenImports: number;
  /** Month to the sources that have a record in it. */
  readonly months: ReadonlyMap<string, ReadonlySet<Source>>;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KEY = /^[a-z0-9-]+$/;
const YEAR_FILE = /^\d{4}\.json$/;
const DAY_MS = 86_400_000;

export const monthOf = (date: string): string => date.slice(0, 7);

/** Every month from `from` to `to`, both included, as `YYYY-MM`. */
export function monthsBetween(from: string, to: string): string[] {
  const months: string[] = [];
  let [year, month] = from.split("-").map(Number) as [number, number];
  const [endYear, endMonth] = to.split("-").map(Number) as [number, number];
  while (year < endYear || (year === endYear && month <= endMonth)) {
    months.push(`${year}-${String(month).padStart(2, "0")}`);
    month += 1;
    if (month === 13) [year, month] = [year + 1, 1];
  }
  return months;
}

const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

function quietest(dates: readonly string[]): AccountSummary["quietest"] {
  const days = [...new Set(dates)].sort();
  let best: AccountSummary["quietest"] = null;
  for (let i = 1; i < days.length; i++) {
    const gap = daysBetween(days[i - 1], days[i]) - 1;
    if (gap > 0 && (best === null || gap > best.days)) {
      best = { from: days[i - 1], to: days[i], days: gap };
    }
  }
  return best;
}

export function summarise(
  account: string,
  entries: readonly Entry[],
  bytes: number,
): AccountSummary {
  if (entries.length === 0) throw new Error(`${account}: no records`);
  const dates = entries.map((entry) => entry.date).sort();
  const first = dates[0];
  const last = dates.at(-1)!;

  const sources = SOURCES.flatMap((source): SourceSummary[] => {
    const own = entries
      .filter((entry) => entry.source === source)
      .map((e) => e.date)
      .sort();
    return own.length === 0
      ? []
      : [{ source, records: own.length, first: own[0], last: own.at(-1)! }];
  });

  const months = new Map<string, Set<Source>>();
  for (const entry of entries) {
    const month = monthOf(entry.date);
    months.set(month, (months.get(month) ?? new Set<Source>()).add(entry.source));
  }

  const apiStart = sources.find((summary) => summary.source === "api")?.first;
  const hiddenImports =
    apiStart === undefined
      ? 0
      : entries.filter((entry) => entry.source === "import" && entry.date >= apiStart).length;

  return {
    account,
    records: entries.length,
    bytes,
    sources,
    first,
    last,
    emptyMonths: monthsBetween(monthOf(first), monthOf(last)).filter((m) => !months.has(m)),
    quietest: quietest(dates),
    hiddenImports,
    months,
  };
}

/** `2023-01 … 2023-12 (12)`, `2024-06`: consecutive months folded into ranges. */
export function monthRanges(months: readonly string[]): string[] {
  const ranges: string[][] = [];
  for (const month of months) {
    const current = ranges.at(-1);
    const previous = current?.at(-1);
    if (
      current !== undefined &&
      previous !== undefined &&
      monthsBetween(previous, month).length === 2
    ) {
      current.push(month);
    } else {
      ranges.push([month]);
    }
  }
  return ranges.map((range) =>
    range.length === 1 ? range[0] : `${range[0]} … ${range.at(-1)!} (${range.length})`,
  );
}

const count = (n: number): string => n.toLocaleString("en-US");
const size = (bytes: number): string =>
  bytes >= 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} kB`;

function cell(sources: ReadonlySet<Source> | undefined): string {
  if (sources === undefined) return "·";
  if (sources.size === 2) return "#";
  return sources.has("api") ? "a" : "i";
}

export function render(summaries: readonly AccountSummary[]): string {
  const width = Math.max(...summaries.map((summary) => summary.account.length), 7) + 2;
  const lines: string[] = [];
  const total = summaries.reduce((sum, summary) => sum + summary.records, 0);
  lines.push(`${summaries.length} accounts, ${count(total)} records`, "");

  lines.push(
    `${"ACCOUNT".padEnd(width)}${"SOURCE".padEnd(8)}${"RECORDS".padStart(8)}  FIRST       LAST`,
  );
  for (const summary of summaries) {
    summary.sources.forEach((source, i) => {
      const name = i === 0 ? summary.account : "";
      lines.push(
        `${name.padEnd(width)}${source.source.padEnd(8)}${count(source.records).padStart(8)}  ${source.first}  ${source.last}`,
      );
    });
  }

  lines.push("", "Per account");
  for (const summary of summaries) {
    const months = monthsBetween(monthOf(summary.first), monthOf(summary.last)).length;
    lines.push(
      "",
      `${summary.account}: ${count(summary.records)} records, ${size(summary.bytes)}, ${summary.first} … ${summary.last}, ${months} months`,
    );
    lines.push(
      summary.emptyMonths.length === 0
        ? "  empty months:  none"
        : `  empty months:  ${monthRanges(summary.emptyMonths).join(", ")}`,
    );
    if (summary.quietest !== null) {
      const { from, to, days } = summary.quietest;
      lines.push(`  longest quiet: ${days} days, between ${from} and ${to}`);
    }
    const api = summary.sources.find((source) => source.source === "api");
    const imported = summary.sources.find((source) => source.source === "import");
    if (api !== undefined && imported !== undefined) {
      const overlap =
        imported.last >= api.first
          ? `both cover ${api.first} … ${imported.last < api.last ? imported.last : api.last}`
          : `no overlap, ${daysBetween(imported.last, api.first) - 1} days between import's last and api's first`;
      lines.push(
        `  import vs api: ${overlap}; ${count(summary.hiddenImports)} import records hidden`,
      );
    }
  }

  const all = summaries.flatMap((summary) => [...summary.months.keys()]).sort();
  const firstYear = Number(all[0].slice(0, 4));
  const lastYear = Number(all.at(-1)!.slice(0, 4));
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => firstYear + i);
  lines.push("", "Months  (a api, i import, # both, · nothing)", "");
  lines.push(
    " ".repeat(width) +
      years
        .map((year) => String(year).padEnd(13))
        .join("")
        .trimEnd(),
  );
  lines.push(
    " ".repeat(width) +
      years
        .map(() => "JFMAMJJASOND ")
        .join("")
        .trimEnd(),
  );
  for (const summary of summaries) {
    const row = years
      .map((year) =>
        monthsBetween(`${year}-01`, `${year}-12`)
          .map((month) => cell(summary.months.get(month)))
          .join(""),
      )
      .join(" ");
    lines.push(summary.account.padEnd(width) + row);
  }
  return lines.join("\n") + "\n";
}

// I/O: the archive's layout, as docs/archive-format.md has it. Names starting with a dot
// are not part of the archive; any other unexpected name is an error.
function readAccount(dataDir: string, account: string): AccountSummary {
  const entries: Entry[] = [];
  let bytes = 0;
  for (const source of readdirSync(join(dataDir, account)).filter((n) => !n.startsWith("."))) {
    if (source !== "api" && source !== "import") {
      throw new Error(`${account}: unexpected entry in the account's directory`);
    }
    for (const file of readdirSync(join(dataDir, account, source))) {
      if (file.startsWith(".")) continue;
      if (!YEAR_FILE.test(file)) throw new Error(`${account}/${source}: unexpected file`);
      const path = join(dataDir, account, source, file);
      bytes += statSync(path).size;
      const records: unknown = JSON.parse(readFileSync(path, "utf8"));
      if (!Array.isArray(records)) throw new Error(`${account}/${source}/${file}: not an array`);
      for (const record of records as { date?: unknown }[]) {
        if (typeof record.date !== "string" || !DATE.test(record.date)) {
          throw new Error(`${account}/${source}/${file}: a record without a valid date`);
        }
        entries.push({ account, source, date: record.date });
      }
    }
  }
  return summarise(account, entries, bytes);
}

export function main(dataDir: string | undefined): string {
  if (dataDir === undefined) throw new Error("usage: archive-coverage <data dir>");
  const accounts = readdirSync(dataDir)
    .filter((name) => !name.startsWith("."))
    .sort();
  for (const account of accounts) {
    if (!KEY.test(account)) throw new Error("an entry in the data directory is not an account key");
  }
  if (accounts.length === 0) throw new Error("no accounts in the data directory");
  return render(accounts.map((account) => readAccount(dataDir, account)));
}

if (import.meta.main) {
  process.stdout.write(main(process.argv[2]));
}
