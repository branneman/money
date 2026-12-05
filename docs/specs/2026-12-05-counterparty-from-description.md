# The counterparty from the description

A small change to the normalised view, after 5c. Approved approach: A, a pattern in the
configuration.

## Why

Some sources give no counterparty for many transactions. A bank's card payments can come
with no creditor and no debtor at all, only a description line that starts with the shop's
name. A card export can have no counterparty column, only a description. In 5c the
counterparty is what **Always**, the inbox's suggestions and grouping by counterparty work
on. Without one, a household's daily spending shows as "No counterparty" and can only be
categorised one transaction at a time, or by a rule on the description.

## What

A source can name a fallback: when one of its transactions has no counterparty name, the
view reads one from the first line of the description.

- **The source's own counterparty always comes first.** The fallback is tried only when it
  is missing or empty, never in its place.
- **It is opt-in, per source.** `counterparty_from_description` is a new optional field on
  a bank, for the transactions fetched from accounts at that bank, and on an import format.
  Without it, a source behaves exactly as today. _My call:_ the default is not switched on
  for every source. A guess applied to every bank, future ones included, would turn a
  description such as a settlement line into a counterparty unasked.
- **The value is `true` or `{ "pattern": "<regular expression>" }`.**
  - `true` uses the default: the text up to the first run of two or more whitespace
    characters, `^(.+?)\s{2,}`.
  - A pattern must compile and have exactly one capturing group. Each failure is a
    problem the configuration reports at startup, which names the field and never the
    pattern.
- **What the group captures becomes `counterparty_name`.** Its runs of whitespace become
  single spaces and it is trimmed. If the line doesn't match, or the capture comes out
  empty, there is no counterparty, as today.
- **Only the name.** `counterparty_account` stays as the source gives it. Nothing is
  stored differently: `raw` is untouched, so changing a pattern changes the view at once,
  as for every other part of an import format.
- A settlement or transfer line without the pattern's shape stays without a counterparty.
  Categorising it, as a bank cost or as savings, is a rule on the description; nothing new
  is needed for that.

## Where

- `shared/src/config/config.ts`: the type, on `banks.<key>` and on `ImportFormat`, plus
  its validation.
- `shared/src/archive/normalise.ts`: the fallback, for both sources. `normalise` and `view`
  now need the banks and the accounts too (an API record finds its bank through its
  account), so they take what they need from the configuration rather than the formats
  alone.
- `fixtures/`: the invented card export's description gets the padded shape, and its
  format gets `counterparty_from_description: true`, so `npm run dev` shows it. The
  values stay invented.
- Docs:
  - `docs/sync.md` (configuration) and `docs/archive-format.md` (the view) describe the
    field and the rule;
  - `docs/app.md` is touched only if it mentions where the counterparty comes from.

## Deploying

An older image refuses a configuration field it does not know, and then every nightly
command stops. So the image ships first, and the field goes into the production
configuration only after that.

## Not in scope

- Parsing anything else out of the description, such as a city, a date or a merchant
  code.
- Any change to the screens.

## What moved while it was built

- A counterparty of whitespace alone counts as missing, but only for a source that opts in.
  A source that does not opt in reads exactly as before.
- In the fixtures, only the invented card export is padded: its generator pads the merchant
  to a fixed width. The fetched card payments keep their creditor, so the fallback never
  applies to them. The fixtures' list of known counterparties now holds the card's
  merchants as counterparties.
- The durable docs carry the decisions: `docs/sync.md` (the field and the deployment order),
  `docs/archive-format.md` (the rule in the view) and `docs/app.md` (the counterparty key).
