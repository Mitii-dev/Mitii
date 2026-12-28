import { describe, expect, it } from "vitest";

import { directory, file } from "../index";
import { hunkBracketChange } from "../internal/mutation/rejectedPatch";
import {
  WORKSPACE,
  createRuntime,
  createWriteGrant,
} from "./fixtures/mutationRuntime";

const BEFORE = "export function f() {\n  return 1;\n}\n\nexport const g = 2;\n";

describe("rejected patch detail", () => {
  it("names the rejected patch, its line, and the bracket change of its own hunk", async () => {
    const { runtime } = createRuntime(directory({ src: directory({ "bal.ts": file(BEFORE) }) }));
    const result = await runtime.execute({
      schemaVersion: 1,
      callId: "rp1",
      toolName: "apply_patch",
      arguments: {
        patches: [
          { path: "src/bal.ts", oldText: "export const g = 2;", newText: "export const g = 3;" },
          { path: "src/bal.ts", oldText: "  return 1;\n}\n", newText: "  return 1;\n" },
        ],
      },
      grant: createWriteGrant({ approvalMode: "never" }),
      workspaceRoot: WORKSPACE,
    });

    expect(result.status).toBe("rejected");
    expect(result.reasonCode).toBe("patch_syntax_invalid");
    const message = result.warnings[0] ?? "";
    expect(message).toContain("[patch 2 of 2, line 2]");
    expect(message).toContain('1 unclosed "{" (or dropped "}")');
    const output = result.output as Record<string, unknown>;
    expect(Object.keys(output)[0]).toBe("rejectedPatch");
    expect(output.rejectedPatch).toEqual({
      index: 2,
      of: 2,
      path: "src/bal.ts",
      line: 2,
      oldTextHead: "  return 1;\n}\n",
      newTextHead: "  return 1;\n",
    });
    expect(output.currentContent).toContain("export const g = 3;");
  });

  it("names the patch for non-syntax rejections without a bracket note", async () => {
    const { runtime } = createRuntime();
    const result = await runtime.execute({
      schemaVersion: 1,
      callId: "rp2",
      toolName: "apply_patch",
      arguments: {
        patches: [{ path: "src/a.ts", oldText: "const missing = 0;\n", newText: "const missing = 1;\n" }],
      },
      grant: createWriteGrant({ approvalMode: "never" }),
      workspaceRoot: WORKSPACE,
    });
    expect(result.reasonCode).toBe("old_text_not_found");
    expect(result.warnings[0]).not.toContain("unclosed");
    expect((result.output as { rejectedPatch?: { index: number } }).rejectedPatch?.index).toBe(1);
  });

  it("describes each bracket kind the hunk changes, and nothing for a balanced hunk", () => {
    expect(hunkBracketChange({ oldText: "f(a);", newText: "f(a;" })).toBe(
      'This hunk\'s newText, compared with its oldText, has 1 unclosed "(" (or dropped ")").',
    );
    expect(hunkBracketChange({ oldText: "[1]", newText: "[1]]}" })).toContain(
      '1 extra "}" (or dropped "{") and 1 extra "]" (or dropped "[")',
    );
    expect(hunkBracketChange({ oldText: "a()", newText: "b({})" })).toBeUndefined();
    expect(hunkBracketChange({ oldText: "x", newText: 'const s = "{";' })).toBeUndefined();
  });
});
