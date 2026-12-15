# Between own accounts

Date: 2026-12-14. The first slice of what [docs/app.md](../app.md) decided on 2026-12-09
under "Between own accounts", built on its own, ahead of the totals of 5d.

## Why

A cost is counted once, where it leaves the household ([principle 19](../ux-principles.md)).
Moving money into savings, or back out to pay for something, is not a cost. Today such a
transfer is a rule like any other, so it is right only while the rules are: a category set
by hand, a rule placed below a trip rule that takes over uncategorised, or an account added
without updating the rule, each puts a transfer into a spending category, and a purchase
paid from savings is then counted twice. Whether money went to one of the household's own
accounts is a fact the configuration already holds, not a judgement, so the app works it
out itself.

## What is decided

- **A transaction is between own accounts** when its counterparty account is the IBAN of an
  account in the owner set of the transaction's own account, compared ignoring spaces and
  case on both sides. Closed and unfetched accounts count; an account with no IBAN cannot be
  recognised.
- **Only the set's own accounts.** A transfer to an account of another owner set is not
  between own accounts, even when the person owns both: a contribution from a private
  account to the shared one keeps its category, as do loans and repayments between the
  shared accounts and one person.
- **It has no category.** Categorising answers it before overrides and rules, so no rule
  sees it, a trip rule cannot take it over, and it never reaches the inbox or its count.
- **Not in this slice:** the `between-us` group, the `savings` marker in the configuration,
  totals, and the server categorising. Paying off a credit card stays a rule.

## Calls made, for the household to check

- **No category can be set by hand on it.** The selection bar leaves such transactions out
  of a category set by hand and says how many it left. The server does not refuse an
  override on one, since it never reads the transactions when it saves an override;
  categorising checks for own accounts first, so an override already stored on one does
  nothing. This replaces "refused when it is saved" in app.md.
- **The words.** Where a category would be (the table's cell, the category filter, its chip
  and a group's header): **Own accounts**, in the quiet weight, without the uncategorised
  dot. In the sheet, in place of why it has its category: **Between two accounts with the
  same owners, so it is neither spending nor income, and has no category.** In the selection
  bar: **1 between own accounts is left as it is.** or **n between own accounts are left as
  they are.** On the Rules screen, for a rule that takes none because everything it matches
  is between own accounts: **Takes none: everything it matches is between own accounts.**
- **The category filter** offers Own accounts after Uncategorised. The filter on how a
  category was set (by hand, by rule, nothing matched) never matches one.
- **A rule that matches only transfers between own accounts** is not shown as shadowed by an
  earlier rule; the line above says why it takes none, so the household can delete it.
- **The shape in code.** A categorised result is either `{ own: true }` or
  `{ own: false, category, why }`, so every place that reads a category is made to decide
  what an own transfer is there, rather than reading it as uncategorised.
- **The numbers come from what the browser already has**: the lens's accounts and
  `accountNumbers`. No route changes.

## When it ships

The household deletes the rules that only caught transfers between own accounts; the Rules
screen shows which. `docs/app.md` says it is built: the Categories section, the calculation,
the inbox, the transactions and the rules screens.

## What moved while building

[docs/app.md](../app.md) now says all of this as how the app is, under "Between own accounts"
and the Inbox, Transactions and Rules screens.

- **A booking against its own account is not between own accounts.** It takes two accounts: a
  transaction whose counterparty is the number of its own account (an internal booking, a fee,
  interest) is categorised by the rules as any other.
- **The sheet offers no category on one either.** The spec named only the selection bar. A
  transaction's sheet, for a transfer between own accounts, shows no control to set or clear a
  category by hand, and no rule to open: only Own accounts and the line saying why.
- **The quiet weight is the muted ink**, not a lighter font, in the table's cell, the category
  filter's chip and a group's header. The sheet's category line, Own accounts, is in the normal
  ink, as any category there is.
- **When every selected row is between own accounts**, the selection bar shows its line,
  "n between own accounts are left as they are.", and no category to choose, since there is
  nothing it could set. "Remove the hand-set categories" stays, unavailable, as for any
  selection with none set by hand.
- **The takes-none line sits in the rule's panel or sheet**, beside where the shadowed line
  would be and with the same signal, not in the list's rows.
- **Shadowing leaves own transfers out in general**, not only for a rule that matches nothing
  else. A rule that takes none because an earlier rule takes everything else it matches, and
  whose other matches are between own accounts, is shown as shadowed by that earlier rule.
  Before, it showed no reason for taking none.
- **The Common tab's overlaps leave them out too.** Two Common rules that share only transfers
  between own accounts do not overlap, and an overlap, or the warning of an edit that would
  make one, counts and lists only the rest. The spec did not mention overlaps; no rule sees
  such a transfer, so none can be in dispute.
- **The preview and the suggestion leave them out.** A transaction between own accounts before
  or after a change is not a move, and the inbox's suggestion does not count one.
- **The shape in code holds**, with two details: `categoriseAll` takes the set's own account
  numbers as its fifth argument, and `categoriseOne`, which explains a single transaction,
  returns only the assigned shape and leaves ruling out own accounts to its callers.

## What moved with the built-in rule

Before this slice shipped, a follow-up on the same branch, [the built-in rule in Between
us](2026-12-15-built-in-rule.md), changed two of the calls above.

- **The takes-none line is in the list's rows too**, not only in the rule's panel or sheet, and
  the panel or sheet offers "Delete this rule" under it.
- **A rule filter can match a transfer between own accounts**: the built-in rule's,
  `own-accounts`, matches only them. A stored rule's filter still never matches one.

The Rules screen also gained the built-in rule itself, first in Between us, and an editor that
does not offer the lens's own accounts to a rule; that spec says how.
