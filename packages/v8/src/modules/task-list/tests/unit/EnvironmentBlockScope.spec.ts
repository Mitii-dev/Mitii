import { describe, expect, it } from "vitest";

import {
  commandProgramKey,
  environmentBlockScope,
  isEnvironmentLimitedRow,
  taskItemSchema,
  type TaskItem,
  type TaskList,
} from "../../index";

function verifyRow(id: string, verify: string, extra: Partial<TaskItem> = {}): TaskItem {
  return {
    id,
    title: `Run ${verify}`,
    status: "pending",
    settleOn: "verify",
    verify,
    phaseId: "verify",
    ...extra,
  };
}

function desk(items: TaskItem[]): TaskList {
  return { schemaVersion: 1, source: "plan", purpose: "execution", items };
}

describe("commandProgramKey", () => {
  it.each([
    ["npm run test:profile -- smoke desktop", "npm run test:profile"],
    ["npm test", "npm run test"],
    ["pnpm run cross:test --headless", "pnpm run cross:test"],
    ["npx wdio run wdio.conf.ts", "npx wdio"],
    ["pnpm dlx playwright test", "pnpm dlx playwright"],
    ["cargo test --workspace", "cargo test"],
    ["pytest -q", "pytest"],
  ])("%s → %s", (line, key) => {
    expect(commandProgramKey(line)).toBe(key);
  });
});

describe("environmentBlockScope", () => {
  it("returns pending Verify rows in the same phase that need the same script", () => {
    const list = desk([
      verifyRow("v1", "npm run test:profile -- smoke desktop", { status: "active" }),
      verifyRow("v2", "npm run test:profile -- regression desktop"),
      verifyRow("v3", "npx tsc --noEmit"),
    ]);
    expect(
      environmentBlockScope({
        taskList: list,
        refusedTaskId: "v1",
        command: "npm run test:profile -- smoke desktop",
      }),
    ).toEqual(["v2"]);
  });

  it("matches an exact or prefix command either way", () => {
    const list = desk([
      verifyRow("v1", "pytest tests/e2e", { status: "active" }),
      verifyRow("v2", "pytest tests/e2e -k login"),
    ]);
    expect(
      environmentBlockScope({ taskList: list, refusedTaskId: "v1", command: "pytest tests/e2e" }),
    ).toEqual(["v2"]);
  });

  it("uses the caller's runtime match for different scripts on one live suite", () => {
    const list = desk([
      verifyRow("v1", "npx wdio run wdio.desktop.conf.ts", { status: "active" }),
      verifyRow("v2", "npx playwright test"),
      verifyRow("v3", "npm run lint"),
    ]);
    expect(
      environmentBlockScope({
        taskList: list,
        refusedTaskId: "v1",
        command: "npx wdio run wdio.desktop.conf.ts",
        sameRuntime: (verify) => verify.includes("playwright"),
      }),
    ).toEqual(["v2"]);
  });

  it("leaves other phases, finished rows, and non-Verify rows alone", () => {
    const list = desk([
      verifyRow("v1", "npm run e2e", { status: "active" }),
      verifyRow("v2", "npm run e2e", { phaseId: "later" }),
      verifyRow("v3", "npm run e2e", { status: "done" }),
      { id: "w1", title: "Edit config", status: "pending", settleOn: "writes", phaseId: "verify" },
    ]);
    expect(
      environmentBlockScope({ taskList: list, refusedTaskId: "v1", command: "npm run e2e" }),
    ).toEqual([]);
  });

  it("returns nothing for an unknown refused row", () => {
    expect(
      environmentBlockScope({
        taskList: desk([verifyRow("v1", "npm test")]),
        refusedTaskId: "missing",
        command: "npm test",
      }),
    ).toEqual([]);
  });
});

describe("blockedBy contract", () => {
  it("accepts environment and rejects unknown reasons", () => {
    const row = verifyRow("v1", "npm test", { status: "blocked", blockedBy: "environment" });
    expect(taskItemSchema.parse(row).blockedBy).toBe("environment");
    expect(taskItemSchema.safeParse({ ...row, blockedBy: "user" }).success).toBe(false);
  });

  it("isEnvironmentLimitedRow needs both blocked status and the environment reason", () => {
    expect(isEnvironmentLimitedRow({ status: "blocked", blockedBy: "environment" })).toBe(true);
    expect(isEnvironmentLimitedRow({ status: "blocked" })).toBe(false);
    expect(isEnvironmentLimitedRow({ status: "pending", blockedBy: "environment" })).toBe(false);
  });
});
