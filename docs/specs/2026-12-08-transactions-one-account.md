# The transactions screen opens on one account

Date: 2026-12-08. The household's request, after comparing five table designs on a Design
canvas (A to E): option D, "yours on the left, the arrow turns", with changes.

## Why

The table was slow to read for which way money went. The eye went to the account first, then
the amount's sign, then the counterparty. A bank's own view is quick because it shows one
account, and most visits look at one account. So the screen opens on one account, and shows
more only when asked.

## What the household decided

- **Option D's columns:** date, account, an arrow, counterparty, amount, description,
  category. The arrow points right for money out of the account and left for money in, and
  is in the money-in colour when the amount is, as the amount is.
- **One account by default.** Each visit to Transactions starts on the lens's default
  account. Only choosing "Any account" shows them all.
- **The account filter becomes a multi-select.**
- **No chip for the default.** The account chip shows only when the selection is not the
  default one.
- **No grouping by account with one account chosen.**
- **Mine opens on the default private account, Ours on the default shared one.**
- **Sort and Group by move into the filters' panel**, under a better name than Filters,
  because what sits above the table takes too much room, on a phone above all.
- **A Settings screen** holds the two defaults, per person.

## Calls made while building, for the household to check

- **The button's name is "Filter and sort".** Considered: View, View options, Options,
  Show, Filter and sort. It names what is inside, and grouping is read as a kind of sorting.
- **The defaults live on the server, per person**, as a document like the others
  (`APP_DATA_DIR/preferences/<person>.json`), so a phone and a laptop agree. They are not a
  device's, as the theme and the lens are.
- **A default per lens, not per "Mine" and "Ours".** The setting has one select for each of
  the person's lenses, named as the lens switch names it. With two people that is Mine and
  Ours.
- **No default set means Any account**, today's behaviour, and so does a default whose account
  is no longer in the lens. A save leaves out such a stale default.
- **The multi-select is a list of checkboxes with "Any account" first.** Ticking an account
  clears "Any account"; ticking "Any account" clears the accounts; clearing the last account
  ticks "Any account".
- **The chip:** "Any account" when everything is shown and the default is one account;
  otherwise the accounts chosen. Clearing it goes back to the default.
- **Settings is reached from the person's part of the menu**, beside the theme and logout,
  and is saved as soon as a select changes.
- **The account column stays when one account is shown**, as D drew it: the arrow reads from
  it. A counterparty account that is one of the person's own is named by its key, as in the
  sheet.
