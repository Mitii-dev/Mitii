import { describe, expect, it } from "vitest";

import { summarizeDiscoveryToolArgs } from "../../../helpers/plan-discovery/ExecuteDiscoveryTool";

const call = (name: string, args: Record<string, unknown>) =>
  ({ id: "c", name, arguments: JSON.stringify(args) }) as never;

describe("summarizeDiscoveryToolArgs", () => {
  it("tells apart searches with different queries under the same path", () => {
    const first = summarizeDiscoveryToolArgs(
      call("search_files", { query: "createInvoice", path: "src" }),
    );
    const second = summarizeDiscoveryToolArgs(
      call("search_files", { query: "taxRate", path: "src" }),
    );
    expect(first).not.toBe(second);
    expect(first).toContain('query="createInvoice"');
    expect(first).toContain("path=src");
  });

  it("matches identical calls exactly", () => {
    const args = { query: "createInvoice", path: "src" };
    expect(summarizeDiscoveryToolArgs(call("search_files", args))).toBe(
      summarizeDiscoveryToolArgs(call("search_files", { ...args })),
    );
  });

  it("names the paths of a multi-file read and the line range of a read", () => {
    expect(
      summarizeDiscoveryToolArgs(call("read_many_files", { paths: ["a.ts", "b.ts"] })),
    ).not.toBe(
      summarizeDiscoveryToolArgs(call("read_many_files", { paths: ["c.ts", "d.ts"] })),
    );
    expect(
      summarizeDiscoveryToolArgs(call("read_file", { path: "a.ts", startLine: 1, endLine: 40 })),
    ).not.toBe(
      summarizeDiscoveryToolArgs(call("read_file", { path: "a.ts", startLine: 41, endLine: 80 })),
    );
  });

  it("falls back to the path, then the tool name, for tools without a formatter", () => {
    expect(summarizeDiscoveryToolArgs(call("custom_probe", { path: "pkg/x" }))).toBe(
      "custom_probe pkg/x",
    );
    expect(summarizeDiscoveryToolArgs(call("custom_probe", {}))).toBe("custom_probe");
    expect(
      summarizeDiscoveryToolArgs({ id: "c", name: "read_file", arguments: "{bad" } as never),
    ).toBe("read_file");
  });
});
