import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * One ServiceNow instance the server may talk to.
 * Profiles live OUTSIDE the repo, in ~/.basel-agile-framework/instances.json
 * (or the path in BAF_CONFIG), so credentials never get committed.
 */
export interface InstanceProfile {
  name: string;               // e.g. "pdi", "hrsd-dev"
  url: string;                // e.g. https://dev12345.service-now.com
  auth: "basic" | "oauth";
  username?: string;
  /** Name of an environment variable that holds the password (never the password itself). */
  passwordEnv?: string;
  clientId?: string;
  /** Name of an environment variable that holds the OAuth client secret. */
  clientSecretEnv?: string;
  /** Writes are refused unless this is true. */
  allowWrite?: boolean;
  /** Tables that may be written. Defaults to DEFAULT_WRITE_TABLES. */
  writeTables?: string[];
  /** Whether ATF tests may be run on this instance through the CI/CD API. */
  allowAtfRun?: boolean;
}

export interface Config {
  defaultInstance?: string;
  instances: InstanceProfile[];
}

/** Only the tables needed for stories and ATF. Anything else is refused. */
export const DEFAULT_WRITE_TABLES = [
  "rm_epic",
  "rm_story",
  "sys_atf_test",
  "sys_atf_step",
  "sys_variable_value",
  "sys_atf_test_suite",
  "sys_atf_test_suite_test",
];

/**
 * Hosts that are ALWAYS refused, whatever the config says.
 * Production must never be reached by this tool: use the script generators instead.
 */
export const BLOCKED_HOSTS = ["esm.hrsd.gov.sa"];

/**
 * Shared HRSD instances that are always READ-ONLY for this tool, whatever the config says:
 * Claude may read them, but creates stories/ATF only through background scripts the user runs.
 */
export const READ_ONLY_HOSTS = ["esmuat.service-now.com", "esmdev.service-now.com"];

export function isReadOnlyHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return READ_ONLY_HOSTS.includes(host);
  } catch {
    return true;
  }
}

export function configPath(): string {
  return process.env.BAF_CONFIG || join(homedir(), ".basel-agile-framework", "instances.json");
}

export function loadConfig(): Config {
  const p = configPath();
  if (!existsSync(p)) return { instances: [] };
  const cfg = JSON.parse(readFileSync(p, "utf8")) as Config;
  cfg.instances = (cfg.instances || []).filter((i) => {
    if (isBlockedHost(i.url)) {
      console.error(`[baf] Refusing profile "${i.name}": ${i.url} is a blocked production host.`);
      return false;
    }
    return true;
  });
  for (const i of cfg.instances) {
    if (isReadOnlyHost(i.url) && (i.allowWrite || i.allowAtfRun)) {
      console.error(`[baf] "${i.name}" (${i.url}) is a shared instance: forcing read-only. Use the generate_*_script tools.`);
      i.allowWrite = false;
      i.allowAtfRun = false;
    }
  }
  return cfg;
}

export function isBlockedHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return BLOCKED_HOSTS.some((b) => host === b || host.endsWith("." + b));
  } catch {
    return true;
  }
}

export function getInstance(cfg: Config, name?: string): InstanceProfile {
  const wanted = name || cfg.defaultInstance;
  if (!cfg.instances.length) {
    throw new Error(
      `No ServiceNow instance is connected, so this tool can't run. ` +
        `You can still work in script mode: generate_stories_script and generate_atf_script give you background scripts to run yourself (no connection needed). ` +
        `To connect an instance, run setup.cmd from the repo (or create ${configPath()} from instances.example.json).`
    );
  }
  const inst = wanted ? cfg.instances.find((i) => i.name === wanted) : cfg.instances[0];
  if (!inst) {
    throw new Error(
      `Unknown instance "${wanted}". Configured: ${cfg.instances.map((i) => i.name).join(", ")}`
    );
  }
  return inst;
}

export function assertCanWrite(inst: InstanceProfile, table: string): void {
  if (!inst.allowWrite) {
    throw new Error(
      `Instance "${inst.name}" is read-only (allowWrite is false). ` +
        `Use the generate_*_script tools to get a background script instead.`
    );
  }
  const allowed = inst.writeTables?.length ? inst.writeTables : DEFAULT_WRITE_TABLES;
  if (!allowed.includes(table)) {
    throw new Error(`Writing to "${table}" is not allowed on "${inst.name}". Allowed: ${allowed.join(", ")}`);
  }
}
