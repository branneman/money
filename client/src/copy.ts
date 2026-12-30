// Every word the app shows, in one place, in Money's voice: a calm elder who states the facts
// in few words and does not judge unless asked. British English, no exclamation marks, and
// every number through format.ts. The voice is set out in docs/visual-design.md.
//
// build.ts runs in Node and takes the <noscript> line from here, so this file imports only
// what Node can run: types, and format.ts.
import { formatCount } from "./format.ts";
import type { TripDays } from "./format.ts";
import type { FormState } from "./login/form.ts";

export const copy = {
  // The app's name, the wordmark beside the mark.
  name: "Money",
  refused: "That username and password don't match.",
  unavailable: "The app can't be reached right now.",
  notKept:
    "Logged in, but this browser didn't keep the session. Allow cookies for this site and try again.",
  screensComing: "The screens are coming.",
  noLens: "Nothing to show yet.",
  noLensHelp: "None of your accounts is in the app yet. When one is, it shows here.",
  noscript: "This app needs JavaScript.",
  lensMine: "Mine",
  lensOurs: "Ours",
  matchesEverything: "everything",
} as const;

// A rule's match, in words. The phrases are joined with "; ".
export const matchWords = {
  or: " or ",
  list: ", ",
  phrases: "; ",
  quote: (phrase: string) => `"${phrase}"`,
  account: (names: string) => `account ${names}`,
  moneyIn: "money in",
  moneyOut: "money out",
  counterpartyContains: (phrases: string) => `counterparty contains ${phrases}`,
  counterpartyMatches: (pattern: string) => `counterparty matches "${pattern}"`,
  counterpartyAccounts: (accounts: string) => `counterparty account ${accounts}`,
  // A household account's keys under their owners: "Mila's bnka-mila", "our bnka-joint". One
  // owner is named, several are "our", as the lenses say Mine and Ours.
  ownedAccounts: (owners: readonly string[], keys: string) =>
    owners.length === 1
      ? `${owners[0].charAt(0).toUpperCase()}${owners[0].slice(1)}'s ${keys}`
      : `our ${keys}`,
  descriptionContains: (phrases: string) => `description contains ${phrases}`,
  descriptionMatches: (pattern: string) => `description matches "${pattern}"`,
  amountAtLeast: (amount: string) => `amount at least ${amount}`,
  amountAtMost: (amount: string) => `amount at most ${amount}`,
  fromTo: (from: string, to: string) => `from ${from} to ${to}`,
  from: (from: string) => `from ${from}`,
  to: (to: string) => `up to ${to}`,
  takesOver: (names: string) => `takes over ${names}`,
} as const;

// The names of headings and controls.
export const labels = {
  logIn: "Log in",
  inbox: "Inbox",
  transactions: "Transactions",
  rules: "Rules",
  categories: "Categories",
  totals: "Totals",
  wallChart: "Wall chart",
  income: "Income",
  trips: "Trips",
  whatRecurs: "What recurs",
  pots: "Pots",
  settings: "Settings",
  screens: "Screens",
  menu: "Menu",
  lens: "Whose money",
  username: "Username",
  password: "Password",
  logOut: "Log out",
  retry: "Try again",
  theme: "Theme",
  system: "System",
  light: "Light",
  dark: "Dark",
} as const;

// When to try again, from Retry-After: null when the header was missing or not whole
// seconds. Up to a minute reads as a minute; beyond that, whole minutes, rounded up.
export const retryMessage = (seconds: number | null): string => {
  if (seconds === null) return "Too many attempts. Try again later.";
  if (seconds <= 60) return "Too many attempts. Try again in a minute.";
  return `Too many attempts. Try again in ${Math.ceil(seconds / 60)} minutes.`;
};

// What a save that did not succeed says.
export const saveCopy = {
  stale: "Not saved: the other person saved first.",
  invalid: "Not saved. Reload the page and try again.",
  gone: "Not saved: this view has changed since the page loaded. Reload to see it as it is now.",
  signedOut: "Not saved: you were logged out.",
  unavailable: "Not saved: the app can't be reached right now.",
  reload: "Reload",
  logInAgain: "Log in again",
} as const;

// The inbox.
export const inboxCopy = {
  left: (n: number) => `${formatCount(n)} left`,
  orders: "Show first",
  order: { newest: "Newest", largest: "Largest", counterparty: "Most from one counterparty" },
  // On the card when the counterparty with the most waiting is shown first.
  fromCounterparty: (n: number) =>
    n === 1
      ? "The only one from this counterparty waiting."
      : `${formatCount(n)} from this counterparty waiting.`,
  // After "Inbox" in the menu, for a screen reader; the eye sees the number and its dot.
  menuLeft: (n: string) => `, ${n} left`,
  empty: "Nothing left to categorise.",
  // In place of the empty line when the queue is empty but n are still uncategorised: the
  // skipped that nothing has categorised since.
  skipped: (n: number) =>
    n === 1
      ? "Nothing more for now. 1 skipped; it comes back next time."
      : `Nothing more for now. ${formatCount(n)} skipped; they come back next time.`,
  noCounterparty: "No counterparty",
  noDescription: "No description",
  // "hand" means more than half were set by hand; "rule" means at least half by a rule, a
  // tie included, so only "hand" is said of several.
  suggestion: (category: string, count: number, how: "hand" | "rule") => {
    if (count === 1)
      return `1 other from this counterparty is ${category}, set ${how === "hand" ? "by hand" : "by a rule"}.`;
    const others = `${formatCount(count)} others from this counterparty are ${category}`;
    return how === "hand" ? `${others}, most set by hand.` : `${others}.`;
  },
  category: "Category",
  choose: "Choose a category",
  noCategories: "No categories yet. Add some under Categories.",
  reach: (category: string) => `${category}: how far should this reach?`,
  dateAndAccount: (date: string, account: string) => `${date} · ${account}`,
  always: "Always",
  alwaysHelp: "A new rule at the end of Common, for this counterparty.",
  phrase: "Counterparty contains",
  takes: (n: number) => `Would take ${formatCount(n)} uncategorised.`,
  phraseEmpty: "The phrase needs some letters.",
  phraseNotInName: "The phrase has to be part of this counterparty's name.",
  once: "Just this one",
  onceHelp: "Only this transaction.",
  skip: "Skip",
  back: "Choose again",
  saving: "Saving",
  setTo: (category: string) => `Set to ${category}.`,
  ruleMade: (category: string, others: number) =>
    others === 0
      ? `Set to ${category}. No others matched.`
      : `${formatCount(others)} more set to ${category}.`,
  applyAgain: "Apply again",
  movesCategorised:
    "This rule would also move transactions that already have a category: a rule above it takes what is left uncategorised on certain days, and this rule leaves less of it. What changes is below.",
  saveAnyway: "Save the rule",
  cancel: "Cancel",
  conflict: "Not saved: the other person had already set this one. Theirs stands.",
  nothingToApply: "That rule is already there.",
} as const;

