import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  chartCopy,
  datedCopy,
  inboxCopy,
  incomeCopy,
  labels,
  oneOffCopy,
  rulesCopy,
  tableCopy,
  totalsCopy,
  wallCopy,
} from "./copy.ts";
import { formatMonthLong, formatWholeEuros } from "./format.ts";

// Every string and template literal in a TypeScript source, comments left out. A template
// gives its text with each ${…} as "…", and the strings inside the ${…} on their own.
// Enough for copy.ts, which holds no regular expression literal.
const literalsOf = (source: string): string[] => {
  const found: string[] = [];
  let at = 0;

  const quoted = (quote: string): void => {
    let text = "";
    at += 1;
    while (source[at] !== quote) {
      if (at >= source.length) throw new Error("a string that does not end");
      if (source[at] === "\\") {
        text += source[at + 1];
        at += 2;
      } else {
        text += source[at];
        at += 1;
      }
    }
    at += 1;
    found.push(text);
  };

  const template = (): void => {
    let text = "";
    at += 1;
    while (source[at] !== "`") {
      if (at >= source.length) throw new Error("a template that does not end");
      if (source[at] === "\\") {
        text += source[at + 1];
        at += 2;
      } else if (source.startsWith("${", at)) {
        at += 2;
        code("}");
        at += 1;
        text += "…";
      } else {
        text += source[at];
        at += 1;
      }
    }
    at += 1;
    found.push(text);
  };

  // Code up to the closing character at this depth, or to the end for none.
  const code = (closing: string | null): void => {
    let depth = 0;
    while (at < source.length) {
      const char = source[at];
      if (source.startsWith("//", at)) {
        const end = source.indexOf("\n", at);
        at = end === -1 ? source.length : end;
      } else if (source.startsWith("/*", at)) {
        const end = source.indexOf("*/", at + 2);
        if (end === -1) throw new Error("a comment that does not end");
        at = end + 2;
      } else if (char === '"' || char === "'") {
        quoted(char);
      } else if (char === "`") {
        template();
      } else if (char === "{") {
        depth += 1;
        at += 1;
      } else if (char === "}" && depth > 0) {
        depth -= 1;
        at += 1;
      } else if (char === closing) {
        return;
      } else {
        at += 1;
      }
    }
    if (closing !== null) throw new Error(`no closing ${closing}`);
  };

  code(null);
  return found;
};

const source = readFileSync(new URL("./copy.ts", import.meta.url), "utf8");
const literals = literalsOf(source);

test("the reader finds strings and templates, and leaves comments out", () => {
  const sample = [
    "// Don't! A comment.",
    "/* Nor this! */",
    `const a = { b: "one", c: 'two', d: (n: number) => \`\${n === 1 ? "x" : \`\${n} y\`} z\` };`,
  ].join("\n");
  assert.deepEqual(literalsOf(sample), ["one", "two", "x", "… y", "… z"]);
});

test("the copy is read: its name and the empty inbox are among its strings", () => {
  assert.ok(literals.includes("Money"));
  assert.ok(literals.includes("Nothing left to categorise."));
});

test("no string the app shows raises its voice: no exclamation mark", () => {
  assert.deepEqual(
    literals.filter((text) => text.includes("!")),
    [],
  );
});

test("no string the app shows holds an emoji", () => {
  assert.deepEqual(
    literals.filter((text) => /\p{Extended_Pictographic}/u.test(text)),
    [],
  );
});

test("the copy is in British spelling", () => {
  const american = /categoriz|\bcolor|\bcanceled|\bcanceling|organiz|recogniz|\bfavorite/i;
  assert.deepEqual(
    literals.filter((text) => american.test(text)),
    [],
  );
});

test("a count in the copy is grouped in thousands", () => {
  assert.equal(inboxCopy.left(1240), "1,240 left");
  assert.equal(tableCopy.count(1240), "1,240 transactions");
  assert.equal(tableCopy.shown(200, 3412), "Showing 200 of 3,412");
});

test("an inbox emptied by skipping says the skipped come back, not that nothing is left", () => {
  // The line stands in for the empty one, and the count beside it still holds the skipped
  // rows: a skip defers a row for this visit, it does not categorise it.
  for (const n of [1, 3]) {
    const line = inboxCopy.skipped(n);
    assert.ok(line.includes(`${n} skipped`), line);
    assert.match(line, /comes? back/);
    assert.doesNotMatch(line, /nothing left/i);
  }
});

