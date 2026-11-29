import { readFileSync } from "node:fs";
import { join } from "node:path";

type Dependencies = Record<string, string>;

export type Workspace = {
  dir: string;
  name: string;
  dependencies: Dependencies;
  optionalDependencies: Dependencies;
  peerDependencies: Dependencies;
};

export const readWorkspaces = (root: string): Workspace[] => {
  const rootPackage = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
    workspaces?: string[];
  };
  return (rootPackage.workspaces ?? []).map((dir) => {
    const manifest = JSON.parse(readFileSync(join(root, dir, "package.json"), "utf8")) as {
      name: string;
      dependencies?: Dependencies;
      optionalDependencies?: Dependencies;
      peerDependencies?: Dependencies;
    };
    return {
      dir,
      name: manifest.name,
      dependencies: manifest.dependencies ?? {},
      optionalDependencies: manifest.optionalDependencies ?? {},
      peerDependencies: manifest.peerDependencies ?? {},
    };
  });
};

// A git worktree without its own install resolves workspace packages up into the main
// checkout. Nothing errors, and every check then judges the wrong source tree.
export const linkProblems = (
  root: string,
  workspaces: readonly Workspace[],
  resolve: (name: string) => string | null,
  realPath: (path: string) => string,
): string[] =>
  workspaces.flatMap(({ dir, name }) => {
    const expected = realPath(join(root, dir));
    const actual = resolve(name);
    if (actual === null) return [`${name} is not linked in this working tree. Run npm ci here.`];
    if (actual !== expected) {
      return [
        `${name} resolves to ${actual}, not to ${expected}. Run npm ci in this working tree.`,
      ];
    }
    return [];
  });

// Code that runs on the server, next to bank data. See docs/architecture.md, Dependencies.
const SERVER_WORKSPACES = ["shared", "sync", "server"];

// The browser's runtime dependencies beyond other workspaces. Each is chosen deliberately:
// adding one means editing this list. See docs/architecture.md, Dependencies.
export const CLIENT_RUNTIME_DEPENDENCIES = ["react", "react-dom"];

// Optional and peer dependencies are installed and loaded at run time too.
const allDependencies = (workspace: Workspace): string[] => [
  ...Object.keys(workspace.dependencies),
  ...Object.keys(workspace.optionalDependencies),
  ...Object.keys(workspace.peerDependencies),
];

export const dependencyProblems = (workspaces: readonly Workspace[]): string[] => [
  ...workspaces
    .filter((workspace) => SERVER_WORKSPACES.includes(workspace.dir))
    .flatMap((workspace) =>
      allDependencies(workspace)
        .filter((dependency) => !dependency.startsWith("@money/"))
        .map(
          (dependency) =>
            `${workspace.name} depends on ${dependency}. Server workspaces may depend on other workspaces only.`,
        ),
    ),
  ...workspaces
    .filter((workspace) => workspace.dir === "client")
    .flatMap((workspace) =>
      allDependencies(workspace)
        .filter((dependency) => !dependency.startsWith("@money/"))
        .filter((dependency) => !CLIENT_RUNTIME_DEPENDENCIES.includes(dependency))
        .map(
          (dependency) =>
            `${workspace.name} depends on ${dependency}, which is not on the client's list. Add it on purpose, in scripts/workspaces.ts.`,
        ),
    ),
];
