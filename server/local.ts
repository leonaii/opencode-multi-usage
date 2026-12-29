// Adapted from Paseo's built-in opencode-go-usage-source plugin
// (plugins/opencode-go-usage-source/server/opencode.ts, Apache-2.0).
// Copyright (c) 2025-present Mohamed Boudra. Modifications Copyright 2026 leonai.
// See NOTICE and LICENSE-APACHE-2.0.
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { execCommand } from "@getpaseo/plugin/server";

const CONSOLE_SERVER = "https://opencode.ai/console";
const ORGANIZATION_ID = /^(?:org|wrk)_[A-Za-z0-9]+$/;
const VERSION = /^(?:opencode\s+)?v?(\d+)\./i;

export interface LocalDetectionDeps {
  env?: NodeJS.ProcessEnv;
  home?: string;
  now?: () => number;
  exec?: (
    command: string,
    args: string[],
    env: NodeJS.ProcessEnv,
  ) => Promise<{ stdout: string }>;
  readText?: (path: string) => Promise<string>;
}

type LocalCredential =
  | { kind: "key"; secret: string }
  | { kind: "console"; secret: string; expires: number };

const metadataSchema = z
  .object({ server: z.string().optional(), orgID: z.string().optional() })
  .optional();
const credentialSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("key"), key: z.string().min(1), metadata: metadataSchema }),
  z.object({
    type: z.literal("oauth"),
    access: z.string().min(1),
    expires: z.number(),
    metadata: metadataSchema,
  }),
]);
const exportSchema = z.array(
  z.object({ integrationID: z.string(), active: z.boolean(), value: z.unknown() }),
);
const fileSchema = z.object({
  "opencode-go": z.object({ type: z.literal("api"), key: z.string().min(1) }).optional(),
});

const defaultExec: NonNullable<LocalDetectionDeps["exec"]> = async (command, args, env) => {
  const { stdout } = await execCommand(command, args, {
    timeout: args[0] === "auth" ? 10_000 : 5_000,
    maxBuffer: 16 * 1024 * 1024,
    env: { ...env, NO_COLOR: "1" },
  });
  return { stdout };
};

/**
 * The single local OpenCode secret that Paseo's built-in OpenCode Go card displays, used only to
 * hide a duplicate manual Key from this plugin's cards. Never returns labels or writes secrets.
 * Paseo uses the auth.json Go key on OpenCode 1, and on OpenCode 2 prefers the `opencode` login,
 * falling back to `opencode-go` only when that login is expired, missing or unusable. An unreadable
 * or missing local OpenCode yields an empty list, so manual Keys still show.
 */
export async function readLocalOpenCodeSecrets(
  deps: LocalDetectionDeps = {},
): Promise<string[]> {
  try {
    const env = deps.env ?? process.env;
    const home = deps.home ?? homedir();
    const now = deps.now ?? Date.now;
    const dataHome = env.XDG_DATA_HOME || join(env.HOME || home, ".local", "share");
    const authFile = join(dataHome, "opencode", "auth.json");
    const readText = deps.readText ?? ((path: string) => readFile(path, "utf8"));
    const exec = deps.exec ?? defaultExec;

    const fileKey = async (): Promise<string | null> => {
      try {
        const parsed = fileSchema.parse(JSON.parse(await readText(authFile)));
        return parsed["opencode-go"]?.key ?? null;
      } catch {
        return null;
      }
    };

    let exported: z.infer<typeof exportSchema> | null = null;
    if ((await localStore(exec, env)) === "credentials") {
      try {
        const { stdout } = await exec("opencode", ["auth", "export", "--standalone"], env);
        exported = exportSchema.parse(JSON.parse(stdout));
      } catch {
        // OpenCode 2 could not list its logins, so the built-in card shows nothing to match.
        return [];
      }
    }
    if (!exported) {
      const key = await fileKey();
      return key ? [key] : [];
    }

    const active = (integrationID: string) =>
      exported.find((entry) => entry.integrationID === integrationID && entry.active);
    const opencodeEntry = active("opencode");
    const primary = opencodeEntry ? credentialSecret("opencode", opencodeEntry.value) : null;
    const goEntry = active("opencode-go");
    const goSecret = goEntry ? (credentialSecret("opencode-go", goEntry.value)?.secret ?? null) : null;
    const fallback = goSecret ?? (await fileKey());

    if (primary) {
      const expired =
        primary.kind === "console" && primary.expires > 0 && primary.expires <= now();
      if (!expired) return [primary.secret];
      // The built-in card may fall back to `opencode-go` here or keep showing the expired login
      // when that fallback is rejected. Hide nothing rather than risk hiding a Key shown nowhere.
      return fallback ? [] : [primary.secret];
    }
    return fallback ? [fallback] : [];
  } catch {
    return [];
  }
}

/** OpenCode 2 lists logins through its credential store; OpenCode 1 keeps only auth.json. */
async function localStore(
  exec: NonNullable<LocalDetectionDeps["exec"]>,
  env: NodeJS.ProcessEnv,
): Promise<"file" | "credentials"> {
  try {
    const { stdout } = await exec("opencode", ["--version"], env);
    const major = Number(VERSION.exec(stdout.trim())?.[1] ?? 1);
    return major >= 2 ? "credentials" : "file";
  } catch {
    // The daemon treats a missing or failing OpenCode as OpenCode 1 too.
    return "file";
  }
}

function credentialSecret(integrationID: string, value: unknown): LocalCredential | null {
  const parsed = credentialSchema.safeParse(value);
  if (!parsed.success) return null;
  const { data } = parsed;
  if (consoleServer(data.metadata?.server) !== CONSOLE_SERVER) return null;
  if (data.type === "key") return { kind: "key", secret: data.key };
  const orgID = data.metadata?.orgID;
  if (integrationID !== "opencode" || !orgID || !ORGANIZATION_ID.test(orgID)) return null;
  return { kind: "console", secret: data.access, expires: data.expires };
}

// OpenCode defaults a missing server to the Console and maps the retired host onto it.
function consoleServer(server: string | undefined): string {
  return (server ?? CONSOLE_SERVER).replace(
    /^https:\/\/console\.opencode\.ai(?=\/|$)/,
    CONSOLE_SERVER,
  );
}
