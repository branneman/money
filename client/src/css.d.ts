// esbuild bundles the stylesheets.
//
// A CSS Module (*.module.css, esbuild's local-css loader) is imported for its class names:
// each local name maps to the scoped name esbuild gave it. TypeScript takes the first
// matching pattern of equal prefix, so this one comes first.
declare module "*.module.css" {
  const classes: Readonly<Record<string, string>>;
  export default classes;
}

// Any other stylesheet is imported for its effect, a module with no exports.
declare module "*.css" {}
