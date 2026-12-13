import { mkdir, mkdtemp, realpath as fsRealpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";

import { describe, expect, it } from "vitest";

import type { WorkspaceFileSystemPort } from "../contracts";
import { NodeWorkspaceFileSystemAdapter } from "../index";
import {
  PathContainmentError,
  expandRootAliases,
  matchDirectoryEntry,
  resolveContainedPath,
  stripRedundantWorkspaceFolderPrefix,
} from "../internal/PathContainment";

/**
 * Simulates OS alias roots (e.g. macOS `/var` → `/private/var`) without
 * requiring the host temp dir to use that layout.
 */
function createAliasedRootFileSystem(params: {
  logicalRoot: string;
  physicalRoot: string;
  files?: ReadonlySet<string>;
  directories?: ReadonlySet<string>;
  escapes?: ReadonlyMap<string, string>;
}): WorkspaceFileSystemPort {
  // Resolve roots so Windows drive-letter absolutization matches path.resolve()
  // on children (e.g. `\var\...` → `C:\var\...`).
  const logicalRoot = path.resolve(params.logicalRoot);
  const physicalRoot = path.resolve(params.physicalRoot);
  const {
    files = new Set(["app/layout.tsx"]),
    directories = new Set(["", "app"]),
    escapes = new Map([["escape", path.resolve("/etc/passwd")]]),
  } = params;

  const toRelative = (absolutePath: string): string | null => {
    const resolved = path.resolve(absolutePath);
    if (resolved === logicalRoot) return "";
    if (resolved.startsWith(`${logicalRoot}${path.sep}`)) {
      return resolved.slice(logicalRoot.length + 1).replace(/\\/g, "/");
    }
    return null;
  };

  const toPhysical = (relative: string): string =>
    relative === ""
      ? physicalRoot
      : path.join(physicalRoot, ...relative.split("/"));

  const notImplemented = async (): Promise<never> => {
    throw new Error("not implemented");
  };

  return {
    resolve(workspaceRoot, relativePath) {
      return path.resolve(workspaceRoot, relativePath);
    },
    async lstat(absolutePath) {
      const relative = toRelative(absolutePath);
      if (relative === null) {
        throw new Error(`ENOENT: ${absolutePath}`);
      }
      if (escapes.has(relative)) {
        return { kind: "symlink", sizeBytes: 0, isSymlink: true, mtimeMs: 0 };
      }
      if (directories.has(relative)) {
        return { kind: "directory", sizeBytes: 0, isSymlink: false, mtimeMs: 0 };
      }
      if (files.has(relative)) {
        return { kind: "file", sizeBytes: 4, isSymlink: false, mtimeMs: 0 };
      }
      throw new Error(`ENOENT: ${absolutePath}`);
    },
    async realpath(absolutePath) {
      const relative = toRelative(absolutePath);
      if (relative === null) {
        throw new Error(`ENOENT: ${absolutePath}`);
      }
      const escapeTarget = escapes.get(relative);
      if (escapeTarget) {
        return escapeTarget;
      }
      if (files.has(relative) || directories.has(relative)) {
        return toPhysical(relative);
      }
      throw new Error(`ENOENT: ${absolutePath}`);
    },
    readFile: notImplemented,
    listDirectory: notImplemented,
    writeFile: notImplemented,
    unlink: notImplemented,
    mkdirp: notImplemented,
  };
}

describe("stripRedundantWorkspaceFolderPrefix", () => {
  it("drops a leading workspace folder segment", () => {
    expect(
      stripRedundantWorkspaceFolderPrefix(
        "wedding/priya-v1/new-design.html",
        "/Users/me/workspace/wedding",
      ),
    ).toBe("priya-v1/new-design.html");
  });

  it("leaves unrelated prefixes alone", () => {
    expect(
      stripRedundantWorkspaceFolderPrefix(
        "priya-v1/new-design.html",
        "/Users/me/workspace/wedding",
      ),
    ).toBe("priya-v1/new-design.html");
  });
});

describe("PathContainment.resolveContainedPath", () => {
  it("allows files when logical workspace root aliases to a different realpath", async () => {
    const logicalRoot = path.resolve(
      path.join(path.sep, "var", "folders", "xx", "T", "ws"),
    );
    const physicalRoot = path.resolve(
      path.join(path.sep, "private", "var", "folders", "xx", "T", "ws"),
    );
    const fileSystem = createAliasedRootFileSystem({ logicalRoot, physicalRoot });

    const contained = await resolveContainedPath({
      fileSystem,
      workspaceRoot: logicalRoot,
      requestedPath: "app/layout.tsx",
      pathScopes: ["app"],
    });

    expect(contained.relativePath).toBe("app/layout.tsx");
    expect(contained.realPath).toBe(path.join(physicalRoot, "app", "layout.tsx"));
  });

  it("allows creating files under an aliased workspace root", async () => {
    const logicalRoot = path.resolve(
      path.join(path.sep, "var", "folders", "xx", "T", "ws"),
    );
    const physicalRoot = path.resolve(
      path.join(path.sep, "private", "var", "folders", "xx", "T", "ws"),
    );
    const fileSystem = createAliasedRootFileSystem({ logicalRoot, physicalRoot });

    const contained = await resolveContainedPath({
      fileSystem,
      workspaceRoot: logicalRoot,
      requestedPath: "app/new.tsx",
      pathScopes: ["app"],
      mustExist: false,
    });

    expect(contained.relativePath).toBe("app/new.tsx");
    expect(contained.absolutePath).toBe(path.join(logicalRoot, "app", "new.tsx"));
  });

  it("allows reading a saved plan through the workspace .mitii store link", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "mitii-plan-link-"));
    const store = await mkdtemp(path.join(tmpdir(), "mitii-plan-store-"));
    try {
      await mkdir(path.join(store, "plans"));
      await writeFile(path.join(store, "plans", "layout.md"), "# Plan\n");
      await symlink(store, path.join(root, ".mitii"));

      const contained = await resolveContainedPath({
        fileSystem: new NodeWorkspaceFileSystemAdapter(),
        workspaceRoot: root,
        requestedPath: ".mitii/plans/layout.md",
        pathScopes: ["."],
      });
      expect(contained.relativePath).toBe(".mitii/plans/layout.md");
      expect(contained.realPath).toBe(
        path.join(await fsRealpath(store), "plans", "layout.md"),
      );

      const outside = path.join(store, "..", `${path.basename(store)}-outside.txt`);
      await writeFile(outside, "secret\n");
      await symlink(outside, path.join(store, "plans", "escape.md"));
      await expect(
        resolveContainedPath({
          fileSystem: new NodeWorkspaceFileSystemAdapter(),
          workspaceRoot: root,
          requestedPath: ".mitii/plans/escape.md",
          pathScopes: ["."],
        }),
      ).rejects.toMatchObject({ reasonCode: "symlink_escape" });
      await rm(outside, { force: true });
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(store, { recursive: true, force: true });
    }
  });

  it("still rejects symlink targets that leave the workspace", async () => {
    const logicalRoot = path.resolve(
      path.join(path.sep, "var", "folders", "xx", "T", "ws"),
    );
    const physicalRoot = path.resolve(
      path.join(path.sep, "private", "var", "folders", "xx", "T", "ws"),
    );
    const fileSystem = createAliasedRootFileSystem({ logicalRoot, physicalRoot });

    await expect(
      resolveContainedPath({
        fileSystem,
        workspaceRoot: logicalRoot,
        requestedPath: "escape",
        pathScopes: ["."],
      }),
    ).rejects.toMatchObject({
      name: "PathContainmentError",
      reasonCode: "symlink_escape",
    } satisfies Partial<PathContainmentError>);
  });

  it("allows in-workspace files under the host temp directory realpath alias", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "mitii-path-containment-"));
    try {
      await mkdir(path.join(root, "app"));
      await writeFile(path.join(root, "app", "layout.tsx"), "export {};\n");
      const physicalRoot = await fsRealpath(root);

      const contained = await resolveContainedPath({
        fileSystem: new NodeWorkspaceFileSystemAdapter(),
        workspaceRoot: root,
        requestedPath: "app/layout.tsx",
        pathScopes: ["app"],
      });
      expect(contained.relativePath).toBe("app/layout.tsx");
      expect(contained.realPath).toBe(path.join(physicalRoot, "app", "layout.tsx"));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("resolves paths case-insensitively when the on-disk casing differs", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "mitii-path-ci-"));
    try {
      await mkdir(path.join(root, "Billing"), { recursive: true });
      await writeFile(
        path.join(root, "Billing", "billing.spec.ts"),
        "export {};\n",
      );
      const physicalRoot = await fsRealpath(root);

      const contained = await resolveContainedPath({
        fileSystem: new NodeWorkspaceFileSystemAdapter(),
        workspaceRoot: root,
        requestedPath: "billing/billing.spec.ts",
        pathScopes: ["."],
      });
      // On case-insensitive volumes the first realpath may succeed with the
      // requested spelling; on case-sensitive volumes the CI walk remaps.
      expect(contained.relativePath.toLowerCase()).toBe(
        "billing/billing.spec.ts",
      );
      expect(contained.realPath.toLowerCase()).toBe(
        path.join(physicalRoot, "Billing", "billing.spec.ts").toLowerCase(),
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("admits absolute paths under approved extraAllowedRoots", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "mitii-path-ws-"));
    const external = await mkdtemp(path.join(tmpdir(), "mitii-path-ext-"));
    try {
      await writeFile(path.join(external, "secret.txt"), "ok\n");
      const externalFile = path.join(external, "secret.txt");

      await expect(
        resolveContainedPath({
          fileSystem: new NodeWorkspaceFileSystemAdapter(),
          workspaceRoot: root,
          requestedPath: externalFile,
          pathScopes: ["."],
        }),
      ).rejects.toMatchObject({ reasonCode: "path_escape" });

      const contained = await resolveContainedPath({
        fileSystem: new NodeWorkspaceFileSystemAdapter(),
        workspaceRoot: root,
        requestedPath: externalFile,
        pathScopes: ["."],
        extraAllowedRoots: [external],
      });
      expect(contained.absolutePath).toBe(path.resolve(externalFile));
      expect(contained.realPath.toLowerCase()).toBe(
        (await fsRealpath(externalFile)).toLowerCase(),
      );
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(external, { recursive: true, force: true });
    }
  });

  it("hints glob_files when a path is missing", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "mitii-path-missing-"));
    try {
      await mkdir(path.join(root, "Billing"), { recursive: true });
      await expect(
        resolveContainedPath({
          fileSystem: new NodeWorkspaceFileSystemAdapter(),
          workspaceRoot: root,
          requestedPath: "Billing/missing.spec.ts",
          pathScopes: ["."],
        }),
      ).rejects.toThrow(/\*\*\/missing\.spec\.ts/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("hints CamelCase stem globs when an extensionless path is missing", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "mitii-path-stem-"));
    try {
      await mkdir(path.join(root, "Billing"), { recursive: true });
      await expect(
        resolveContainedPath({
          fileSystem: new NodeWorkspaceFileSystemAdapter(),
          workspaceRoot: root,
          requestedPath: "Billing/BillPage",
          pathScopes: ["."],
        }),
      ).rejects.toThrow(/\*\*\/\*bill\*|\*\*\/BillPage|\*\*\/\*BillPage\*/i);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("resolves NFC-equivalent Unicode path components", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "mitii-path-nfc-"));
    try {
      // NFD "café" (e + combining acute) on disk; request NFC "café".
      const nfdName = "cafe\u0301";
      const nfcName = "café";
      await mkdir(path.join(root, nfdName), { recursive: true });
      await writeFile(path.join(root, nfdName, "readme.md"), "# hi\n");

      const contained = await resolveContainedPath({
        fileSystem: new NodeWorkspaceFileSystemAdapter(),
        workspaceRoot: root,
        requestedPath: `${nfcName}/readme.md`,
        pathScopes: ["."],
      });
      expect(contained.relativePath.normalize("NFC")).toBe(
        `${nfcName}/readme.md`.normalize("NFC"),
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("matchDirectoryEntry rejects ambiguous NFC collisions", () => {
    const nfc = "café";
    const nfd = "cafe\u0301";
    // Two distinct strings that normalize to the same NFC form.
    expect(nfc.normalize("NFC")).toBe(nfd.normalize("NFC"));
    expect(
      matchDirectoryEntry([{ name: nfc }, { name: nfd }], nfc),
    ).toBe("ambiguous");
  });

  it("expandRootAliases returns both logical and physical roots when they differ", () => {
    const logical = path.resolve(path.join(path.sep, "var", "tmp", "ws"));
    const physical = path.resolve(
      path.join(path.sep, "private", "var", "tmp", "ws"),
    );
    expect(expandRootAliases(logical, physical)).toEqual([logical, physical]);
    expect(expandRootAliases(logical, logical)).toEqual([logical]);
  });
});