test("the suggestion says only what its how makes true", () => {
  // "hand" is a strict majority by hand; "rule" is at least half by a rule, a tie included,
  // so it cannot be read as most.
  assert.equal(
    inboxCopy.suggestion("Eating out", 3, "hand"),
    "3 others from this counterparty are Eating out, most set by hand.",
  );
  assert.equal(
    inboxCopy.suggestion("Eating out", 2, "rule"),
    "2 others from this counterparty are Eating out.",
  );
  assert.equal(
    inboxCopy.suggestion("Eating out", 1, "hand"),
    "1 other from this counterparty is Eating out, set by hand.",
  );
  assert.equal(
    inboxCopy.suggestion("Eating out", 1, "rule"),
    "1 other from this counterparty is Eating out, set by a rule.",
  );
});

test("a rule's place in Between us is said in words up to nine, in figures after", () => {
  assert.equal(rulesCopy.checked(2, 3), "checked second of three");
  assert.equal(rulesCopy.checked(1, 1), "checked first of one");
  assert.equal(rulesCopy.checked(9, 12), "checked ninth of 12");
  assert.equal(rulesCopy.checked(11, 23), "checked 11th of 23");
  assert.equal(rulesCopy.checked(21, 23), "checked 21st of 23");
  assert.equal(rulesCopy.checked(22, 23), "checked 22nd of 23");
  assert.equal(rulesCopy.checked(13, 23), "checked 13th of 23");
  assert.equal(rulesCopy.checked(103, 112), "checked 103rd of 112");
  assert.equal(rulesCopy.checked(112, 112), "checked 112th of 112");
});

test("Checked offers each place as the panel says it, starting with a capital", () => {
  assert.equal(rulesCopy.checkedOption(2, 3), "Second of three");
  assert.equal(rulesCopy.checkedOption(11, 23), "11th of 23");
});

test("putting in order says what moved as the tabs say it", () => {
  assert.equal(
    rulesCopy.putInOrderHelp,
    "Between us is checked first, then Common, then Date ranges, which take over on their days. Each rule keeps its place within its tab.",
  );
  assert.equal(rulesCopy.nowTakeOver(1), "1 Date range now takes over on its days:");
  assert.equal(rulesCopy.nowTakeOver(20), "20 Date ranges now take over on their days:");
  assert.equal(rulesCopy.nowBeforeCommon(1), "1 Between us rule is now checked before Common:");
  assert.equal(rulesCopy.nowBeforeCommon(2), "2 Between us rules are now checked before Common:");
  assert.equal(
    rulesCopy.putInOrderDone(21, 17),
    "Rules put in order: 21 moved. 17 transactions changed category.",
  );
  assert.equal(
    rulesCopy.putInOrderDone(1, 0),
    "Rules put in order: 1 moved. No transaction changed category.",
  );
});

test("a dated rule's help says the tab it goes in, as the tabs do", () => {
  assert.equal(
    datedCopy.help,
    "It goes in Date ranges: on its days it takes over the categories ticked below. Only the dates and those categories go into it.",
  );
  assert.ok(datedCopy.help.includes(rulesCopy.tabs["date-ranges"]));
});

test("a chart names its lens, and says when there is nothing to chart", () => {
  assert.equal(chartCopy.lensName(["mila"]), "Mila");
  assert.equal(chartCopy.lensName(["mila", "tom"]), "Ours");
  assert.equal(
    chartCopy.nothingYet("December"),
    "Nothing to chart yet: the first full month is December.",
  );
  assert.equal(
    chartCopy.currentLeftOut("December"),
    "December so far is in neither the chart nor the table.",
  );
});

test("owners are named by first name, and several as Ours", () => {
  assert.equal(rulesCopy.owners(["mila"]), "Mila");
  assert.equal(rulesCopy.owners(["mila", "tom"]), "Ours");
});

test("the totals say what was kept over the months shown, counting them", () => {
  assert.equal(labels.totals, "Totals");
  assert.equal(totalsCopy.title, "Totals");
  assert.equal(totalsCopy.span("Dec 2025", "Nov 2026"), "Dec 2025 – Nov 2026");
  assert.equal(
    totalsCopy.keptOver("€1,431", "€119", 12),
    "Kept €1,431 over these 12 months, €119 a month.",
  );
  assert.equal(
    totalsCopy.keptOver("€1,431", "€159", 9),
    "Kept €1,431 over these 9 months, €159 a month.",
  );
  assert.equal(
    totalsCopy.overspentOver("€1,569", "€131", 12),
    "€1,569 more went out than came in over these 12 months, €131 a month.",
  );
  assert.equal(
    totalsCopy.overspentOver("€1,569", "€174", 9),
    "€1,569 more went out than came in over these 9 months, €174 a month.",
  );
});