// The transaction table.
export const tableCopy = {
  search: "Search counterparty and description",
  filters: "Filter and sort",
  account: "Account",
  accounts: "Accounts",
  // How the arrow between the account and the counterparty is heard.
  arrowTo: "to",
  arrowFrom: "from",
  anyAccount: "Any account",
  category: "Category",
  anyCategory: "Any category",
  uncategorised: "Uncategorised",
  // Where a category would be, for a transfer between two accounts of the same owners.
  ownAccounts: "Own accounts",
  how: "How it was set",
  anyHow: "Any way",
  howHand: "By hand",
  howRule: "By a rule",
  howTrip: "By a trip",
  howNone: "Not set",
  direction: "Money in or out",
  both: "In and out",
  moneyIn: "Money in",
  moneyOut: "Money out",
  month: "Month",
  year: "Year",
  chooseMonth: "Choose a month",
  chooseYear: "Choose a year",
  from: "From",
  to: "To",
  amountFrom: "Amount at least",
  amountTo: "Amount at most",
  notAnAmount: "Not an amount. Type it like 12.50.",
  sort: "Sort",
  sorts: {
    "date-desc": "Newest first",
    "date-asc": "Oldest first",
    "amount-asc": "Amount, low to high",
    "amount-desc": "Amount, high to low",
    "counterparty-asc": "Counterparty, A to Z",
    "counterparty-desc": "Counterparty, Z to A",
  },
  group: "Group by",
  groups: {
    none: "None",
    month: "Month",
    year: "Year",
    category: "Category",
    counterparty: "Counterparty",
    account: "Account",
  },
  activeFilters: "Active filters",
  clearFilter: (label: string) => `Clear ${label}`,
  clearMark: "✕",
  // Between the parts of one line, and between the items of a list.
  dot: " · ",
  list: ", ",
  chipRule: (title: string) => `Rule: ${title}`,
  chipTrip: (name: string) => `Trip: ${name}`,
  chipRecurs: (name: string, year: number | null) =>
    year === null ? `What recurs: ${name}` : `What recurs: ${name}, ${year}`,
  chipSavings: "Moved to savings",
  chipIntoSavings: "Into savings",
  chipOutOfSavings: "Out of savings",
  chipAccount: (name: string) => `Account: ${name}`,
  chipCategory: (name: string) => `Category: ${name}`,
  chipHow: (how: string) => `Set: ${how}`,
  chipMonth: (month: string) => `Month: ${month}`,
  chipYear: (year: string) => `Year: ${year}`,
  chipRange: (from: string | null, to: string | null) =>
    from !== null && to !== null
      ? `${from} to ${to}`
      : from !== null
        ? `From ${from}`
        : `Up to ${to ?? ""}`,
  chipAmount: (min: string | null, max: string | null) =>
    min !== null && max !== null
      ? `Amount ${min} to ${max}`
      : min !== null
        ? `Amount at least ${min}`
        : `Amount at most ${max ?? ""}`,
  count: (n: number) => (n === 1 ? "1 transaction" : `${formatCount(n)} transactions`),
  shown: (drawn: number, total: number) => `Showing ${formatCount(drawn)} of ${formatCount(total)}`,
  showMore: (n: number) => `Show ${formatCount(n)} more`,
  empty: "No transactions match.",
  noCounterparty: "No counterparty",
  noDescription: "No description",
  markHand: "by hand",
  markRule: "by rule",
  mixedCurrencies: "in several currencies",
  columns: {
    select: "Select",
    date: "Date",
    counterparty: "Counterparty",
    description: "Description",
    account: "Account",
    category: "Category",
    amount: "Amount",
  },
  selectRow: (counterparty: string, date: string, amount: string) =>
    `Select ${counterparty}, ${date}, ${amount}`,
  selectAll: (n: number) => `Select all ${formatCount(n)} that match`,
  clearSelection: "Clear the selection",
  selection: "Selection",
  selected: (n: number, total: string) => `${formatCount(n)} selected, totalling ${total}`,
  categoryToSet: "Category",
  chooseCategory: "Choose a category",
  noCategories: "No categories yet. Add some under Categories.",
  setByHand: "Set by hand",
  // Clears the category set by hand, so the rules apply again.
  removeHand: (n: number) =>
    n === 1 ? "Remove the hand-set category" : "Remove the hand-set categories",
  noneByHand: "None of these was set by hand.",
  // The selected transfers between own accounts, which a category set by hand leaves out.
  ownLeft: (n: number) =>
    n === 1
      ? "1 between own accounts is left as it is."
      : `${formatCount(n)} between own accounts are left as they are.`,
  makeTrip: "Make a trip of these dates",
  // The bar's trips: the select, and the keys, each resting when its n is 0.
  tripToAddTo: "Trip",
  chooseTrip: "Choose a trip",
  addToTrip: (n: number) => `Add to trip… (${formatCount(n)})`,
  removeFromTrip: (n: number) => `Remove from trip (${formatCount(n)})`,
  noTripsYet: "No trips yet. Make one under Trips.",
  addedToTrip: (n: number, name: string) =>
    n === 1 ? `Added to ${name}.` : `${formatCount(n)} added to ${name}.`,
  removedFromTrip: (n: number) =>
    n === 1 ? "Removed from its trip." : `${formatCount(n)} removed from their trips.`,
  saving: "Saving",
  setTo: (n: number, category: string) =>
    n === 1 ? `Set to ${category}.` : `${formatCount(n)} set to ${category}.`,
  removed: (n: number) =>
    n === 1 ? "Hand-set category removed." : `${formatCount(n)} hand-set categories removed.`,
  conflicts: (n: number) =>
    n === 1
      ? "1 not saved: the other person had already set it. Theirs stands."
      : `${formatCount(n)} not saved: the other person had already set them. Theirs stand.`,
  tooMany: (n: number) =>
    `Not saved: ${formatCount(n)} is too many at once. Select fewer and try again.`,
} as const;

// A list in words: "A", "A and B", "A, B and C".
const andList = (items: readonly string[]): string =>
  items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

// A transaction, opened from the table.
export const sheetCopy = {
  close: "Close",
  untitled: "A transaction",
  // The flow at the top: from whom, the amount, to whom.
  from: "From",
  to: "To",
  noCounterparty: "No counterparty",
  noAccountNumber: "No account number",
  // A household account's owners: "Mila", "Mila and Tom".
  owners: (names: readonly string[]) =>
    names.map((n) => n.charAt(0).toUpperCase() + n.slice(1)).join(" and "),
  fields: {
    date: "Date",
    valueDate: "Value date",
    original: "Original amount",
    description: "Description",
    code: "Code",
    source: "Source",
    id: "ID",
    firstSeen: "First seen",
    revised: "Revised by the bank",
  },
  sources: { api: "From the bank", import: "Imported from a file" },
  yes: "Yes",
  no: "No",
  nothing: "None",
  category: "Category",
  why: "Why",
  byHand: (by: string, day: string) => `Set by hand by ${by} on ${day}.`,
  // A rule by its title, its name or else its category's, as the Rules screen names it.
  byRule: (title: string, words: string) => `By ${title}: ${words}.`,
  byNothing: "No rule matches it.",
  byOwn:
    "Between two accounts with the same owners, so it is neither spending nor income, and has no category.",
  without: (category: string, how: string) => `Without it: ${category}, ${how}.`,
  withoutRule: (title: string) => `by ${title}`,
  withoutNothing: "as no rule matches it",
  withoutTrip: (name: string) => `by trip ${name}`,
  byTripAdded: (name: string) => `Added to trip ${name}.`,
  // The categories a trip takes over on its days, as "Groceries, Transport and uncategorised".
  // The days as format.ts's formatTripDays gives them: "from 20 Jul to 2 Aug 2019", or "on 20 Jul
  // 2019" for one day.
  byTripDays: (name: string, days: TripDays, takesOver: readonly string[]) =>
    `By trip ${name}: ${days.single ? `on ${days.last}` : `from ${days.first} to ${days.last}`}, taking over ${andList(takesOver)}.`,
  // A payment added to a trip, whose category is set by hand: the hand wins.
  handInTrip: (name: string) =>
    `Added to ${name}, but its category is set by hand, so the trip does not count it.`,
  // The sheet's Trip section.
  trip: "Trip",
  addToTrip: "Add to trip…",
  changeByHand: "Change it by hand",
  openRule: "Open the rule that set it",
} as const;

// A transaction marked as one-off: in its sheet, on the selection bar, on its row and as a
// filter. The name and the day arrive written out.
export const oneOffCopy = {
  heading: "One-off",
  mark: "Mark as one-off",
  markSelected: (n: number) => `Mark as one-off (${formatCount(n)})`,
  note: "Note (optional)",
  confirm: "Mark",
  save: "Save",
  cancel: "Cancel",
  changeNote: "Change the note",
  unmark: "Not a one-off",
  unmarkSelected: (n: number) => `Not one-offs (${formatCount(n)})`,
  markedBy: (name: string, day: string) => `Marked by ${name} on ${day}`,
  // On the row, after the category's own mark.
  rowMark: "one-off",
  filter: "One-offs",
  any: "Any",
  only: "Only one-offs",
  leaveOut: "Leave out one-offs",
  chipOnly: "One-offs only",
  chipLeftOut: "One-offs left out",
  marked: (n: number) => (n === 1 ? "Marked as one-off." : `${formatCount(n)} marked as one-offs.`),
  unmarked: (n: number) =>
    n === 1 ? "One-off mark removed." : `${formatCount(n)} one-off marks removed.`,
  noteSaved: "Note saved.",
  // Under Totals' table: how many one-offs the months hold, or are left out.
  holds: (n: number) =>
    n === 1 ? "These months hold 1 one-off." : `These months hold ${formatCount(n)} one-offs.`,
  leavingOut: (n: number) =>
    n === 1 ? "Leaving out 1 one-off." : `Leaving out ${formatCount(n)} one-offs.`,
} as const;

