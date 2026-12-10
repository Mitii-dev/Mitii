import { describe, expect, it } from "vitest";

import { completeWithAbort } from "../../helpers/turn/CompleteWithAbort";

describe("completeWithAbort", () => {
  it("returns the model result when the run stays active", async () => {
    const abort = new AbortController();
    await expect(completeWithAbort(abort.signal, Promise.resolve("ok"))).resolves.toBe(
      "ok",
    );
  });

  it("rejects immediately when abort already fired", async () => {
    const abort = new AbortController();
    abort.abort();
    await expect(
      completeWithAbort(abort.signal, new Promise(() => undefined)),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("rejects when abort fires during the model call", async () => {
    const abort = new AbortController();
    const pending = completeWithAbort(
      abort.signal,
      new Promise(() => undefined),
    );
    abort.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });
});
