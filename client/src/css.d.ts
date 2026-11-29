// esbuild bundles the stylesheets. To TypeScript, a stylesheet imported for its effect is a
// module with no exports.
declare module "*.css" {}
