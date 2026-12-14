#!/usr/bin/env node
/**
 * One-time setup for the ServiceNow Agile Framework Assistant.
 *  1. Registers the MCP server in Claude Desktop (backs up the config first).
 *  2. Optionally connects a PDI / dev instance (URL, user, password).
 *     Skip this to use "script mode": Claude gives you background scripts to run yourself (best for UAT).
 * Run: double-click setup.cmd (Windows) or `node scripts/setup.mjs`.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { homedir, platform } from "node:os";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import readline from "node:readline";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const bundle = join(repo, "bundle", "server.mjs");
const isWin = platform() === "win32";
const SERVER = "basel-agile-framework";

const say = (s = "") => console.log(s);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((r) => rl.question(q, (a) => r(a.trim())));

/** Asks for a secret without echoing it (works in Windows cmd, PowerShell and terminals). */
function askHidden(q) {
  return new Promise((res) => {
    const original = rl._writeToOutput;
    let prompted = false;
    rl._writeToOutput = function (str) {
      if (!prompted) {
        prompted = true;
        return original.call(rl, str); // the question itself
      }
      if (str.includes("\n") || str.includes("\r")) return original.call(rl, "\n");
      // swallow every echoed character
    };
    rl.question(q, (a) => {
      rl._writeToOutput = original;
      res(a);
    });
  });
}

/** Suggests a short name from the URL: devNNNN → pdi, esmuat → uat, esmdev → dev. */
function suggestName(url) {
  const host = (() => { try { return new URL(url).hostname.toLowerCase(); } catch { return ""; } })();
  const sub = host.split(".")[0] || "pdi";
  if (/^dev\d+$/.test(sub)) return "pdi";
  const m = sub.match(/(uat|dev|test|qa|sit|stg|staging)$/);
  return m ? m[1] : sub.replace(/[^a-z0-9]/g, "") || "instance";
}

/** Shared / client instances where setup never allows writes: Claude gives scripts instead. */
const READ_ONLY_HOSTS = [/^esmuat\./i, /^esmdev\./i, /\.hrsd\.gov\.sa$/i, /uat/i];

function desktopConfigPath() {
  if (isWin) return join(process.env.APPDATA || join(homedir(), "AppData", "Roaming"), "Claude", "claude_desktop_config.json");
  if (platform() === "darwin") return join(homedir(), "Library", "Application Support", "Claude", "claude_desktop_config.json");
  return join(homedir(), ".config", "Claude", "claude_desktop_config.json");
}

function readJson(path, fallback) {
  if (!existsSync(path)) return fallback;
  const raw = readFileSync(path, "utf8").replace(/^\uFEFF/, "");
  try {
    return JSON.parse(raw);
  } catch (e) {
    throw new Error(`${path} is not valid JSON (${e.message}). Fix it or rename it, then run setup again.`);
  }
}