// A place in an order, up to nine in words, as British style writes numbers, and in figures
// after that: "second", "11th", "22nd".
const ORDINAL_WORDS = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
];
const NUMBER_WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const SUFFIXES = ["th", "st", "nd", "rd", "th", "th", "th", "th", "th", "th"];

const ordinal = (n: number): string => {
  if (n >= 1 && n <= 9) return ORDINAL_WORDS[n - 1];
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${formatCount(n)}${teen ? "th" : SUFFIXES[n % 10]}`;
};

const cardinal = (n: number): string => (n >= 1 && n <= 9 ? NUMBER_WORDS[n - 1] : formatCount(n));

const capitalised = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

// The rules: the tabs and their lists, a rule read beside them, the editor and the preview of
// every change.
const moveChanged = (transactions: number): string =>
  transactions === 0
    ? "No transaction changed category."
    : transactions === 1
      ? "1 transaction changed category."
      : `${formatCount(transactions)} transactions changed category.`;

export const rulesCopy = {
  // The rule the app applies before any rule, which no one wrote: its title, its tag in the
  // list and its words there, and, read, where it is checked, why it has no Edit, its
  // conditions and its category.
  builtInTitle: "Between own accounts",
  builtInTag: "Built in",
  builtInWords: "counterparty account is another account with the same owners",
  builtInPlace: "Between us · built in, checked before every rule",
  builtInLine:
    "Built in. It follows the accounts and their owners in the configuration, so it has no Edit and cannot be deleted.",
  builtInCounterparty: "Another account with the same owners",
  builtInAccounts: "These accounts",
  builtInCategory: "None: neither spending nor income",
  // After what it takes, as "set by hand instead" is after a rule's.
  beforeAnyRule: "before any rule sees them",
  // After "Rules" in the menu and "Common" on its tab, for a screen reader; the eye sees the
  // dot, and in the menu the number.
  overlapping: (n: string) => `, ${n} overlapping`,
  // The tabs, in the order the rules are checked, with › between them, which is not read out.
  tabsLabel: "The rules, in the order they are checked",
  tabs: { "between-us": "Between us", common: "Common", "date-ranges": "Date ranges" },
  tabLines: {
    "between-us":
      "Money between our lenses: contributions, loans, and between the two of us. Checked first: what is built in, then these, in this order.",
    common: "Checked after Between us. Each should take transactions no other rule here matches.",
    "date-ranges":
      "Left from before trips, which are checked first. On their days, each takes over the categories it names, or everything when it names none.",
  },
  tabsBetween: "›",
  // Under the tabs, while the set has no date range left: where they went.
  tripsFirst: "Trips are checked before these:",
  seeTrips: "see Trips",
  // Date ranges are now trips; the line on Rules while the set still has some, and its sheet.
  moveLine: (n: string) => `${n} date ranges are not trips yet`,
  moveLineOne: "1 date range is not a trip yet",
  moveKey: "Move them to Trips",
  moveTitle: "Move date ranges to Trips",
  moveHelp:
    "Each date range becomes a trip with the same days, category and what it takes over, and the rule is removed. The trips are saved first, then the rules.",
  moveWillBecome: "These become trips:",
  moveTakesEverything: "takes everything on its days",
  moveRefused: "These stay as they are:",
  moveRefusal: {
    overlaps: (names: string) => `its days overlap ${names}`,
    "no-end": "it has no end date",
    "no-start": "it has no start date",
  },
  moveNotKept: (conditions: string) => `A trip cannot keep: ${conditions}`,
  moveSave: "Move to Trips",
  moveAgain: "Move again",
  moveNothing: "Nothing here can be moved.",
  moveOnlyRules: "The trips are already there. Only these rules are removed:",
  moveDone: (trips: number, transactions: number) =>
    `Moved ${formatCount(trips)} ${trips === 1 ? "trip" : "trips"}. ${moveChanged(transactions)}`,
  // A repeat, when the trips were there already and only their rules were removed.
  moveDoneRepeat: (ranges: number, transactions: number) =>
    `Moved ${formatCount(ranges)} ${ranges === 1 ? "date range" : "date ranges"} to Trips. ${moveChanged(transactions)}`,
  moveRulesLeft: "The trips are saved, but their rules are still here. Move them again to finish.",
  emptyTab: "No rules here yet.",
  // Common's search and sort.
  search: "Search names, conditions and categories",
  sort: "Sort",
  sorts: {
    category: "By category",
    counterparty: "By counterparty",
    takes: "By how many it takes",
  },
  noMatch: "No rule matches.",
  // The heads of a list's columns, on a laptop.
  columns: { rule: "Rule", category: "Category", when: "When", takes: "Takes" },
  // A Common rule that matches transactions another one matches too.
  alsoMatched: (other: string, n: number) => `Also matched by ${other}: ${formatCount(n)}`,
  // An unnamed rule where an overlap names it: its category's name and its first phrase.
  titleWithPhrase: (title: string, phrase: string) => `${title} (${phrase})`,
  add: "Add a rule",
  category: (name: string) => `Category: ${name}`,
  deleted: (name: string) => `${name} (deleted, so this rule is skipped)`,
  merged: (name: string, into: string) => `${name} (merged into ${into})`,
  unknown: "a category that is not there, so this rule is skipped",
  takes: (n: number) => (n === 1 ? "Takes 1 transaction" : `Takes ${formatCount(n)} transactions`),
  byHand: (n: number) => `${formatCount(n)} set by hand instead`,
  shadowed: (other: string) =>
    `Takes none: ${other} comes first and catches everything this one matches.`,
  ownOnly: "Takes none: everything it matches is between own accounts.",
  tripOnly: "Takes none: a trip takes everything it matches.",
  uncategorised: (n: number) =>
    n === 1
      ? "1 transaction is uncategorised."
      : `${formatCount(n)} transactions are uncategorised.`,
  edit: "Edit",
  // A rule read beside the list, or in a phone's sheet. Its title is its name, or its
  // category's, or this when the category is not there either.
  untitled: "A rule",
  // Its tab, and in Between us its place: "Between us · checked second of three".
  inTab: (tab: string, checked: string | null) => (checked === null ? tab : `${tab} · ${checked}`),
  checked: (position: number, count: number) =>
    `checked ${ordinal(position)} of ${cardinal(count)}`,
  // A rule's conditions, read: a label and a value each. The labels the editor shares are
  // its own, below.
  conditions: {
    amount: "Amount",
    dates: "Dates",
    takesOver: "Takes over",
    atLeast: (amount: string) => `At least ${amount}`,
    atMost: (amount: string) => `At most ${amount}`,
    amountRange: (min: string, max: string) => `${min} to ${max}`,
    dateRange: (from: string, to: string) => `${from} to ${to}`,
    from: (from: string) => `From ${from}`,
    upTo: (to: string) => `Up to ${to}`,
  },
  keeps: (n: number) =>
    n === 1 ? "This one comes first and keeps it." : "This one comes first and keeps them.",
  otherKeeps: (other: string, n: number) =>
    n === 1 ? `${other} comes first and keeps it.` : `${other} comes first and keeps them.`,
  showShared: (n: number) => (n === 1 ? "Show it" : `Show the ${formatCount(n)}`),
  showAllInTransactions: (n: number) =>
    n === 1 ? "Show it in Transactions" : `Show all ${formatCount(n)} in Transactions`,
  hideShared: (n: number) => (n === 1 ? "Hide it" : "Hide them"),
  openRule: (name: string) => `Open ${name}`,
  latest: "The latest it takes",
  // A rule that was open when the other person's deletion of it arrived.
  noLongerThere: (title: string) => `${title} is no longer there: the other person deleted it.`,
  // The editor, where the rule is read. Above its title, where the rule goes.
  editingIn: (tab: string) => `${tab} · editing`,
  movesTo: (tab: string) => `Moves to ${tab}`,
  goesIn: (tab: string) => `Goes in ${tab}`,
  // A new rule added from Between us, before it has what puts it there.
  goesInUntilTicked: (tab: string) => `Goes in ${tab} until a household account is ticked`,
  newTitle: "A new rule",
  addCondition: "Add a condition",
  // What "Add a condition" offers, each by name.
  conditionNames: {
    counterparty: "Counterparty",
    description: "Description",
    direction: "Money in or out",
    counterpartyAccounts: "Counterparty account",
    accounts: "Accounts",
    amount: "Amount",
    dates: "Dates",
    takesFrom: "Takes over",
  },
  name: "Name",
  nameHint: "Optional. Without one, the rule is called by its category.",
  counterparty: "Counterparty contains",
  description: "Description contains",
  counterpartyPattern: "Counterparty matches",
  descriptionPattern: "Description matches",
  phrasesHint: "Whole words, ignoring case, digits and punctuation. Separate phrases with |.",
  patternHint: "A regular expression on the text as it is, ignoring case.",
  regex: "Regular expression",
  money: "Money in or out",
  both: "In and out",
  moneyIn: "Money in",
  moneyOut: "Money out",
  ruleCategory: "Category",
  chooseCategory: "Choose a category",
  // Between us only: where the rule is checked among them.
  checkedLabel: "Checked",
  checkedOption: (position: number, count: number) =>
    `${capitalised(ordinal(position))} of ${cardinal(count)}`,
  checkedHint: "Only Between us has an order of its own.",
  accounts: "Accounts",
  accountsHint: "None ticked: every account.",
  notInView: (key: string) => `${key}, not in this view`,
  amountHint: "In euros, like 12.50. The amount is counted without its sign.",
  // Each end of an amount or of the dates.
  from: "From",
  to: "To",
  counterpartyAccounts: "Counterparty account",
  // The household's accounts as ticks, under their owners: one by name, several as "Ours".
  owners: (owners: readonly string[]) =>
    owners.length === 1 ? capitalised(owners[0]) : copy.lensOurs,
  // Under the owners whose accounts are the lens's own, which a rule cannot newly name.
  ownTicks: "Money between these is built in, as Own accounts.",
  otherAccounts: "Other account numbers",
  otherAccountsHint:
    "Anyone else's, separated by commas. One of the household's typed here is ticked instead.",
  takesOverHint: "None ticked: every transaction on those days.",
  cannotEdit:
    "This rule has both phrases and a regular expression on the same text, which this editor cannot show. It can be deleted here.",
  preview: "What changes",
  previewIncomplete: "Complete the rule to see what changes.",
  previewNone: "No transaction changes category.",
  previewSame: "Nothing has changed yet.",
  summary: (n: number) =>
    n === 1 ? "1 transaction changes category." : `${formatCount(n)} transactions change category.`,
  // Under the moves of any save on a list stored in an older order, which the save puts in the
  // order the tabs describe: those moves may be the reordering's rather than the change's.
  alsoPutsInOrder:
    "Saving also puts the rules in the order the tabs describe, which moves these. “Put in order” on Rules does only that, on its own.",
  // Before saving, a Common rule that would match transactions another Common rule matches.
  sharesAfter: (other: string, n: number) =>
    n === 1
      ? `It would share 1 transaction with ${other}.`
      : `It would share ${formatCount(n)} transactions with ${other}.`,
  sharesHint:
    "Rules in Common should not share transactions: narrow one of the two. Saved as it is, both show as needing a hand.",
  move: (from: string, to: string, n: number) => `${from} → ${to}: ${formatCount(n)}`,
  show: "Show them",
  hide: "Hide them",
  andMore: (n: number) => `And ${formatCount(n)} more.`,
  fix: "Some fields need changing first; each says how.",
  save: "Save",
  applyAgain: "Apply again",
  cancel: "Cancel",
  delete: "Delete this rule",
  deleteConfirm: "Delete",
  keep: "Keep it",
  deleteHelp: "Deleting it changes these, which go to the rules after it or to uncategorised.",
  saved: (n: number) => `Saved. ${formatCount(n)} moved.`,
  added: (n: number) => `Rule added. ${formatCount(n)} moved.`,
  deletedRule: (n: number) => `Deleted. ${formatCount(n)} moved.`,
  unchanged: "Nothing to save: the rules are already like this.",
  // An older list, written before the bands, put in order in one step.
  olderOrder: "These rules are stored in an older order, not the order the tabs describe.",
  putInOrder: "Put in order",
  putInOrderTitle: "Put the rules in order",
  // Said as the tabs say it, in the order the rules are checked, and not as the list is
  // stored, which has the Date ranges first.
  putInOrderHelp:
    "Between us is checked first, then Common, then Date ranges, which take over on their days. Each rule keeps its place within its tab.",
  // Which rules move, one line per tab over their names, one name a line: a name can hold a
  // comma, as "A week away, May 2025" does.
  nowTakeOver: (n: number) =>
    n === 1
      ? "1 Date range now takes over on its days:"
      : `${formatCount(n)} Date ranges now take over on their days:`,
  nowBeforeCommon: (n: number) =>
    n === 1
      ? "1 Between us rule is now checked before Common:"
      : `${formatCount(n)} Between us rules are now checked before Common:`,
  putInOrderDone: (rules: number, transactions: number) =>
    `Rules put in order: ${formatCount(rules)} moved. ${
      transactions === 0
        ? "No transaction changed category."
        : transactions === 1
          ? "1 transaction changed category."
          : `${formatCount(transactions)} transactions changed category.`
    }`,
  meanwhile: "The other person changed this rule since you opened it. It now reads:",
  meanwhileReplace: "Applying your change replaces their version.",
  meanwhileDelete: "Deleting it deletes their version.",
  deletedMeanwhile: "The other person deleted this rule since you opened it.",
  heldPhrases:
    "A phrase here holds a |, so the phrases are kept exactly as they are unless you change this field.",
  heldAccounts:
    "An account here holds a comma, so the accounts are kept exactly as they are unless you change this field.",
  noLonger: "Not saved: after the other person's change, this one no longer applies.",
  problems: {
    category: "Choose a category.",
    phrases: "Each phrase needs a letter, and can be at most 500 characters.",
    pattern: "Not a working regular expression, or longer than 500 characters.",
    amount: "Not an amount. Type it like 12.50.",
    amountOrder: "This is below the amount from.",
    date: "Not a date.",
    dateOrder: "This is before the date from.",
    accounts: "Untick the accounts that are not in this view.",
    counterpartyAccounts: "Each account can be at most 64 characters.",
    ownAccounts:
      "Money between this lens's own accounts is built in, as Own accounts: a rule cannot name them.",
    name: "The name can be at most 100 characters.",
    takesFrom: "One of these categories is not there any more. Untick it.",
    rule: "This rule cannot be saved as it is.",
  },
} as const;

// The message under the login form, or null for none.
export const messageOf = (state: FormState): string | null => {
  switch (state.status) {
    case "idle":
    case "submitting":
      return null;
    case "refused":
      return copy.refused;
    case "limited":
      return retryMessage(state.retryAfter);
    case "unavailable":
      return copy.unavailable;
    case "not-kept":
      return copy.notKept;
  }
};

// The categories: the household's list, its editor and the folded deleted and merged ones.
export const categoriesCopy = {
  groupNames: {
    "fixed-costs": "Fixed costs",
    "day-to-day": "Day to day",
    irregular: "Irregular",
    "between-us": "Between us",
    "not-spending": "Not spending",
    income: "Income",
  },
  intro: "The same list for both of you. Totals are over the transactions you can see.",
  empty: "No categories yet.",
  add: "Add a category",
  edit: "Edit",
  editCategory: (name: string) => `Edit ${name}`,
  total: (year: string, amount: string) => `${year}: ${amount}`,
  noTotal: (year: string) => `${year}: no transactions`,
  noDescription: "No description",
  newTitle: "A new category",
  name: "Name",
  description: "Description",
  group: "Group",
  save: "Save",
  applyAgain: "Apply again",
  nameRequired: "The category needs a name.",
  merge: "Merge into another",
  mergeInto: "Merge into",
  chooseTarget: "Choose a category",
  mergeHelp: "Its transactions, and everything that used it, count as the other one afterwards.",
  mergePreviewWait: "Choose a category to see what changes.",
  delete: "Delete this category",
  deleteHelp:
    "Its transactions go to the rules after the ones that named it, or to uncategorised. Restoring it brings them back.",
  confirmMerge: "Merge",
  confirmDelete: "Delete",
  keep: "Keep it",
  partnerPrivate:
    "The other person's private rules and choices may use this category too. They can't be counted here, so more may change for them.",
  previewNone: "None of your transactions changes category.",
  summary: (n: number) =>
    n === 1
      ? "1 of your transactions changes category."
      : `${formatCount(n)} of your transactions change category.`,
  added: "Category added.",
  saved: "Saved.",
  deleted: (name: string) => `${name} deleted.`,
  merged: (name: string, into: string) => `${name} merged into ${into}.`,
  restored: (name: string) => `${name} restored.`,
  unmerged: (name: string) => `${name} is a category of its own again.`,
  retired: "Deleted and merged",
  retiredEmpty: "Nothing deleted or merged.",
  deletedMark: "Deleted",
  mergedInto: (into: string) => `Merged into ${into}`,
  restore: "Restore",
  unmerge: "Unmerge",
  restoreNamed: (name: string) => `Restore ${name}`,
  unmergeNamed: (name: string) => `Unmerge ${name}`,
  nameTaken: (name: string) =>
    `Another category is already called ${name}. Rename that one first, then try again.`,
  gone: "Not saved: this category is not there any more.",
  notInUse: "Not saved: this category has since been deleted or merged.",
  meanwhile: "The other person changed this category since you opened it. It now reads:",
  theirs: (name: string, group: string) => `${name}, in ${group}`,
  stateDeleted: "It is deleted.",
  stateMerged: (into: string) => `It is merged into ${into}.`,
  meanwhileApply: "Applying your change goes on top of theirs.",
} as const;

// The totals: what each category came to, month by month. Amounts and months arrive
// formatted.
export const totalsCopy = {
  title: "Totals",
  // The span's keys and its words between them.
  which: "Which twelve months",
  earlier: "Earlier",
  later: "Later",
  span: (from: string, to: string) => `${from} – ${to}`,
  // Over the months counted, the total and the average per month, both positive.
  keptOver: (amount: string, perMonth: string, months: number) =>
    `Kept ${amount} over these ${formatCount(months)} months, ${perMonth} a month.`,
  overspentOver: (amount: string, perMonth: string, months: number) =>
    `${amount} more went out than came in over these ${formatCount(months)} months, ${perMonth} a month.`,
  // When a single month is counted, or read on its own, it is named.
  keptIn: (amount: string, month: string) => `Kept ${amount} in ${month}.`,
  overspentIn: (amount: string, month: string) =>
    `${amount} more went out than came in in ${month}.`,
  // The current month, read on its own.
  keptSoFar: (amount: string, month: string) => `Kept ${amount} so far in ${month}.`,
  overspentSoFar: (amount: string, month: string) =>
    `${amount} more went out than came in so far in ${month}.`,
  explain:
    "Calendar months, in euros. Spending is fixed costs, day to day and irregular; Not spending and Own accounts are left out.",
  category: "Category",
  total: "Total",
  perMonth: "Per month",
  soFar: "so far",
  spending: "Spending",
  inFrom: "In from our other lenses",
  outTo: "Out to our other lenses",
  savings: "Savings",
  intoSavings: "Into savings",
  outOfSavings: "Out of savings",
  movedToSavings: "Moved to savings",
  savingsNote: "Moved to savings is part of Kept, or more than it when savings are drawn down.",
  uncategorised: "Uncategorised",
  kept: "Kept",
  uncategorisedNote: "Uncategorised is in neither Spending nor Kept.",
  otherCurrencies: (n: number) =>
    n === 1
      ? "1 transaction in another currency is not in these totals."
      : `${formatCount(n)} transactions in other currencies are not in these totals.`,
  empty: "No transactions in this lens yet.",
  // A cell's accessible name: its line, its months and its amount; it shows the amount alone.
  cell: (label: string, month: string, amount: string) =>
    `${label}, ${month}: ${amount}. Show its transactions.`,
  monthSoFar: (month: string) => `${month}, so far`,
  totalOver: (span: string) => `Total over ${span}`,
  perMonthOver: (span: string) => `Per month over ${span}`,
  // Hidden after a month header's visible words, which open the month: "Nov 2026, on its own".
  onItsOwn: ", on its own",
  hint: "Every amount opens its transactions in Transactions. Choose a month to read it on its own.",
  // One month on its own: the way back to the twelve months, the keys either side of the
  // month, named for the month each goes to, and the lines around the table.
  twelveMonths: "Twelve months",
  calendarMonths: "Calendar months, in euros.",
  whichMonth: "Which month",
  previousMonth: (month: string) => `Previous month: ${month}`,
  nextMonth: (month: string) => `Next month: ${month}`,
  averageOf: (from: string, to: string) => `Per month is the average of ${from} to ${to}.`,
  tapHint: "Tap an amount to see its transactions.",
  oneMonthHint: "Every amount opens its transactions in Transactions.",
  // Under the table when a category shown has a description: its name is dotted.
  describedHint: "Point at or choose a dotted name to read its category's description.",
  describedTapHint: "Tap a dotted name to read its category's description.",
} as const;

// What the chart screens share: the lens by name, the marks' words in a legend, and the lines
// for a lens with nothing to chart and for the current month. Months arrive formatted.
export const chartCopy = {
  // One person's lens by first name, the household's as Ours.
  lensName: (members: readonly string[]) =>
    members.length === 1 ? capitalised(members[0]) : copy.lensOurs,
  oneOff: "One-off",
  eachMonth: "Each month",
  nothingYet: (month: string) => `Nothing to chart yet: the first full month is ${month}.`,
  currentLeftOut: (month: string) => `${month} so far is in neither the chart nor the table.`,
} as const;

// The wall chart: what came in and what went out, averaged over twelve months.
export const wallCopy = {
  title: "Wall chart",
  cameIn: "Came in",
  wentOut: "Went out",
  kept: "Kept",
  twelveMonths: "12 months, a month",
  thisMonth: "This month",
  // `since` is a long month, or null when it has held for every month shown.
  finding: (averaged: boolean, more: "in" | "out", since: string | null) => {
    const sentence =
      more === "in" ? "more has come in than gone out" : "more has gone out than come in";
    const when = since === null ? "in every month shown" : `since ${since}`;
    return averaged
      ? `Averaged over 12 months, ${sentence} ${when}.`
      : `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)} ${when}.`;
  },
  explain: (lens: string, from: string, to: string) =>
    `${lens}, ${from} to ${to}, in euros. The lines are the average of the 12 months up to each month; each month on its own is the faint line behind. Came in is income and money in from our other lenses; went out is spending and money out to them.`,
  explainShort: (lens: string, from: string, to: string, months: number) =>
    `${lens}, ${from} to ${to}, in euros. Twelve months are needed for the average; this lens has ${formatCount(months)}. Came in is income and money in from our other lenses; went out is spending and money out to them.`,
  oneOff: (name: string | null, amount: string) =>
    name === null ? `One-off: ${amount}` : `One-off: ${name}, ${amount}`,
  more: (n: number) => `and ${formatCount(n)} more`,
  year: "Year",
  months: "Months",
  keptPerMonth: "Kept per month",
  all: "All",
  wholeYear: "12",
  // Hidden after a year's visible words, which open Totals on it: "2025, in Totals".
  inTotals: ", in Totals",
} as const;

// Income: the lens's income group per month, its average and, when it varies, its lowest month.
export const incomeCopy = {
  title: "Income",
  lead: (amount: string, months: number) =>
    `Income averaged ${amount} a month over ${formatCount(months)} ${months === 1 ? "month" : "months"}.`,
  lowestLine: (amount: string, month: string) => `Lowest: ${amount} in ${month}.`,
  explain: (lens: string, from: string, to: string) =>
    `${lens}, ${from} to ${to}: the Income group, per calendar month, in euros.`,
  steady: "The same most months, so no lowest month is drawn.",
  average: (amount: string) => `Average ${amount}`,
  lowest: (amount: string) => `Lowest ${amount}`,
  income: "Income",
  averageMark: "Average",
  lowestMark: "Lowest",
  payments: (amount: string, n: number) =>
    `${amount} in ${formatCount(n)} ${n === 1 ? "payment" : "payments"}.`,
  noPayments: "No payments.",
  show: (n: number) => (n === 1 ? "Show its payment" : `Show its ${formatCount(n)} payments`),
  cell: (month: string, amount: string) => `${month}: ${amount}. Show its payments.`,
  oneOffIncluded: "one-off included",
  year: "Year",
  averageHead: "Average",
  lowestHead: "Lowest",
  highestHead: "Highest",
} as const;

// The Trips screen: what each trip cost, by year, and each trip read.
export const tripsCopy = {
  // Over the years from the first trip's, the total and the average per year.
  headline: (amount: string, years: number, perYear: string) =>
    years === 1
      ? `Trips cost ${amount} in 1 year.`
      : `Trips cost ${amount} over ${formatCount(years)} years, ${perYear} a year on average.`,
  show: "Show",
  allTrips: "All trips",
  // A year's line for what was spent in the trip categories in no trip.
  outside: (amount: string, categories: string, year: number) =>
    `${amount} in ${categories} outside any trip in ${year}`,
  tripCategories: "trip categories",
  otherYear:
    "A trip is counted in the year it starts. Totals counts each payment in its own month.",
  empty: "No trips yet. A trip groups what a holiday cost, from the booking to the last ice cream.",
  open: (name: string) => `Open ${name}`,
  // A trip as the list names it, for what it came to.
  leftOutOf: (n: number) => `${formatCount(n)} in another currency left out`,
  // The panel or sheet.
  place: "Trip",
  // The days as format.ts's formatTripDays gives them: "From 20 Jul to 2 Aug 2019."
  dates: (days: TripDays) =>
    days.single ? `On ${days.last}.` : `From ${days.first} to ${days.last}.`,
  // A trip chip's name when the trip is gone, a moment before the filter is dropped.
  untitled: "A trip",
  category: "Category",
  takesOver: "Takes over",
  takesOverNothing: "Nothing: only the payments added to it",
  onItsDays: (names: readonly string[]) => `${andList(names)} on its days`,
  uncategorised: "uncategorised",
  total: "Total",
  totalOf: (amount: string, n: number) =>
    `${amount} in ${formatCount(n)} ${n === 1 ? "payment" : "payments"}`,
  fromEach: "From each category",
  added: "Added by hand",
  addedPayments: "Added payments",
  noAddedPayments: "No payments are added to it.",
  notThere: "This trip is not in the lens shown.",
  // The editor.
  add: "Add a trip",
  newTitle: "A new trip",
  edit: "Edit",
  save: "Save",
  applyAgain: "Apply again",
  cancel: "Cancel",
  delete: "Delete this trip",
  deleteConfirm: "Delete",
  keep: "Keep it",
  deleteHelp: "Deleting it changes these, which go to the rules or to uncategorised.",
  removeFromTrip: "Remove from trip",
  // The link from a trip to its transactions, over their count.
  showAll: (n: number) =>
    n === 1 ? "Show it in Transactions" : `Show all ${formatCount(n)} in Transactions`,
  name: "Name",
  nameHint: "Like Spain, summer 2026",
  from: "From",
  to: "To",
  takesOverLegend: "It takes over",
  takesOverHint:
    "On its days, transactions of the ticked categories move to its category. Payments added to it always do.",
  choosePlease: "Choose its category",
  preview: "What changes",
  previewIncomplete: "Complete the trip to see what changes.",
  previewNone: "No transaction changes category.",
  summary: (n: number) =>
    n === 1 ? "1 transaction changes category." : `${formatCount(n)} transactions change category.`,
  fix: "Not saved: some fields need a look.",
  addedTrip: "Trip added.",
  savedTrip: "Saved.",
  deletedTrip: "Trip deleted.",
  removedPayment: "Removed from the trip.",
  unchanged: "Nothing to save: the trips are already like this.",
  // Problems said at the fields.
  nameNeeded: "The trip needs a name.",
  nameTooLong: "A name can be 100 characters at most.",
  fromNeeded: "Choose the first day.",
  toNeeded: "Choose the last day.",
  backwards: "The last day is before the first.",
  overlaps: (name: string, dates: string) => `The days overlap ${name}, ${dates}.`,
  // The other person saved first.
  changedMeanwhile: (name: string, dates: string, category: string, payments: number) =>
    `The other person changed this trip since you opened it. Now it is ${name}, ${dates}, in ${category}, with ${payments === 1 ? "1 added payment" : `${formatCount(payments)} added payments`}. Apply again puts your change over it.`,
  deletedMeanwhile: "The other person deleted this trip since you opened it.",
  theirsShown: "Not saved: the other person changed this trip first.",
  // A refused save, in words, with the trips named.
  problemOverlap: (name: string, other: string) => `${name} would overlap ${other}.`,
  problemPaymentElsewhere: (other: string) => `A payment is already in ${other}.`,
  problemPaymentTwice: (name: string) => `A payment is in ${name} twice.`,
  problemOther: "Not saved: the trips would not be valid.",
} as const;

// The settings screen: what each person chooses for themselves.
export const settingsCopy = {
  transactions: "Transactions",
  opensOn:
    "The account the transactions screen opens on, for each view. Any other is a choice away, under Filter and sort.",
  anyAccount: "Any account",
  saved: "Saved.",
  // A save from another device of theirs came first: it is shown, and this one was not made.
  stale: "Not saved: it was changed on another device. This is how it is now.",
} as const;

// The What recurs screen: what is paid again and again, and what to set aside for it.
export const recursCopy = {
  menuFound: (n: string) => `, ${n} found`,
  // The lead, in the states the list can be in.
  lead: (month: string, counting: number, total: number, year: string) =>
    `Save ${month} a month for ${formatCount(counting)} of the ${formatCount(total)} ${total === 1 ? "cost that recurs" : "costs that recur"}: ${year} a year.`,
  leadNoneSaved: (total: number) =>
    `Nothing is saved for yet. ${formatCount(total)} ${total === 1 ? "cost recurs" : "costs recur"}, paid from each month's money.`,
  leadSaved: "The ticked costs make up the Irregular costs pot.",
  leadNoneCount: (total: number) =>
    `${formatCount(total)} ${total === 1 ? "cost is" : "costs are"} ticked, and none counts now.`,
  leadNothingYet: "Nothing is on the list yet. Below is what recurs in your history, to look at.",
  leadNothingFound: "Nothing recurs in your history yet.",
  addByHand: "Add a cost by hand",
  // Found in your history.
  foundTitle: "Found in your history",
  foundSub: (from: number | null) => (from === null ? "to look at" : `to look at, from ${from} on`),
  nothingFound: "Nothing new found in your history.",
  foundHelp:
    "A series is the same counterparty at a steady rhythm and a similar amount. Yes adds it to the list below, ticked to save for if it comes less often than monthly; the tick can be changed there. No hides it for good.",
  counterpartyHead: "Counterparty",
  rhythmHead: "Rhythm",
  latestHead: "Latest",
  yearHead: "A year",
  ifYesHead: "If yes",
  questionHead: "Does it come back?",
  question: "Does it come back?",
  yes: "Yes",
  no: "No",
  savedFor: "Saved for",
  notSaved: "Not saved",
  noLatest: "None",
  // A found series' rhythm: "Yearly, Jan · 6 times", "Quarterly · since 2022".
  yearlyIn: (month: string, times: number) => `Yearly, ${month} · ${formatCount(times)} times`,
  sinceYear: (rhythm: string, year: string) => `${rhythm} · since ${year}`,
  categoryAverage: "Category, average year",
  moreFound: (names: readonly string[]) => `${formatCount(names.length)} more: ${andList(names)}`,
  foundOnPhone: (rhythm: string, latest: string, saved: boolean) =>
    `${rhythm}. Latest ${latest}. If yes, it is ${saved ? "saved for" : "not saved for"}.`,
  foundCategoryOnPhone: (saved: boolean) =>
    `Category, average year. If yes, it is ${saved ? "saved for" : "not saved for"}.`,
  aYear: (amount: string) => `${amount} a year`,
  // The list.
  listTitle: "What recurs",
  costHead: "Cost",
  basedOnHead: "Based on",
  nextHead: "Next",
  yearCostHead: "A year",
  monthHead: "A month",
  tickHead: "Save for it",
  tickedNote: "Ticked: saved for",
  savedSubtotal: "Saved for: Irregular costs",
  notSavedTitle: "Not saved for: paid from each month's money",
  notSavedTotal: "Not saved for",
  moreNotSaved: (n: number, month: string) => `${formatCount(n)} more, ${month} a month`,
  notSavedRow: (n: number) => `${formatCount(n)} not saved for`,
  notSavedRowHint: "Paid from each month's money",
  savedMonthRow: "Saved for, a month",
  // What a cost is based on.
  basisSeries: (rhythm: string) => `Series, ${rhythm}`,
  basisSeriesLast12: "Series, last 12 months",
  basisSeriesOwn: (rhythm: string, month: string | null) =>
    month === null ? `Series, to ${rhythm}` : `Series, to ${rhythm} in ${month}`,
  basisCategoryAverage: "Category, average year",
  basisCategoryLast12: "Category, last 12 months",
  basisOwn: "Our own amount",
  rhythmWords: {
    monthly: "monthly",
    quarterly: "quarterly",
    "half-yearly": "half-yearly",
    yearly: "yearly",
  },
  rhythmLead: {
    monthly: "Monthly",
    quarterly: "Quarterly",
    "half-yearly": "Half-yearly",
    yearly: "Yearly",
  },
  throughTheYear: "Through the year",
  nextMonths: (months: readonly string[]) => andList(months),
  notFound: "Not found in your history any more",
  ended: (month: string) => `Ended: last paid in ${month}`,
  countedUnder: (name: string) => `Counted under ${name}`,
  // Turned down.
  turnedDown: (n: number) => `Turned down, ${formatCount(n)}`,
  bringBack: "Bring back",
  paymentsGone: "Payments no longer in your history",
  // A cost, in its panel or sheet.
  place: "What recurs",
  // A cost of the list the address names that is no longer there, in a chip.
  untitled: "A cost",
  placeSeries: "Series",
  placeCategory: "Category",
  placeHand: "A cost of our own",
  perYearAndMonth: (year: string, month: string) => `${year} a year, so ${month} a month.`,
  noAmount: "It counts nothing for now.",
  // `oneOffs` each as oneOffNamed has it: up to two are named, more are counted.
  categoryAverageWhy: (years: readonly number[], oneOffs: readonly string[]) =>
    `The average of ${andList(years.map(String))}${
      oneOffs.length === 0
        ? ""
        : oneOffs.length <= 2
          ? `, leaving out ${andList(oneOffs)}`
          : `, leaving out ${formatCount(oneOffs.length)} one-offs`
    }.`,
  oneOffNamed: (name: string, amount: string) => `${name} (one-off, ${amount})`,
  categoryFallbackWhy: "The last 12 months, as no complete year is held yet.",
  last12Why: "The last 12 months.",
  latestWhy: (amount: string, rhythm: string) => `The latest payment, ${amount}, paid ${rhythm}.`,
  ownWhy: (amount: string, rhythm: string) => `An amount of our own: ${amount}, paid ${rhythm}.`,
  leavesOut: (n: number) =>
    `Leaves out ${formatCount(n)} ${n === 1 ? "payment" : "payments"} a series on the list already has.`,
  yearCol: "Year",
  costCol: "Cost",
  paymentsCol: "Payments",
  soFar: (year: number) => `${year} so far`,
  paymentsTitle: "Payments",
  // The link from a cost to its payments in Transactions, and from a year of a category.
  showPayments: (n: number) =>
    n === 1 ? "Show it in Transactions" : `Show all ${formatCount(n)} in Transactions`,
  showKey: "Show",
  showAllOfCategory: (n: number) => `Show all ${formatCount(n)} in Transactions`,
  showYear: (year: number) => `Show ${year} in Transactions`,
  change: (now: string, since: string, before: string) => `${now} since ${since}, was ${before}`,
  basedOn: "Based on",
  basisLatest: (n: number) => `The latest payment, ${formatCount(n)} a year`,
  basisAverage: "Average of the last 3 complete years",
  basisLast12: "The last 12 months",
  basisOwnChoice: "An amount of our own",
  saveForIt: "Save for it, in Irregular costs",
  rename: "Rename",
  remove: "Remove from What recurs",
  notThere: "This cost is not on the list of the lens shown.",
  // Answering and editing.
  save: "Save",
  applyAgain: "Apply again",
  cancel: "Cancel",
  name: "Name",
  amount: "Amount",
  amountHint: "Like 480 or 12,50",
  paidLabel: "Paid",
  from: "From",
  fromHint: "The month it is next due, like 2027-01",
  addedYes: "Added to the list.",
  addedNo: "Turned down.",
  savedCost: "Saved.",
  removedCost: "Removed from What recurs.",
  broughtBackCost: "Brought back.",
  // A name that ends in a full stop, like "B.V.", needs no second one.
  alreadyAnswered: (who: string | null, name: string) => {
    const stop = name.endsWith(".") ? "" : ".";
    return who === null
      ? `Already answered: ${name}${stop}`
      : `${who} already answered ${name}${stop}`;
  },
  theirsShown: "Not saved: the other person changed this first. This is how it is now.",
  theirsEdit:
    "The other person changed this since you opened it. Apply again puts your change over it.",
  problemOther: "Not saved: the list would not be valid.",
  problemCost: (name: string) => `Not saved: the details of ${name} are not valid.`,
  // Problems said at the fields.
  nameNeeded: "The cost needs a name.",
  nameTooLong: "A name can be 100 characters at most.",
  amountNeeded: "Enter an amount, like 480 or 12,50.",
  amountNotZero: "The amount must be more than nothing.",
  amountTooBig: "That amount is too large.",
  fromBad: "Write the month as year and month, like 2027-01.",
  // Add a cost by hand.
  addTitle: "Add a cost by hand",
  addKindLegend: "What to add",
  addKindCategory: "A category",
  addKindOwn: "A cost of our own",
  addCategory: "Category",
  addChooseCategory: "Choose a category",
  addCategoryNeeded: "Choose a category.",
  addCategoryHint: "It is saved for on its average year, and can be changed after.",
  addNoCategories: "Every category is on the list or turned down already.",
  addDone: "Add",
} as const;

