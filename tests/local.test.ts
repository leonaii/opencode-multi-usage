import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readLocalOpenCodeSecrets, type LocalDetectionDeps } from "../server/local.js";

const server = "https://opencode.ai/console";

function execMock(
  version: string | Error,
  exportOutput: unknown | Error,
  calls: string[][] = [],
): NonNullable<LocalDetectionDeps["exec"]> {
  return async (_command, args) => {
    calls.push(args);
    if (args[0] === "--version") {
      if (version instanceof Error) throw version;
      return { stdout: version };
    }
    if (args[0] === "auth") {
      if (exportOutput instanceof Error) throw exportOutput;
      return { stdout: JSON.stringify(exportOutput) };
    }
    throw new Error(`unexpected command ${args.join(" ")}`);
  };
}

function fileReader(key: string, paths: string[] = []): NonNullable<LocalDetectionDeps["readText"]> {
  return async (path) => {
    paths.push(path);
    return JSON.stringify({ "opencode-go": { type: "api", key } });
  };
}

describe("readLocalOpenCodeSecrets", () => {
  it("returns only the opencode login the built-in card shows when both logins exist", async () => {
    const authPaths: string[] = [];
    const calls: string[][] = [];
    const secrets = await readLocalOpenCodeSecrets({
      env: { XDG_DATA_HOME: "/data" },
      home: "/home/user",
      readText: fileReader("file-fallback", authPaths),
      exec: execMock(
        "opencode 2.1.0",
        [
          {
            integrationID: "opencode",
            active: true,
            value: { type: "oauth", access: "console-access", expires: 0, metadata: { orgID: "org_abc" } },
          },
          {
            integrationID: "opencode-go",
            active: true,
            value: { type: "key", key: "active-go-key", metadata: { server } },
          },
          {
            integrationID: "opencode-go",
            active: false,
            value: { type: "key", key: "inactive-key", metadata: { server } },
          },
          {
            integrationID: "opencode",
            active: true,
            value: { type: "key", key: "other-server-key", metadata: { server: "https://other.example" } },
          },
        ],
        calls,
      ),
    });

    expect(secrets).toEqual(["console-access"]);
    expect(authPaths).toEqual([]);
    expect(calls).toEqual([["--version"], ["auth", "export", "--standalone"]]);
    expect(secrets).not.toContain("active-go-key");
    expect(secrets).not.toContain("inactive-key");
    expect(secrets).not.toContain("other-server-key");
    expect(secrets).not.toContain("file-fallback");
  });

  it("falls back to the opencode-go login when OpenCode 2 has no opencode login", async () => {
    const secrets = await readLocalOpenCodeSecrets({
      env: { XDG_DATA_HOME: "/data" },
      readText: fileReader("file-fallback"),
      exec: execMock("opencode 2.4.0", [
        {
          integrationID: "opencode-go",
          active: true,
          value: { type: "key", key: "active-go-key", metadata: { server } },
        },
      ]),
    });
    expect(secrets).toEqual(["active-go-key"]);
  });

  it("uses the opencode key credential when that is the primary login", async () => {
    const secrets = await readLocalOpenCodeSecrets({
      env: { XDG_DATA_HOME: "/data" },
      readText: fileReader("file-fallback"),
      exec: execMock("opencode 2.4.0", [
        {
          integrationID: "opencode",
          active: true,
          value: { type: "key", key: "primary-key", metadata: { server } },
        },
        {
          integrationID: "opencode-go",
          active: true,
          value: { type: "key", key: "active-go-key", metadata: { server } },
        },
      ]),
    });
    expect(secrets).toEqual(["primary-key"]);
  });

  it("returns no secret when the primary login is expired and a fallback exists", async () => {
    const secrets = await readLocalOpenCodeSecrets({
      env: { XDG_DATA_HOME: "/data" },
      now: () => 2_000,
      readText: fileReader("file-fallback"),
      exec: execMock("opencode 2.4.0", [
        {
          integrationID: "opencode",
          active: true,
          value: { type: "oauth", access: "expired-access", expires: 1_000, metadata: { orgID: "org_abc" } },
        },
        {
          integrationID: "opencode-go",
          active: true,
          value: { type: "key", key: "active-go-key", metadata: { server } },
        },
      ]),
    });
    expect(secrets).toEqual([]);
  });

  it("uses the auth.json Go key on OpenCode 1 without running export", async () => {
    const calls: string[][] = [];
    const secrets = await readLocalOpenCodeSecrets({
      env: { XDG_DATA_HOME: "/data" },
      readText: fileReader("v1-key"),
      exec: execMock("opencode 1.14.2", "should not be exported", calls),
    });
    expect(secrets).toEqual(["v1-key"]);
    expect(calls).toEqual([["--version"]]);
  });

  it("uses auth.json when OpenCode 2 has no active opencode-go credential", async () => {
    const secrets = await readLocalOpenCodeSecrets({
      env: { XDG_DATA_HOME: "/data" },
      readText: fileReader("file-key"),
      exec: execMock("opencode 2.4.0", []),
    });
    expect(secrets).toEqual(["file-key"]);
  });

  it("hides nothing when OpenCode 2 cannot list its logins", async () => {
    const secrets = await readLocalOpenCodeSecrets({
      env: { XDG_DATA_HOME: "/data" },
      readText: fileReader("file-key"),
      exec: execMock("opencode 2.4.0", new Error("export failed")),
    });
    expect(secrets).toEqual([]);
  });

  it("uses the home directory default when XDG_DATA_HOME is absent", async () => {
    const paths: string[] = [];
    const secrets = await readLocalOpenCodeSecrets({
      env: { HOME: "/Users/example" },
      readText: fileReader("mac-key", paths),
      exec: execMock("opencode 1.0.0", "should not be exported"),
    });
    expect(secrets).toEqual(["mac-key"]);
    expect(paths[0]).toBe(join("/Users/example", ".local", "share", "opencode", "auth.json"));
  });

  it("returns no local secrets on unreadable or missing storage", async () => {
    const secrets = await readLocalOpenCodeSecrets({
      exec: execMock(new Error("missing"), new Error("missing")),
      readText: async () => {
        throw new Error("missing");
      },
    });
    expect(secrets).toEqual([]);
  });
});
