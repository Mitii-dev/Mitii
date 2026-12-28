/**
 * Which TypeScript findings in untyped JavaScript are binding errors that fail
 * at runtime regardless of types. Everything else TypeScript reports for a
 * `checkJs` program (inferred-type mismatches, missing props) is type opinion
 * and is never surfaced.
 */

export const JAVASCRIPT_FAMILY_FILE = /\.(?:js|jsx|mjs|cjs)$/i;

/** Node has no JSX parser, so JSX syntax errors come from TypeScript's parser. */
export const JSX_FILE = /\.jsx$/i;

/** `Cannot find name 'x'` and `Cannot find name 'x'. Did you mean 'y'?` */
export const UNRESOLVED_NAME_CODES: ReadonlySet<number> = new Set([2304, 2552]);

/** `Cannot find module './x' or its corresponding type declarations.` */
export const UNRESOLVED_MODULE_CODES: ReadonlySet<number> = new Set([2307]);

/**
 * Named or default import that the target ES module does not export:
 * no exported member (2305), did-you-mean member (2724), default-vs-named
 * (2614), no default export (1192), declared locally but not exported
 * (2459, 2460).
 */
export const MISSING_EXPORT_CODES: ReadonlySet<number> = new Set([
  2305, 2724, 2614, 1192, 2459, 2460,
]);

/**
 * Names the CommonJS module wrapper defines in every CommonJS module. They are
 * not properties of `globalThis`, and TypeScript reports some of them as
 * unresolved when `@types/node` is absent.
 */
export const COMMONJS_WRAPPER_NAMES: ReadonlySet<string> = new Set([
  'require',
  'module',
  'exports',
  '__filename',
  '__dirname',
]);

/**
 * Packages whose global type entry point declares runner globals
 * (`expect`, `vi`, `beforeEach`). Loaded into the program only when the
 * workspace has the entry point installed. Runners that publish globals as
 * `@types/*` packages are picked up from `node_modules/@types` already.
 */
export const RUNNER_GLOBAL_TYPE_ENTRIES: readonly string[] = ['vitest/globals'];
