import { describe, expect, it } from "vitest";

import {
  completeWithAbort,
  isRunAbortError,
} from "../../helpers/turn/CompleteWithAbort";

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

  it("swallows a later provider abort after the run already cancelled", async () => {
    const abort = new AbortController();
    let rejectWork: ((error: Error) => void) | undefined;
    const pending = completeWithAbort(
      abort.signal,
      new Promise((_, reject) => {
        rejectWork = reject;
      }),
    );
    abort.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    const later = new Error("provider aborted");
    later.name = "AbortError";
    rejectWork?.(later);
    await Promise.resolve();
  });

  it("recognizes abort errors used to cancel a live run", () => {
    const aborted = new Error("aborted");
    aborted.name = "AbortError";
    expect(isRunAbortError(aborted)).toBe(true);
    expect(isRunAbortError(new Error("boom"))).toBe(false);
  });
});
