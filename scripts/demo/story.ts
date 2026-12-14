// What the demo shows, in order: the storyboard. A scene is a caption and what the hand does
// under it. The words are Money's voice (docs/visual-design.md), checked by story.test.ts
// as copy.ts is, and the path is the one docs/demo.md sets out and explains.
import type { Stage } from "./stage.ts";

export const OPENING = ["A household's own bank history, categorised by rules it writes."] as const;

export const CAPTIONS = {
  inbox: "Every transaction gets a category. What no rule takes waits here.",
  lens: "Each of you sees your own accounts, and the ones you share.",
  most: "Catching up on a year? Start where one choice does the most.",
  always: "One choice, and a rule takes every one of them.",
  table: "Every transaction, in one table.",
  months: "What one shop cost, month by month.",
  sheet: "Each one says where the money went, and why it has its category.",
  rules: "The rules, in plain words, and how many each one takes.",
  categories: "One list for the household, with what each cost this year.",
} as const;

export const CLOSING = [
  "No notifications. No red and no green.",
  "Looking back, pots and a plan for the year come next.",
] as const;

// How long a caption stays before the hand moves: long enough to read it twice.
const READ = 1800;

export const story = async (stage: Stage): Promise<void> => {
  await stage.card(OPENING);
  await stage.hold(2500);
  await stage.card(null);

  // The inbox, in one person's own view.
  await stage.say(CAPTIONS.inbox);
  await stage.hold(READ);

  // The shared view.
  await stage.say(CAPTIONS.lens);
  await stage.choose({ role: "field", name: "Whose money" }, "Ours");
  await stage.waitFor({ role: "text", name: "493 left" });
  await stage.hold(READ);

  // Catching up: the counterparty with the most waiting, and one choice for all of them.
  await stage.say(CAPTIONS.most);
  await stage.click({ role: "button", name: "Most from one counterparty" });
  await stage.hold(1200);
  await stage.choose({ role: "field", name: "Category" }, "Groceries");
  await stage.hold(READ);
  await stage.say(CAPTIONS.always);
  await stage.scrollTo({ role: "button", name: "Just this one" });
  await stage.moveTo({ role: "text", name: "Would take", exact: false });
  await stage.hold(1400);
  await stage.click({ role: "button", name: "Always" });
  await stage.waitFor({ role: "text", name: "412 left" });
  await stage.hold(READ);

  // The table, one shop, and its months.
  await stage.click({ role: "link", name: "Transactions" });
  await stage.waitFor({ role: "heading", name: "Transactions" });
  await stage.say(CAPTIONS.table);
  await stage.hold(1500);
  await stage.click({ role: "field", name: "Search counterparty and description" });
  await stage.type("albert heijn");
  await stage.hold(1200);
  await stage.say(CAPTIONS.months);
  await stage.click({ role: "button", name: "Filter and sort" });
  await stage.choose({ role: "field", name: "Group by" }, "Month");
  await stage.hold(600);
  await stage.click({ role: "button", name: "Filter and sort" });
  await stage.hold(READ);

  // One transaction, opened.
  await stage.say(CAPTIONS.sheet);
  await stage.click({ role: "text", name: "Albert Heijn 8563" });
  await stage.hold(READ + 400);
  await stage.click({ role: "button", name: "Close" });

  // The rules: Common, sorted by category, the new one among its category's. The menu's link
  // carries how many Common rules overlap, when any do, so its words start with "Rules".
  await stage.click({ role: "link", name: "Rules", exact: false });
  await stage.waitFor({ role: "heading", name: "Rules" });
  await stage.say(CAPTIONS.rules);
  await stage.hold(1500);
  await stage.moveTo({ role: "text", name: '"kruidvat"', exact: false });
  await stage.hold(READ);

  // The categories.
  await stage.click({ role: "link", name: "Categories" });
  await stage.waitFor({ role: "heading", name: "Categories" });
  await stage.say(CAPTIONS.categories);
  await stage.hold(1500);
  await stage.scrollBy(320);
  await stage.hold(READ);

  await stage.say(null);
  await stage.hidePointer();
  await stage.card(CLOSING);
  await stage.hold(3500);
};
