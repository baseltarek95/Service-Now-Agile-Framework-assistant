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

function askHidden(q) {
  return new Promise((res) => {
    const out = process.stdout;
    out.write(q);
    const stdin = process.stdin;
    let value = "";
    const onData = (buf) => {
      for (const ch of buf.toString("utf8")) {
        if (ch === "\r" || ch === "\n") {
          stdin.removeListener("data", onData);
          if (stdin.isTTY) stdin.setRawMode(false);
          out.write("\n");
          rl.resume();
          return res(value);
        } else if (ch === "\u0003") {
          process.exit(1);
        } else if (ch === "\u007f" || ch === "\b") {
          value = value.slice(0, -1);
        } else {
          value += ch;
        }
      }
    };
    rl.pause();
    if (stdin.isTTY) stdin.setRawMode(true);
    stdin.resume();
    stdin.on("data", onData);
  });
}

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
  say("   Skip it to use SCRIPT MODE: Claude writes stories and ATF tests as background scripts");
  say("   that you paste into System Definition > Scripts - Background. Best for UAT. No password needed.");
  const connect = (await ask("   Connect a PDI or dev instance now? (y/N): ")).toLowerCase().startsWith("y");

  if (connect) {
    const name = (await ask("   Short name for it [pdi]: ")) || "pdi";
    let url = await ask("   Instance URL (e.g. https://dev12345.service-now.com): ");
    if (!/^https?:\/\//.test(url)) url = "https://" + url;
    if (/esm\.hrsd\.gov\.sa/i.test(url)) throw new Error("Production is blocked. Use script mode for it.");
    const user = (await ask("   Username [admin]: ")) || "admin";
    const pw = await askHidden("   Password (hidden): ");
    const write = !(await ask("   Allow creating stories and ATF tests there? (Y/n): ")).toLowerCase().startsWith("n");
    const envName = `BAF_${name.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_PASSWORD`;

    // Save profile (no password in the file)
    const dir = join(homedir(), ".basel-agile-framework");
    const instPath = join(dir, "instances.json");
    mkdirSync(dir, { recursive: true });
    const inst = readJson(instPath, { instances: [] });
    backup(instPath);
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
    else {
      say(`   Login test: ${status || "could not reach the instance"}`);
      if (status === 401) {
        say("   → Check the password. On newer instances also give the user the role snc_basic_auth_api_access");
        say("     (password logins over the API are blocked otherwise). Details: docs/SETUP.md");
      }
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