function backup(path) {
  if (!existsSync(path)) return;
  const b = `${path}.backup-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  copyFileSync(path, b);
  say(`  Backup: ${b}`);
}

async function testLogin(url, user, pw) {
  try {
    const r = await fetch(url.replace(/\/+$/, "") + "/api/now/table/sys_user?sysparm_limit=1&sysparm_fields=user_name", {
      headers: { Authorization: "Basic " + Buffer.from(`${user}:${pw}`).toString("base64"), Accept: "application/json" },
    });
    return r.status;
  } catch {
    return 0;
  }
}

async function main() {
  say("ServiceNow Agile Framework Assistant — setup");
  say("============================================");
  if (!existsSync(bundle)) throw new Error(`Can't find ${bundle}. Run this from the downloaded repo folder.`);

  // 1. Register in Claude Desktop
  const cfgPath = desktopConfigPath();
  say(`\n1) Registering the plugin in Claude Desktop\n  Config: ${cfgPath}`);
  const cfg = readJson(cfgPath, {});
  backup(cfgPath);
  cfg.mcpServers = cfg.mcpServers || {};
  const prev = cfg.mcpServers[SERVER] || {};
  cfg.mcpServers[SERVER] = { ...prev, command: process.execPath, args: [bundle] };

  // 2. Optional connection
  say("\n2) Connect a ServiceNow instance? (optional)");
  say("   Press Enter to skip and use SCRIPT MODE: Claude writes stories and ATF tests as background");
  say("   scripts that you paste into System Definition > Scripts - Background. Best for DEV/UAT. No password.");
  const connect = (await ask("   Connect a ServiceNow instance (PDI, DEV, UAT)? (y/N): ")).toLowerCase().startsWith("y");

  if (connect) {
    let url = await ask("   Instance URL (e.g. dev12345.service-now.com, esmuat.service-now.com): ");
    if (!url) throw new Error("No URL given. Run setup again.");
    if (!/^https?:\/\//.test(url)) url = "https://" + url;
    if (/esm\.hrsd\.gov\.sa/i.test(url)) throw new Error("Production is blocked. Use script mode for it.");
    const host = new URL(url).hostname;
    const readOnly = READ_ONLY_HOSTS.some((r) => r.test(host));
    const suggested = suggestName(url);
    const name = (await ask(`   Short name for it [${suggested}]: `)) || suggested;
    if (readOnly) {
      say("   This is a shared instance (DEV/UAT): it will be READ-ONLY. Claude reads it to write accurate");
      say("   stories and tests, and gives you background scripts to create them.");
      say("   Use a local integration user (Web service access only) — SSO accounts can't log in over the API.");
    }
    const user = (await ask("   Username [admin]: ")) || "admin";
    const pw = await askHidden("   Password (not shown while typing): ");
    const write = readOnly ? false : !(await ask("   Allow creating stories and ATF tests there? (Y/n): ")).toLowerCase().startsWith("n");
    const envName = `BAF_${name.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_PASSWORD`;

    // Save profile (no password in the file)
    const dir = join(homedir(), ".basel-agile-framework");
    const instPath = join(dir, "instances.json");
    mkdirSync(dir, { recursive: true });
    const inst = readJson(instPath, { instances: [] });
    backup(instPath);
    const existing = (inst.instances || []).find((i) => i.name === name);
    if (existing && existing.url !== url) {
      const ok = (await ask(`   A profile "${name}" already exists for ${existing.url}. Replace it? (y/N): `)).toLowerCase().startsWith("y");
      if (!ok) throw new Error(`Kept the existing "${name}" profile. Run setup again and choose another short name.`);
    }
    inst.instances = (inst.instances || []).filter((i) => i.name !== name);
    inst.instances.push({ name, url, auth: "basic", username: user, passwordEnv: envName, allowWrite: write, allowAtfRun: write });
    inst.defaultInstance = inst.defaultInstance || name;
    writeFileSync(instPath, JSON.stringify(inst, null, 2));
    say(`   Saved profile "${name}" to ${instPath}`);

    // Save password
    if (isWin) {
      execFileSync("setx", [envName, pw], { stdio: "ignore" });
      say(`   Saved the password in your Windows user variable ${envName}.`);
      if (cfg.mcpServers[SERVER].env) delete cfg.mcpServers[SERVER].env[envName];
    } else {
      cfg.mcpServers[SERVER].env = { ...(cfg.mcpServers[SERVER].env || {}), [envName]: pw };
      say(`   Saved the password in the Claude Desktop config (env ${envName}).`);
    }

    const status = await testLogin(url, user, pw);
    if (status === 200) say("   Login test: OK ✔");
    else if (status === 401) {
      say("   Login test: 401 (login refused)");
      say("   → Check the user and password. SSO accounts can't log in over the API: use a local integration user.");
      say("   → On newer instances the user also needs the role snc_basic_auth_api_access. Details: docs/SETUP.md");
    } else if (status === 0) {
      say("   Login test: could not reach the instance from this computer.");
      say("   → A corporate proxy/VPN may block it (Node.js doesn't use the Windows proxy). Script mode still works.");
    } else {
      say(`   Login test: HTTP ${status}. Details: docs/SETUP.md`);
    }
  }

  mkdirSync(dirname(cfgPath), { recursive: true });
  writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  say(`\n✔ Plugin registered.`);
  say("\nNext:");
  say("  1. Fully quit Claude Desktop (tray icon → Quit) and open it again.");
  say('  2. In a new chat, try:  "List my ServiceNow instances"');
  say('     or:  "Turn C:\\path\\to\\BRD.docx into stories and give me the background script for UAT"');
  rl.close();
}

main().catch((e) => {
  console.error("\n✖ " + (e instanceof Error ? e.message : e));
  rl.close();
  process.exitCode = 1;
});
