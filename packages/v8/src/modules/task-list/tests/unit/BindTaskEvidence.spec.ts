import { describe, expect, it } from "vitest";

import { bindTaskEvidence } from "../../helpers/BindTaskEvidence";

describe("bindTaskEvidence", () => {
  it("settles a change task when write paths match", () => {
    expect(
      bindTaskEvidence({
        item: {
          id: "t1",
          title: "Write login",
          status: "active",
          write: ["src/login.ts"],
        },
        changedPaths: ["src/login.ts"],
      }).settled,
    ).toBe(true);
  });

  it("settles a write task whose path contains test when the file lands", () => {
    expect(
      bindTaskEvidence({
        item: {
          id: "t-write-test",
          title: "Canonicalize loader paths loader.test.js",
          status: "active",
          write: ["packages/runner/test/loader.test.js"],
        },
        changedPaths: ["packages/runner/test/loader.test.js"],
      }).settled,
    ).toBe(true);
  });

  it("settles a verify task when command evidence passed", () => {
    expect(
      bindTaskEvidence({
        item: {
          id: "t2",
          title: "Verify login",
          status: "active",
          verify: "pnpm test",
        },
        verifyPassed: true,
      }).settled,
    ).toBe(true);
  });

  it("keeps a multi-file package row open after the first package write", () => {
    expect(
      bindTaskEvidence({
        item: {
          id: "phase-3-draft-1",
          title: "Phase 3 — Drive catalog and browser metadata",
          status: "active",
          detail:
            "Scope: packages/runner/src/catalog.js, packages/runner/src/cases-browser.js",
          actionSummary:
            "Update packages/runner/src/catalog.js and packages/runner/src/cases-browser.js.",
          write: [
            "packages/runner/src/catalog.js",
            "packages/runner/src/cases-browser.js",
          ],
        },
        changedPaths: ["packages/runner/src/catalog.js"],
        writtenPaths: ["packages/runner/src/catalog.js"],
        editsLanded: true,
      }),
    ).toMatchObject({
      settled: false,
      reasonCode: "task_evidence_writes_open",
    });
    expect(
      bindTaskEvidence({
        item: {
          id: "phase-3-draft-1",
          title: "Phase 3 — Drive catalog and browser metadata",
          status: "active",
          detail:
            "Scope: packages/runner/src/catalog.js, packages/runner/src/cases-browser.js",
          actionSummary:
            "Update packages/runner/src/catalog.js and packages/runner/src/cases-browser.js.",
          write: [
            "packages/runner/src/catalog.js",
            "packages/runner/src/cases-browser.js",
          ],
        },
        changedPaths: ["packages/runner/src/cases-browser.js"],
        writtenPaths: [
          "packages/runner/src/catalog.js",
          "packages/runner/src/cases-browser.js",
        ],
        editsLanded: true,
      }).settled,
    ).toBe(true);
  });

  it("keeps a verification row open when a named file is written", () => {
    expect(
      bindTaskEvidence({
        item: {
          id: "phase-verify-draft-1",
          title: "Validate canonical discovery and catalog output cli.js",
          status: "active",
          write: [
            "packages/runner/src/cli.js",
            "packages/runner/src/catalog.js",
            "packages/runner/src/loader.js",
          ],
          settleOn: "verify",
          verify: "Validation succeeds and catalog generation reports the discovered cases",
        },
        changedPaths: ["packages/runner/src/loader.js"],
        writtenPaths: ["packages/runner/src/loader.js"],
        editsLanded: true,
      }),
    ).toMatchObject({
      settled: false,
      reasonCode: "task_evidence_verify_open",
    });
    expect(
      bindTaskEvidence({
        item: {
          id: "phase-verify-draft-1",
          title: "Validate canonical discovery and catalog output cli.js",
          status: "active",
          write: ["packages/runner/src/loader.js"],
          settleOn: "verify",
          verify: "Validation succeeds and catalog generation reports the discovered cases",
        },
        verifyPassed: true,
      }).settled,
    ).toBe(true);
  });

  it("settles a change task when a likely-modify path lands", () => {
    expect(
      bindTaskEvidence({
        item: {
          id: "t4",
          title: "Write login",
          status: "active",
          write: ["src/login.ts"],
          likelyModify: ["src/session.ts"],
        },
        changedPaths: ["src/session.ts"],
      }).settled,
    ).toBe(true);
  });

  it("keeps a multi-file change open until every write target lands", () => {
    expect(
      bindTaskEvidence({
        item: {
          id: "t5",
          title: "Write login and session",
          status: "active",
          write: ["src/login.ts", "src/session.ts"],
        },
        changedPaths: ["src/login.ts"],
      }).settled,
    ).toBe(false);
    expect(
      bindTaskEvidence({
        item: {
          id: "t5",
          title: "Write login and session",
          status: "active",
          write: ["src/login.ts", "src/session.ts"],
        },
        changedPaths: ["src/session.ts"],
        writtenPaths: ["src/login.ts"],
      }).settled,
    ).toBe(true);
  });

  it("keeps a change task open until named done-when write targets land", () => {
    expect(
      bindTaskEvidence({
        item: {
          id: "t6",
          title: "Write login and session",
          status: "active",
          write: ["src/login.ts", "src/session.ts"],
          doneWhen: "src/login.ts and src/session.ts updated",
        },
        changedPaths: ["src/login.ts"],
      }),
    ).toMatchObject({
      settled: false,
      reasonCode: "task_evidence_writes_open",
    });
    expect(
      bindTaskEvidence({
        item: {
          id: "t6",
          title: "Write login and session",
          status: "active",
          write: ["src/login.ts", "src/session.ts"],
          doneWhen: "src/login.ts and src/session.ts updated",
        },
        changedPaths: ["src/login.ts", "src/session.ts"],
      }).settled,
    ).toBe(true);
  });

  it("settles a write task when done-when only mentions a constraint file", () => {
    expect(
      bindTaskEvidence({
        item: {
          id: "phase-1-draft-1",
          title: "Phase 1 — Freeze the layout paths.js",
          status: "active",
          write: [
            "packages/runner/src/paths.js",
            "packages/runner/src/loader.js",
          ],
          doneWhen:
            "`packages/runner/src/paths.js` owns `caseTreeKind` and `isLegacyCasePath`; `packages/runner/src/loader.js` still exports `isLegacyCasePath` by re-export; no case folder moves and existing imports in `packages/runner/test/loader.test.js` remain valid.",
        },
        changedPaths: [
          "packages/runner/src/paths.js",
          "packages/runner/src/loader.js",
        ],
      }),
    ).toMatchObject({
      settled: true,
      reasonCode: "task_evidence_writes",
    });
  });

  it("settles when every write target is covered by this turn or earlier campaign mutations", () => {
    const item = {
      id: "phase-2-draft-1",
      title: "Phase 2 — Wire the --json branch into the cases command in cli.js",
      status: "active" as const,
      settleOn: "writes" as const,
      write: [
        "packages/runner/src/cli.js",
        "packages/runner/src/catalog.js",
      ],
      mustRead: ["packages/runner/src/loader.js"],
      actionSummary:
        "In packages/runner/src/cli.js, extend the existing import to import { buildCatalog, taskRecord } from \"./catalog.js\".",
      doneWhen:
        "node packages/runner/src/cli.js cases --json prints one JSON document",
    };
    expect(
      bindTaskEvidence({
        item,
        changedPaths: ["packages/runner/src/cli.js"],
        writtenPaths: ["packages/runner/src/cli.js"],
        priorPaths: ["packages/runner/src/catalog.js"],
        editsLanded: true,
      }).settled,
    ).toBe(true);
    expect(
      bindTaskEvidence({
        item,
        changedPaths: ["packages/runner/src/catalog.js"],
        writtenPaths: ["packages/runner/src/catalog.js"],
        priorPaths: ["packages/runner/src/catalog.js"],
        editsLanded: true,
      }).settled,
    ).toBe(false);
  });

  it("keeps a named multi-file phase open until each named file lands", () => {
    const item = {
      id: "phase-3-draft-1",
      title: "Phase 3 — Drive catalog and browser metadata from resolved paths",
      status: "active" as const,
      settleOn: "writes" as const,
      write: [
        "packages/runner/src/catalog.js",
        "packages/runner/src/cases-browser.js",
      ],
      actionSummary:
        "Update packages/runner/src/catalog.js and packages/runner/src/cases-browser.js.",
    };
    expect(
      bindTaskEvidence({
        item,
        changedPaths: ["packages/runner/src/catalog.js"],
        writtenPaths: ["packages/runner/src/catalog.js"],
        editsLanded: true,
      }).settled,
    ).toBe(false);
    expect(
      bindTaskEvidence({
        item,
        changedPaths: ["packages/runner/src/cases-browser.js"],
        writtenPaths: [
          "packages/runner/src/catalog.js",
          "packages/runner/src/cases-browser.js",
        ],
        editsLanded: true,
      }).settled,
    ).toBe(true);
  });

  it("does not settle blocked work", () => {
    expect(
      bindTaskEvidence({
        item: {
          id: "t3",
          title: "Write login",
          status: "blocked",
          write: ["src/login.ts"],
        },
        changedPaths: ["src/login.ts"],
      }).settled,
    ).toBe(false);
  });

  it("settles file targets when their parent directory is moved", () => {
    expect(
      bindTaskEvidence({
        item: {
          id: "phase-3-draft-1",
          title: "Phase 3 — Move observed legacy JS cases",
          status: "active",
          settleOn: "writes",
          write: [
            "cases/legacy/js/tasks/backend/nest/auth/roles-guard/task.yaml",
            "cases/legacy/js/tasks/backend/nest/http/exception-filter/task.yaml",
            "cases/legacy/js/tasks/backend/nest/http/transform-interceptor/task.yaml",
          ],
          actionSummary:
            "Move cases/legacy/js/tasks/backend/nest/auth/roles-guard and the nest/http cases into cases/js/tasks/backend/...",
        },
        changedPaths: [
          "cases/legacy/js/tasks/backend/nest/auth/roles-guard",
          "cases/js/tasks/backend/nest/auth/roles-guard",
          "cases/legacy/js/tasks/backend/nest/http/exception-filter",
          "cases/js/tasks/backend/nest/http/exception-filter",
          "cases/legacy/js/tasks/backend/nest/http/transform-interceptor",
          "cases/js/tasks/backend/nest/http/transform-interceptor",
        ],
        editsLanded: true,
      }),
    ).toMatchObject({
      settled: true,
      reasonCode: "task_evidence_writes",
    });
  });

  it("settles only declared write paths; mustRead scope stays context", () => {
    const item = {
      id: "phase-1-draft-1",
      title: "Phase 1 — Freeze case identity and layout audit",
      status: "active" as const,
      settleOn: "writes" as const,
      write: [
        "packages/runner/src/loader.js",
        "packages/runner/test/grade-compiler.test.js",
      ],
      mustRead: [
        "cases/js/tasks/frontend/react/notes-api/task.yaml",
        "cases/js/tasks/frontend/react/todo-board/task.yaml",
      ],
      actionSummary:
        "Update loader.js and grade-compiler.test.js. task.yaml paths are read-only audit scope.",
    };
    expect(
      bindTaskEvidence({
        item,
        changedPaths: [
          "packages/runner/src/loader.js",
          "packages/runner/test/grade-compiler.test.js",
        ],
        editsLanded: true,
      }),
    ).toMatchObject({
      settled: true,
      reasonCode: "task_evidence_writes",
    });
  });

  it("settles move write targets from typed move evidence", () => {
    const item = {
      id: "phase-4-draft-1",
      title: "Phase 4 — Move six active task.yaml",
      status: "active" as const,
      settleOn: "writes" as const,
      write: [
        "cases/js/tasks/frontend/react/forms/todo-form/task.yaml",
        "cases/js/tasks/frontend/react/state/task-filter/task.yaml",
        "cases/js/tasks/backend/node/http/notes-api/task.yaml",
      ],
    };
    expect(
      bindTaskEvidence({
        item,
        mutations: [
          {
            kind: "move",
            from: "cases/js/tasks/frontend/react/forms/todo-form",
            to: "cases/js/frontend/todo-form",
          },
        ],
        editsLanded: true,
      }).settled,
    ).toBe(false);
    expect(
      bindTaskEvidence({
        item,
        mutations: [
          {
            kind: "move",
            from: "cases/js/tasks/backend/node/http/notes-api",
            to: "cases/js/backend/notes-api",
          },
        ],
        priorMutations: [
          {
            kind: "move",
            from: "cases/js/tasks/frontend/react/forms/todo-form",
            to: "cases/js/frontend/todo-form",
          },
          {
            kind: "move",
            from: "cases/js/tasks/frontend/react/state/task-filter",
            to: "cases/js/frontend/task-filter",
          },
        ],
        editsLanded: true,
      }),
    ).toMatchObject({
      settled: true,
      reasonCode: "task_evidence_writes",
    });
  });
});