test("over a single month counted, the totals name the month", () => {
  assert.equal(totalsCopy.keptIn("€40", "November 2026"), "Kept €40 in November 2026.");
  assert.equal(
    totalsCopy.overspentIn("€40", "November 2026"),
    "€40 more went out than came in in November 2026.",
  );
});

test("one month is read on its own, beside the average per month", () => {
  assert.equal(totalsCopy.twelveMonths, "Twelve months");
  assert.equal(totalsCopy.calendarMonths, "Calendar months, in euros.");
  assert.equal(totalsCopy.whichMonth, "Which month");
  assert.equal(totalsCopy.keptIn("€355", "November"), "Kept €355 in November.");
  assert.equal(
    totalsCopy.overspentIn("€120", "November"),
    "€120 more went out than came in in November.",
  );
  assert.equal(totalsCopy.keptSoFar("€1,040", "December"), "Kept €1,040 so far in December.");
  assert.equal(
    totalsCopy.overspentSoFar("€80", "December"),
    "€80 more went out than came in so far in December.",
  );
  assert.equal(
    totalsCopy.averageOf("Dec 2025", "Nov 2026"),
    "Per month is the average of Dec 2025 to Nov 2026.",
  );
  assert.equal(totalsCopy.monthSoFar("December 2026"), "December 2026, so far");
  assert.equal(totalsCopy.previousMonth("October 2026"), "Previous month: October 2026");
  assert.equal(totalsCopy.nextMonth("December 2026, so far"), "Next month: December 2026, so far");
  assert.equal(totalsCopy.tapHint, "Tap an amount to see its transactions.");
  assert.equal(totalsCopy.oneMonthHint, "Every amount opens its transactions in Transactions.");
});

test("the totals' lines under the table", () => {
  assert.equal(
    totalsCopy.otherCurrencies(1),
    "1 transaction in another currency is not in these totals.",
  );
  assert.equal(
    totalsCopy.otherCurrencies(3),
    "3 transactions in other currencies are not in these totals.",
  );
  assert.equal(
    totalsCopy.otherCurrencies(1240),
    "1,240 transactions in other currencies are not in these totals.",
  );
  assert.equal(totalsCopy.uncategorisedNote, "Uncategorised is in neither Spending nor Kept.");
  assert.equal(
    totalsCopy.hint,
    "Every amount opens its transactions in Transactions. Choose a month to read it on its own.",
  );
  assert.equal(
    totalsCopy.explain,
    "Calendar months, in euros. Spending is fixed costs, day to day and irregular; Not spending and Own accounts are left out.",
  );
  assert.equal(totalsCopy.empty, "No transactions in this lens yet.");
});

test("a cell of the totals is named for what it opens; the amount alone is shown", () => {
  assert.equal(
    totalsCopy.cell("Groceries", "November 2026", "€654"),
    "Groceries, November 2026: €654. Show its transactions.",
  );
  // After a month header's visible words, hidden: "Nov 2026, on its own".
  assert.equal(totalsCopy.onItsOwn, ", on its own");
  assert.equal(totalsCopy.monthSoFar("December 2026"), "December 2026, so far");
  assert.equal(totalsCopy.totalOver("Dec 2025 – Nov 2026"), "Total over Dec 2025 – Nov 2026");
  assert.equal(
    totalsCopy.perMonthOver("Dec 2025 – Nov 2026"),
    "Per month over Dec 2025 – Nov 2026",
  );
});

test("the one-offs' words count what they mark, and name who marked one and when", () => {
  assert.equal(oneOffCopy.markSelected(3), "Mark as one-off (3)");
  assert.equal(oneOffCopy.unmarkSelected(2), "Not one-offs (2)");
  assert.equal(oneOffCopy.markedBy("Mila", "15 Dec 2026"), "Marked by Mila on 15 Dec 2026");
  assert.equal(oneOffCopy.marked(1), "Marked as one-off.");
  assert.equal(oneOffCopy.marked(1200), "1,200 marked as one-offs.");
  assert.equal(oneOffCopy.unmarked(1), "One-off mark removed.");
  assert.equal(oneOffCopy.unmarked(3), "3 one-off marks removed.");
});

