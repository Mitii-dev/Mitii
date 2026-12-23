import { describe, expect, it } from "vitest";

import {
  detectInputPrompt,
  PROMPT_TAIL_CHARS,
  promptTailOf,
} from "../adapters/detectInputPrompt";

describe("detectInputPrompt", () => {
  it.each([
    "Continue? (y/N) ",
    "Overwrite existing files? [Y/n]",
    "Proceed (yes/no)",
    "Need to install the following packages:\nOk to proceed? (y) ",
    "Case id: ",
    "Password:",
    "Enter your token: ",
    "Press Enter to continue",
    "? Pick a template › ",
    "\u001b[36m?\u001b[39m Project name: ",
    "Downloading 10%\rWhich framework? ",
  ])("treats %j as a prompt", (tail) => {
    expect(detectInputPrompt(tail)).toBe(true);
  });

  it.each([
    "",
    "Building...\n",
    "Done in 2.1s\n",
    "Is this a question?\n",
    "running tests",
    "src/a.ts:12:4",
    "   \n",
  ])("does not treat %j as a prompt", (tail) => {
    expect(detectInputPrompt(tail)).toBe(false);
  });

  it("keeps only the end of long output as the prompt tail", () => {
    const tail = promptTailOf(`${"x".repeat(2_000)}Continue? `);
    expect(tail.length).toBeLessThanOrEqual(PROMPT_TAIL_CHARS);
    expect(tail.endsWith("Continue?")).toBe(true);
  });
});
