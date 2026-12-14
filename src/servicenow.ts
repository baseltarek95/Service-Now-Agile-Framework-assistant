import { InstanceProfile, assertCanWrite, isBlockedHost } from "./config.js";

type Json = Record<string, any>;

/** Minimal ServiceNow REST client (Table API + CI/CD API). */
export class ServiceNowClient {
  private token?: { value: string; expires: number };

  constructor(public readonly inst: InstanceProfile) {
    if (isBlockedHost(inst.url)) throw new Error(`${inst.url} is a blocked production host.`);
  }

  private base(): string {
    return this.inst.url.replace(/\/+$/, "");
  }

  private secret(envName?: string, what = "password"): string {
    if (!envName) throw new Error(`Instance "${this.inst.name}" has no ${what} environment variable configured.`);
    const v = process.env[envName];
    if (!v) throw new Error(`Environment variable ${envName} (${what} for "${this.inst.name}") is not set.`);
    return v;
  }

  private async authHeader(): Promise<string> {
    if (this.inst.auth === "basic") {
      const user = this.inst.username;
      if (!user) throw new Error(`Instance "${this.inst.name}" has no username.`);
      const pw = this.secret(this.inst.passwordEnv);
      return "Basic " + Buffer.from(`${user}:${pw}`).toString("base64");
    }
    // OAuth password grant
    if (this.token && this.token.expires > Date.now() + 30_000) return "Bearer " + this.token.value;
    const body = new URLSearchParams({
      grant_type: "password",
      client_id: this.inst.clientId || "",
      client_secret: this.secret(this.inst.clientSecretEnv, "client secret"),
      username: this.inst.username || "",
      password: this.secret(this.inst.passwordEnv),
    });
    const r = await fetch(this.base() + "/oauth_token.do", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!r.ok) throw new Error(`OAuth token request failed: ${r.status} ${await r.text()}`);
    const j = (await r.json()) as Json;
    this.token = { value: j.access_token, expires: Date.now() + (j.expires_in || 1800) * 1000 };
    return "Bearer " + this.token.value;
  }

  async request(method: string, path: string, body?: unknown): Promise<Json> {
    const r = await fetch(this.base() + path, {
      method,
      headers: {
        Authorization: await this.authHeader(),
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await r.text();
    let j: Json = {};
    try {
      j = text ? JSON.parse(text) : {};
    } catch {
      j = { raw: text.slice(0, 500) };
    }
    if (!r.ok) {
      const msg = j?.error?.message || j?.error?.detail || text.slice(0, 300);
      throw new Error(`${method} ${path} → ${r.status}: ${msg}`);
    }
    return j;
  }

  // ---------- Table API ----------

  async query(table: string, query = "", fields?: string[], limit = 20, displayValue = true): Promise<Json[]> {
    const p = new URLSearchParams({
      sysparm_query: query,
      sysparm_limit: String(Math.min(Math.max(limit, 1), 500)),
      sysparm_display_value: displayValue ? "all" : "false",
      sysparm_exclude_reference_link: "true",
    });
    if (fields?.length) p.set("sysparm_fields", fields.join(","));
    const j = await this.request("GET", `/api/now/table/${encodeURIComponent(table)}?${p}`);
    return j.result || [];
  }

  async get(table: string, sysId: string): Promise<Json> {
    const j = await this.request(
      "GET",
      `/api/now/table/${encodeURIComponent(table)}/${sysId}?sysparm_display_value=all&sysparm_exclude_reference_link=true`
    );
    return j.result;
  }

  async insert(table: string, values: Json): Promise<Json> {
    assertCanWrite(this.inst, table);
    const j = await this.request("POST", `/api/now/table/${encodeURIComponent(table)}`, values);
    return j.result;
  }

  async update(table: string, sysId: string, values: Json): Promise<Json> {
    assertCanWrite(this.inst, table);
    const j = await this.request("PATCH", `/api/now/table/${encodeURIComponent(table)}/${sysId}`, values);
    return j.result;
  }

  async remove(table: string, sysId: string): Promise<void> {
    assertCanWrite(this.inst, table);
    await this.request("DELETE", `/api/now/table/${encodeURIComponent(table)}/${sysId}`);
  }

  /** Raw status check used by check_connection: never throws, returns status and the instance's message. */
  async probe(path: string): Promise<{ status: number; message: string }> {
    try {
      const r = await fetch(this.base() + path, {
        headers: { Authorization: await this.authHeader(), Accept: "application/json" },
      });
      const t = await r.text();
      let message = "";
      try {
        const j = JSON.parse(t);
        message = j?.error?.message || j?.error?.detail || "";
      } catch {
        message = t.slice(0, 200);
      }
      return { status: r.status, message };
    } catch (e) {
      return { status: 0, message: e instanceof Error ? e.message : String(e) };
    }
  }

  // ---------- CI/CD API (ATF) ----------

  async runSuite(suiteSysId: string): Promise<Json> {
    if (!this.inst.allowAtfRun) {
      throw new Error(`Running ATF is disabled on "${this.inst.name}" (allowAtfRun is false).`);
    }
    const j = await this.request("POST", `/api/sn_cicd/testsuite/run?test_suite_sys_id=${suiteSysId}`);
    return j.result;
  }

  async progress(progressId: string): Promise<Json> {
    const j = await this.request("GET", `/api/sn_cicd/progress/${progressId}`);
    return j.result;
  }

  async suiteResults(resultId: string): Promise<Json> {
    const j = await this.request("GET", `/api/sn_cicd/testsuite/results/${resultId}`);
    return j.result;
  }
}

/** Reads a value out of a sysparm_display_value=all field ({value, display_value}) or a plain field. */
export function val(field: any): string {
  if (field && typeof field === "object" && "value" in field) return String(field.value ?? "");
  return field == null ? "" : String(field);
}
export function disp(field: any): string {
  if (field && typeof field === "object" && "display_value" in field) return String(field.display_value ?? "");
  return field == null ? "" : String(field);
}