test("the one-offs' lines under Totals count them", () => {
  assert.equal(oneOffCopy.holds(1), "These months hold 1 one-off.");
  assert.equal(oneOffCopy.holds(3), "These months hold 3 one-offs.");
  assert.equal(oneOffCopy.leavingOut(1), "Leaving out 1 one-off.");
  assert.equal(oneOffCopy.leavingOut(3), "Leaving out 3 one-offs.");
});

test("the wall chart's sentences", () => {
  assert.equal(labels.wallChart, "Wall chart");
  const march = formatMonthLong("2025-03");
  assert.equal(
    wallCopy.finding(true, "in", march),
    "Averaged over 12 months, more has come in than gone out since March 2025.",
  );
  assert.equal(
    wallCopy.finding(true, "out", march),
    "Averaged over 12 months, more has gone out than come in since March 2025.",
  );
  assert.equal(
    wallCopy.finding(true, "in", null),
    "Averaged over 12 months, more has come in than gone out in every month shown.",
  );
  assert.equal(
    wallCopy.finding(false, "in", march),
    "More has come in than gone out since March 2025.",
  );
  assert.equal(
    wallCopy.explain("Ours", "Aug 2023", "Nov 2026"),
    "Ours, Aug 2023 to Nov 2026, in euros. The lines are the average of the 12 months up to each month; each month on its own is the faint line behind. Came in is income and money in from our other lenses; went out is spending and money out to them.",
  );
  assert.equal(
    wallCopy.explainShort("Ours", "Aug 2023", "Feb 2024", 7),
    "Ours, Aug 2023 to Feb 2024, in euros. Twelve months are needed for the average; this lens has 7. Came in is income and money in from our other lenses; went out is spending and money out to them.",
  );
  assert.equal(
    wallCopy.oneOff("New washing machine", "€890"),
    "One-off: New washing machine, €890",
  );
  assert.equal(wallCopy.oneOff(null, "€890"), "One-off: €890");
  assert.equal(wallCopy.more(2), "and 2 more");
});

test("the income chart's sentences", () => {
  const euros = (cents: number) => formatWholeEuros(cents, { symbol: true });
  assert.equal(labels.income, "Income");
  assert.equal(incomeCopy.title, "Income");
  assert.equal(
    incomeCopy.lead(euros(341000), 40),
    "Income averaged €3,410 a month over 40 months.",
  );
  assert.equal(incomeCopy.lead("€3,410", 1), "Income averaged €3,410 a month over 1 month.");
  assert.equal(
    incomeCopy.lowestLine(euros(215000), formatMonthLong("2025-08")),
    "Lowest: €2,150 in August 2025.",
  );
  assert.equal(
    incomeCopy.explain("Mila", "Aug 2023", "Nov 2026"),
    "Mila, Aug 2023 to Nov 2026: the Income group, per calendar month, in euros.",
  );
  assert.equal(incomeCopy.steady, "The same most months, so no lowest month is drawn.");
  assert.equal(incomeCopy.average(euros(341000)), "Average €3,410");
  assert.equal(incomeCopy.lowest(euros(215000)), "Lowest €2,150");
  assert.equal(incomeCopy.income, "Income");
  assert.equal(incomeCopy.averageMark, "Average");
  assert.equal(incomeCopy.lowestMark, "Lowest");
  assert.equal(incomeCopy.payments(euros(215000), 3), "€2,150 in 3 payments.");
  assert.equal(incomeCopy.payments(euros(215000), 1), "€2,150 in 1 payment.");
  assert.equal(incomeCopy.noPayments, "No payments.");
  assert.equal(incomeCopy.show(3), "Show its 3 payments");
  assert.equal(incomeCopy.show(1), "Show its payment");
  assert.equal(
    incomeCopy.cell(formatMonthLong("2025-08"), euros(215000)),
    "August 2025: €2,150. Show its payments.",
  );
  assert.equal(incomeCopy.oneOffIncluded, "one-off included");
  assert.deepEqual(
    [incomeCopy.year, incomeCopy.averageHead, incomeCopy.lowestHead, incomeCopy.highestHead],
    ["Year", "Average", "Lowest", "Highest"],
  );
});
