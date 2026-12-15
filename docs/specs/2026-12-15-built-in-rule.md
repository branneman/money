# The built-in rule in Between us

Date: 2026-12-15. A follow-up to [Between own accounts](2026-12-14-between-own-accounts.md),
built on the same branch before it ships. Variant A of the page "Rules: what is built in" on
the design canvas.

## Why

Since a transfer between own accounts is recognised before any rule, the Rules screen no
longer tells the whole story. Between us still holds the rules for money between the
household's lenses, a contribution, a loan, money between the two people, and nothing on the
screen says that money between accounts with the same owners needs no rule. The household
cannot see what the app does before the rules, nor tell from the list which rules that work
made idle. Showing the built-in step as a rule of its own, where it is checked, answers both.

## What is decided

- **A built-in rule leads Between us.** It is not stored: the client adds it to the lens's
  Between us list, first and unnumbered, with the tag **Built in**. Its title is **Between own
  accounts**, its words **counterparty account is another account with the same owners**, its
  category **Own accounts** in the quiet weight, and it takes the lens's transfers between own
  accounts. It is left out of the tab's count, which stays the number of rules the household
  keeps.
- **Chosen, it reads like a rule, without Edit.** The panel or the sheet reads, from the top:
  **Between us · built in, checked before every rule**; the title; **Built in. It follows the
  accounts and their owners in the configuration, so it has no Edit and cannot be deleted.**;
  the conditions, **Counterparty account: Another account with the same owners** and the lens's
  own accounts under their owners; **Category: None: neither spending nor income**; **Takes n
  transactions · before any rule sees them**; the latest it takes; and **Show all n in
  Transactions**, which opens Transactions on its transactions as any rule's does. It has an
  address of its own, `/rules/between-us/own-accounts`, which no stored rule can have, since a
  rule's id starts `r-`.
- **Between us says what it is for.** Its line under the tabs: **Money between our lenses:
  contributions, loans, and between the two of us. Checked first: what is built in, then these,
  in this order.**
- **A rule made idle says so in its row.** A rule that takes none because everything it matches
  is between own accounts shows **Takes none: everything it matches is between own accounts.**
  in its list row as well as in its panel, and its panel offers **Delete this rule** under that
  line, leading to the deletion's preview as Edit's does.
- **The editor leaves out the lens's own accounts.** In the counterparty account ticks, the
  lens's own accounts are shown greyed and cannot be ticked, with **Money between these is built
  in, as Own accounts.** under them. One the rule already names stays ticked and can be
  unticked, but once unticked it cannot be ticked again; so a save changes nothing the
  household did not touch.
- **The fixture rule is renamed.** "Into the joint account from our own" becomes
  **Contributions from our private accounts**.

## Not in this

Where a rule that matches money between the two people by name belongs, which waits for 5d and
the `between-us` group; built-in rules for anything else; and a phone design of its own, since
the phone uses the same row and sheet.

## When it ships

`docs/app.md` describes the built-in rule under Rules and in the screen's Between us; this
spec gets a closing section, and so does the one for between own accounts.
