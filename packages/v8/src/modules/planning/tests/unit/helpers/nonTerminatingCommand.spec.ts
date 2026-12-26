import { describe, expect, it } from "vitest";

import { isNonTerminatingCommand } from "../../../helpers/nonTerminatingCommand";
import { filterPlanVerificationCommands } from "../../../helpers/filterPlanVerificationCommands";
import { cleanVerificationCommands } from "../../../helpers/cleanVerificationCommands";

describe("isNonTerminatingCommand", () => {
  it.each([
    "pnpm dev",
    "npm start",
    "npm run serve",
    "pnpm allure:open",
    "yarn test:watch",
    "npx vitest --watch",
    "npx allure open reports",
    "next dev",
    "vite preview",
  ])("flags %s", (command) => {
    expect(isNonTerminatingCommand(command)).toBe(true);
  });

  it.each([
    "pnpm test",
    "npm run test:profile -- --list",
    "pnpm desktop:test",
    "npx tsc --noEmit",
    "npm run openapi:gen",
    "node scripts/run.js",
    "",
  ])("keeps %s", (command) => {
    expect(isNonTerminatingCommand(command)).toBe(false);
  });
});

describe("plan verify filters", () => {
  it("drop commands that never exit from the verify matrix", () => {
    const commands = ["pnpm test", "pnpm allure:open", "pnpm dev", "npm run profile:list"];
    expect(filterPlanVerificationCommands(commands)).toEqual([
      "pnpm test",
      "npm run profile:list",
    ]);
    expect(cleanVerificationCommands(commands)).toEqual([
      "pnpm test",
      "npm run profile:list",
    ]);
  });
});