// Pots: what the savings hold, told apart in pots. Amounts, dates and months arrive formatted.
export const potsCopy = {
  menuWaiting: (n: string) => `, ${n} waiting on a pot`,
  // A lens by its name, as the chart screens have it.
  noSavings: (lens: string) => `${lens} has no savings account, so there are no pots.`,
  lead: (balance: string) => `The savings hold ${balance}.`,
  beforeStart:
    "Pots start on the day you start them: what is in savings then is shared out over them, and what comes in after fills them.",
  // Each open savings account, under the lead.
  accountCounted: (account: string, balance: string) =>
    `${account} holds ${balance}, counted from €0 at opening.`,
  accountChecked: (account: string, balance: string, day: string) =>
    `${account} holds ${balance}, with a check against the bank on ${day}.`,
  unmatched: (n: number) =>
    n === 1
      ? "1 answer is about a transfer no longer in your history."
      : `${formatCount(n)} answers are about transfers no longer in your history.`,
  waiting: (amount: string, day: string) =>
    `${amount} moved out of savings on ${day} is not from a pot yet.`,
  moreWaiting: (n: number) => `${formatCount(n)} more waiting`,
  // The table.
  potsTitle: "The pots",
  potHead: "Pot",
  planHead: "Plan",
  fillsHead: "Fills",
  holdsHead: "Holds",
  planIrregular: (n: number, year: string) =>
    `${formatCount(n)} ${n === 1 ? "cost" : "costs"}, ${year} a year`,
  nothingTicked: "Nothing is ticked in What recurs yet",
  noneCounts: (n: number) =>
    `${formatCount(n)} ${n === 1 ? "cost" : "costs"} ticked, and none counts now`,
  upTo: (amount: string) => `Up to ${amount}`,
  fills: (place: string, month: string) => `${place} · ${month} a month`,
  aMonth: (month: string) => `${month} a month`,
  full: "Full",
  notInPlan: "Not in the plan",
  notInPot: "Not in a pot",
  theRest: "The rest",
  lessWaiting: (amount: string) => `Less the ${amount} waiting on a pot`,
  savings: "Savings",
  // The month just ended.
  monthShort: (month: string, came: string, short: string, got: readonly string[]) =>
    `In ${month} ${came} came in: ${short} short of the plan, so ${andList(got)}.`,
  monthGot: (pot: string, amount: string, asked: string) => `${pot} got ${amount} of its ${asked}`,
  monthGotNothing: (pot: string, asked: string) => `${pot} got nothing of its ${asked}`,
  monthNothingShort: (month: string, short: string) =>
    `In ${month} nothing came in: ${short} short of the plan.`,
  monthNothing: (month: string) => `In ${month} nothing came in.`,
  monthRest: (month: string, came: string, took: string, rest: string) =>
    `In ${month} ${came} came in: the pots took ${took}, and ${rest} is not in a pot.`,
  monthAll: (month: string, came: string) =>
    `In ${month} ${came} came in, and the pots took it all.`,
  monthNone: (month: string, came: string) =>
    `In ${month} ${came} came in, and none of it went to a pot.`,
  recursNote: (recurs: string, pot: string, takes: string) =>
    `What recurs now sets aside ${recurs} a month; ${pot} takes ${takes}.`,
  // Moved between pots.
  movesTitle: "Moved between pots",
  dateHead: "Date",
  fromHead: "From",
  toHead: "To",
  noteHead: "Note",
  amountHead: "Amount",
  // A pot, in its panel or sheet.
  place: "Pots",
  holds: (amount: string) => `Holds ${amount}.`,
  madeUpOf: "Made up of",
  costHead: "Cost",
  yearHead: "A year",
  monthHead: "A month",
  together: "Together",
  paidSince: (amount: string) =>
    `${amount} of its costs were paid from the current account since the last money out of this pot. That money is still in savings.`,
  inAndOut: "In and out",
  eventStart: "Held at the start",
  eventFill: (month: string) => `Filled for ${month}`,
  eventMoveIn: (from: string) => `Moved from ${from}`,
  eventMoveOut: (to: string) => `Moved to ${to}`,
  withNote: (what: string, note: string) => `${what}: ${note}`,
  eventDraw: "Taken out of savings",
  eventClosed: "Closed, what it held to Not in a pot",
  // The key's name holds its words, then where it goes.
  showDraw: (what: string, day: string) => `${what} on ${day}, in Transactions`,
  changeDraw: "Change",
  changeDrawLabel: (day: string) => `Change which pot the money out of savings on ${day} came from`,
  // Saving, and what the other person saved first: in the words What recurs uses.
  save: "Save",
  applyAgain: "Apply again",
  cancel: "Cancel",
  theirsShown: "Not saved: the other person changed this first. This is how it is now.",
  theirsEdit:
    "The other person changed this since you opened it. Apply again puts your change over it.",
  problem: "Not saved: the pots would not be valid.",
  amountHint: "Like 480 or 12,50",
  amountNeeded: "Enter an amount, like 480 or 12,50.",
  amountNotZero: "The amount must be more than nothing.",
  amountTooBig: "That amount is too large.",
  dateNeeded: "Enter a day.",
  dateBeforeStart: (start: string) => `Pots started on ${start}; the day cannot be before it.`,
  dateAfterToday: "The day cannot be after today.",
  noteTooLong: "A note can be 200 characters at most.",
  // Start pots.
  startKey: "Start pots",
  startTitle: "Start pots",
  irregularName: "Irregular costs",
  startToday: (day: string) => `Pots start today, ${day}.`,
  startIrregular: (month: string) =>
    `Irregular costs takes ${month} a month, what What recurs sets aside.`,
  startNothingTicked: "Irregular costs takes €0 a month. Nothing is ticked in What recurs yet.",
  startHolds: "Irregular costs starts with",
  startHoldsHint: (balance: string) => `Of the ${balance} in savings today.`,
  startRest: (rest: string) => `Not in a pot: ${rest}.`,
  startTooMuch: (balance: string) => `That is more than the savings hold, ${balance}.`,
  started: "Pots started.",
  // Adding a pot, and editing one.
  addPot: "Add a pot",
  addPotTitle: "Add a pot",
  editPot: "Edit",
  editPotTitle: (name: string) => `Edit ${name}`,
  name: "Name",
  monthly: "A month",
  monthlyHint: "Leave it empty to keep the pot out of the plan.",
  upToField: "Up to",
  upToHint: "The most it fills to. Leave it empty for no limit.",
  planFrom: (month: string) => `Saved as the plan from ${month}.`,
  nameNeeded: "The pot needs a name.",
  nameTooLong: "A name can be 60 characters at most.",
  upToNeedsMonthly: "A pot fills up to an amount only when it takes something each month.",
  addDone: "Add",
  added: "Added the pot.",
  saved: "Saved.",
  closePot: "Close the pot",
  closeHelp: (held: string) =>
    `Closing it moves the ${held} it holds to Not in a pot, from today, and takes it out of the plan.`,
  closed: "Closed. What it held is in Not in a pot.",
  // Change the order.
  orderKey: "Change the order",
  orderTitle: "The plan",
  orderHelp: "Each month what comes in fills the pots in this order.",
  moveUp: (name: string) => `Move ${name} up`,
  moveDown: (name: string) => `Move ${name} down`,
  up: "Up",
  down: "Down",
  savedPlan: (month: string) => `Saved as the plan from ${month}.`,
  takeRecurs: (amount: string, month: string) => `Take ${amount} from ${month}`,
  tookRecurs: (pot: string, amount: string, month: string) =>
    `${pot} takes ${amount} a month from ${month}.`,
  // Move between pots.
  moveKey: "Move between pots",
  moveTitle: "Move between pots",
  fromField: "From",
  toField: "To",
  amountField: "Amount",
  dateField: "Day",
  noteField: "Note",
  noteHint: "Optional, one line.",
  choosePot: "Choose",
  fromNeeded: "Choose where it comes from.",
  toNeeded: "Choose where it goes.",
  sameBoth: "From and to must not be the same.",
  moveDone: "Move",
  moved: "Moved.",
  // Which pot it came from.
  chooseKey: "Choose a pot",
  chooseLabel: (amount: string, day: string) => `Choose a pot for the ${amount} on ${day}`,
  whichTitle: "Which pot it came from",
  movementFrom: (from: string, to: string, day: string) => `From ${from} to ${to}, on ${day}.`,
  movementOutside: (from: string, day: string) => `Out of ${from}, on ${day}.`,
  answeredNow: (shares: readonly string[]) => `Now from ${andList(shares)}.`,
  share: (pot: string, amount: string) => `${pot}, ${amount}`,
  suggestionSince: (day: string, total: string, accounts: readonly string[], parts: string) =>
    `Since the last money out of it, on ${day}, ${total} of its costs were paid from ${andList(accounts)}: ${parts}.`,
  suggestionStart: (day: string, total: string, accounts: readonly string[], parts: string) =>
    `Since pots started, on ${day}, ${total} of its costs were paid from ${andList(accounts)}: ${parts}.`,
  suggestionPart: (name: string, amount: string) => `${name} ${amount}`,
  fromPot: (pot: string) => `From ${pot}`,
  chooseThePot: "Choose the pot",
  splitKey: "Split it over pots",
  potHolds: (pot: string, holds: string) => `${pot}, holds ${holds}`,
  shareOf: (pot: string) => `From ${pot}`,
  placed: (placed: string, of: string) => `${placed} of ${of} placed.`,
  answered: "Saved.",
  removeAnswer: "Remove the answer",
  answerRemoved: "Removed. It waits on a pot again.",
  removeUnmatched: (n: number) => (n === 1 ? "Remove it" : "Remove them"),
  unmatchedRemoved: (n: number) => (n === 1 ? "Removed the answer." : "Removed the answers."),
  // Check against the bank.
  checkKey: "Check against the bank",
  checkTitle: "Check against the bank",
  checkHelp: "The balance the bank shows at the end of a day. The difference goes to Not in a pot.",
  accountField: "Account",
  balanceField: "Balance at the bank",
  balanceHint: "Like 18420 or 18.420,50; a minus first for less than nothing",
  balanceNeeded: "Enter the balance, like 18420 or -12,50.",
  accountNeeded: "Choose the account.",
  checkDone: "Save the check",
  checkMore: (amount: string) => `${amount} more than counted, added to Not in a pot.`,
  checkLess: (amount: string) => `${amount} less than counted, taken from Not in a pot.`,
  checkSame: "The same as counted.",
  checksTitle: "Checks",
  checkLine: (account: string, day: string, balance: string) => `${account} on ${day}: ${balance}`,
  removeCheck: "Remove",
  removeCheckLabel: (account: string, day: string) => `Remove the check of ${account} on ${day}`,
  checkRemoved: "Removed the check.",
} as const;
