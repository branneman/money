// The browser-safe entry. Nothing exported from here may import a `node:` module.
export * from "./archive/record.ts";
export * from "./util/dates.ts";
export * from "./util/equal.ts";
export * from "./util/guards.ts";
export * from "./util/iban.ts";
export * from "./archive/merge.ts";
export * from "./archive/files.ts";
export * from "./config/config.ts";
export * from "./config/environment.ts";
export * from "./archive/normalise.ts";
export * from "./util/amounts.ts";
export * from "./archive/view.ts";
export * from "./archive/recover.ts";
export * from "./categories/documents.ts";
export * from "./categories/owner-sets.ts";
export * from "./categories/own.ts";
export * from "./categories/text.ts";
// Named, so categoriseAllWith (a test seam) stays inside the package.
export {
  categoriseAll,
  categoriseOne,
  isUncategorised,
  resolveCategory,
  ruleMatches,
  type Assigned,
  type Categorised,
  type Why,
} from "./categories/categorise.ts";
export { overlapsOf, type Overlap } from "./categories/overlaps.ts";
export * from "./categories/preview.ts";
export * from "./categories/suggest.ts";
export * from "./categories/recurring.ts";
export * from "./categories/trips.ts";
export * from "./savings/movements.ts";
export * from "./categories/validate.ts";
export * from "./preferences/preferences.ts";
