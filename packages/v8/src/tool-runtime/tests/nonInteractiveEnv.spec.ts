import { describe, expect, it } from "vitest";

import { buildNonInteractiveEnv } from "../adapters/nonInteractiveEnv";
import { NON_INTERACTIVE_COMMAND_ENV } from "../defaults";

describe("buildNonInteractiveEnv", () => {
  it("sets every non-interactive default", () => {
    const env = buildNonInteractiveEnv({ PATH: "/bin" });
    expect(env).toMatchObject({ ...NON_INTERACTIVE_COMMAND_ENV, PATH: "/bin" });
    expect(env.CI).toBe("1");
    expect(env.GIT_TERMINAL_PROMPT).toBe("0");
    expect(env.npm_config_yes).toBe("true");
  });

  it("strips leaked package-manager config from the parent", () => {
    const env = buildNonInteractiveEnv({
      PATH: "/bin",
      npm_config_recursive: "true",
      npm_config_filter: "@x/y",
      npm_config_yes: "false",
    });
    expect(env.npm_config_recursive).toBeUndefined();
    expect(env.npm_config_filter).toBeUndefined();
    expect(env.npm_config_yes).toBe("true");
  });

  it("lets the caller override a default", () => {
    expect(buildNonInteractiveEnv({ CI: "0" }).CI).toBe("0");
  });

  it("drops undefined values and handles a missing base", () => {
    expect(buildNonInteractiveEnv({ HOME: undefined }).HOME).toBeUndefined();
    expect(buildNonInteractiveEnv(undefined).CI).toBe("1");
  });
});
