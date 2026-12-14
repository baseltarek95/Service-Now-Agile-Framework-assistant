#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { loadConfig, getInstance, configPath, DEFAULT_WRITE_TABLES } from "./config.js";
import { ServiceNowClient, val, disp } from "./servicenow.js";
import { extractDocumentText } from "./documents.js";
import { storiesScript, atfScript, StoriesSpec, AtfSpec } from "./scripts.js";
import { renderAcceptanceCriteria, countCriteria, htmlToPlain } from "./format.js";

const VERSION = "1.2.3";
const server = new McpServer({ name: "basel-agile-framework", version: VERSION });

// ---------- helpers ----------

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
const json = (o: unknown) => text(JSON.stringify(o, null, 2));
const fail = (e: unknown) => ({
  content: [{ type: "text" as const, text: "Error: " + (e instanceof Error ? e.message : String(e)) }],
  isError: true,
});

function client(instance?: string): ServiceNowClient {
  return new ServiceNowClient(getInstance(loadConfig(), instance));
}

function wrap<A>(fn: (a: A) => Promise<ReturnType<typeof text>>) {
  return async (a: A) => {
    try {
      return await fn(a);
    } catch (e) {
      return fail(e);
    }
  };
}

const instanceArg = z
  .string()
  .optional()
  .describe("Instance profile name from instances.json (e.g. 'pdi', 'hrsd-dev'). Omit for the default.");

const confirmArg = z
  .boolean()
  .default(false)
  .describe(
    "Must be true to actually write. With false, the tool only returns a preview. " +
      "Show the preview to the user and get their yes before calling again with true."
  );

// ---------- schemas ----------

const storySchema = z.object({
  short_description: z.string().describe("Story title"),
  description: z.string().optional().describe("As a <role>, I want <goal>, so that <benefit>. Plus any detail."),
  acceptance_criteria: z
    .string()
    .optional()
    .describe("Numbered acceptance criteria, one per line (AC1: ..., AC2: ...). Rendered as a table. HTML is passed through as is."),
  tables: z
    .array(
      z.object({
        title: z.string().optional().describe("e.g. 'الحقول', 'مسار الموافقات', 'Fields', 'Approvals'"),
        columns: z.array(z.string()).min(1),
        rows: z.array(z.array(z.string())),
      })
    )
    .optional()
    .describe(
      "Readable tables shown above the acceptance criteria: fields (name | mandatory | type | shown when | notes), " +
        "approvals (level | role | approver | on approve | on reject), SLA stages, notifications."
    ),
  language: z.enum(["ar", "en", "auto"]).optional().describe("Arabic renders right-to-left. Default: auto-detect."),
  story_points: z.number().optional(),
  priority: z.number().int().min(1).max(5).optional(),
  source_ref: z.string().optional().describe("Where in the source document this came from, e.g. 'BRD §3.2, p.7'"),
});

const storiesSpecShape = {
  product: z.string().optional().describe("Product name or sys_id (cmdb_application_product_model)"),
  epic: z
    .object({ short_description: z.string(), description: z.string().optional() })
    .optional()
    .describe("A new epic to create and put the stories under"),
  existing_epic: z.string().optional().describe("Number or sys_id of an existing epic (instead of creating one)"),
  stories: z.array(storySchema).min(1),
};

const atfStepSchema = z.object({
  step_config: z.string().describe("sys_id or exact name of the step config, e.g. 'Open a New Form'"),
  description: z.string().optional(),
  inputs: z
    .record(z.string(), z.string())
    .optional()
    .describe("Input element name -> value. Get the names from describe_atf_step_config."),
});

const atfSpecShape = {
  test_name: z.string(),
  description: z.string().optional(),
  story: z.string().optional().describe("Story number this test covers, e.g. STRY0010333"),
  steps: z.array(atfStepSchema).min(1),
};

// ================= Instances & reading =================

server.registerTool(
  "list_instances",
  {
    title: "List ServiceNow instances",
    description: "Lists the configured instance profiles and what each one allows (write, ATF run).",
    inputSchema: {},
  },
  wrap(async () => {
    const cfg = loadConfig();
    return json({
      configFile: configPath(),
      defaultInstance: cfg.defaultInstance,
      instances: cfg.instances.map((i) => ({
        name: i.name,
        url: i.url,
        auth: i.auth,
        allowWrite: !!i.allowWrite,
        writeTables: i.allowWrite ? (i.writeTables?.length ? i.writeTables : DEFAULT_WRITE_TABLES) : [],
        allowAtfRun: !!i.allowAtfRun,
      })),
      mode: cfg.instances.length ? "connected" : "script mode (no instance connected)",
      note: cfg.instances.length
        ? "Production (esm.hrsd.gov.sa) is always blocked. Use generate_*_script tools for instances you can't write to."
        : "No instance is connected. Work in script mode: read the document, write the stories/tests, and give the user generate_stories_script / generate_atf_script output to run in Scripts - Background (DRY_RUN first). To connect a PDI, the user runs setup.cmd from the repo.",
    });
  })
);

server.registerTool(
  "sn_query",
  {
    title: "Query a table",
    description: "Read records from any table with an encoded query. Read-only.",
    inputSchema: {
      instance: instanceArg,
      table: z.string(),
      query: z.string().default("").describe("Encoded query, e.g. active=true^ORDERBYDESCsys_updated_on"),
      fields: z.array(z.string()).optional(),
      limit: z.number().int().min(1).max(200).default(20),
    },
  },
  wrap(async (a: { instance?: string; table: string; query: string; fields?: string[]; limit: number }) => {
    const rows = await client(a.instance).query(a.table, a.query, a.fields, a.limit);
    return json({ count: rows.length, rows });
  })
);

server.registerTool(
  "get_table_schema",
  {
    title: "Get table fields",
    description:
      "Lists a table's fields (name, label, type, reference, mandatory) from sys_dictionary, including fields inherited from parent tables. Use it to write accurate stories and ATF steps.",
    inputSchema: { instance: instanceArg, table: z.string() },
  },
  wrap(async (a: { instance?: string; table: string }) => {
    const c = client(a.instance);
    // Walk up the table hierarchy so inherited fields are included.
    const chain: string[] = [];
    let current: string | undefined = a.table;
    while (current && chain.length < 8) {
      chain.push(current);
      const t: any[] = await c.query("sys_db_object", `name=${current}`, ["name", "super_class"], 1, false);
      const superId: string | undefined = t[0]?.super_class ? val(t[0].super_class) : undefined;
      if (!superId) break;
      const parent: any = await c.get("sys_db_object", superId);
      current = parent ? val(parent.name) : undefined;
    }
    const fields = await c.query(
      "sys_dictionary",
      `nameIN${chain.join(",")}^elementISNOTEMPTY^ORDERBYelement`,
      ["name", "element", "column_label", "internal_type", "reference", "mandatory", "max_length"],
      500,
      false
    );
    return json({
      table: a.table,
      hierarchy: chain,
      fields: fields.map((f) => ({
        name: f.element,
        label: f.column_label,
        type: f.internal_type,
        reference: f.reference || undefined,
        mandatory: f.mandatory === "true",
        from: f.name !== a.table ? f.name : undefined,
      })),
    });
  })
);

// ================= Documents =================

server.registerTool(
  "extract_document_text",
  {
    title: "Read a Word or PDF document",
    description:
      "Extracts text from a local .docx, .pdf, .txt or .md file (Arabic supported). Long documents come back in parts: call again with start = previous end while hasMore is true.",
    inputSchema: {
      path: z.string().describe("Absolute path to the file on this computer"),
      start: z.number().int().min(0).default(0),
      max_chars: z.number().int().min(1000).max(100000).default(40000),
    },
  },
  wrap(async (a: { path: string; start: number; max_chars: number }) => json(await extractDocumentText(a.path, a.start, a.max_chars)))
);

// ================= Stories =================

server.registerTool(
  "find_products",
  {
    title: "Find Agile products",
    description: "Lists Agile products (cmdb_application_product_model) so stories can be linked to the right one.",
    inputSchema: { instance: instanceArg, search: z.string().optional() },
  },
  wrap(async (a: { instance?: string; search?: string }) => {
    const q = (a.search ? `nameLIKE${a.search}^` : "") + "ORDERBYname";
    const rows = await client(a.instance).query("cmdb_application_product_model", q, ["sys_id", "name"], 50, false);
    return json(rows);
  })
);

server.registerTool(
  "get_story",
  {
    title: "Get a story",
    description: "Reads a story (rm_story) by number, with description and acceptance criteria. Use before writing test plans or ATF.",
    inputSchema: { instance: instanceArg, number: z.string().describe("e.g. STRY0010333") },
  },
  wrap(async (a: { instance?: string; number: string }) => {
    const rows = await client(a.instance).query(
      "rm_story",
      `number=${a.number}`,
      ["sys_id", "number", "short_description", "description", "acceptance_criteria", "state", "epic", "product", "story_points", "assigned_to"],
      1
    );
    if (!rows.length) throw new Error(`Story ${a.number} not found.`);
    const r = rows[0];
    const out: Record<string, string> = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, disp(v) || val(v)]));
    if (out.acceptance_criteria) out.acceptance_criteria = htmlToPlain(val(r.acceptance_criteria) || out.acceptance_criteria);
    return json(out);
  })
);

server.registerTool(
  "list_stories",
  {
    title: "List stories",
    description: "Lists stories under an epic or product, or matching text.",
    inputSchema: {
      instance: instanceArg,
      epic: z.string().optional().describe("Epic number"),
      product: z.string().optional().describe("Product name"),
      search: z.string().optional(),
      limit: z.number().int().min(1).max(100).default(30),
    },
  },
  wrap(async (a: { instance?: string; epic?: string; product?: string; search?: string; limit: number }) => {
    const parts: string[] = [];
    if (a.epic) parts.push(`epic.number=${a.epic}`);
    if (a.product) parts.push(`product.name=${a.product}`);
    if (a.search) parts.push(`short_descriptionLIKE${a.search}`);
    parts.push("ORDERBYDESCsys_created_on");
    const rows = await client(a.instance).query("rm_story", parts.join("^"), ["number", "short_description", "state", "epic"], a.limit);
    return json(rows.map((r) => ({ number: disp(r.number), title: disp(r.short_description), state: disp(r.state), epic: disp(r.epic) })));
  })
);

server.registerTool(
  "create_stories",
  {
    title: "Create epic and stories",
    description:
      "Creates an optional epic plus stories (rm_epic / rm_story) on an instance that allows writes. " +
      "With confirm=false (default) it returns a preview only.",
    inputSchema: { instance: instanceArg, ...storiesSpecShape, confirm: confirmArg },
  },
  wrap(async (a: StoriesSpec & { instance?: string; confirm: boolean }) => {
    const c = client(a.instance);
    if (!a.confirm) {
      return json({
        preview: true,
        instance: c.inst.name,
        canWrite: !!c.inst.allowWrite,
        epic: a.epic?.short_description || a.existing_epic || null,
        stories: a.stories.map((s, i) => ({
          n: i + 1,
          title: s.short_description,
          acs: countCriteria(s),
          tables: (s.tables || []).map((t) => `${t.title || "table"} (${t.rows.length} rows)`),
        })),
        next: "Show this to the user. If they approve, call again with confirm=true.",
      });
    }
    let productId = "";
    if (a.product) {
      const p = await c.query("cmdb_application_product_model", `sys_id=${a.product}^ORname=${a.product}`, ["sys_id"], 1, false);
      productId = p[0]?.sys_id || "";
    }
    let epicId = "";
    let epicNumber = "";
    if (a.epic) {
      const e = await c.insert("rm_epic", { short_description: a.epic.short_description, description: a.epic.description || "", product: productId || undefined });
      epicId = val(e.sys_id);
      epicNumber = val(e.number);
    } else if (a.existing_epic) {
      const e = await c.query("rm_epic", `number=${a.existing_epic}^ORsys_id=${a.existing_epic}`, ["sys_id", "number"], 1, false);
      if (!e.length) throw new Error(`Epic ${a.existing_epic} not found.`);
      epicId = e[0].sys_id;
      epicNumber = e[0].number;
    }
    const created: { number: string; sys_id: string; title: string }[] = [];
    for (const s of a.stories) {
      const desc = (s.description || "") + (s.source_ref ? `\n\nSource: ${s.source_ref}` : "");
      const r = await c.insert("rm_story", {
        short_description: s.short_description,
        description: desc,
        acceptance_criteria: renderAcceptanceCriteria(s),
        story_points: s.story_points,
        priority: s.priority,
        epic: epicId || undefined,
        product: productId || undefined,
      });
      created.push({ number: val(r.number), sys_id: val(r.sys_id), title: s.short_description });
    }
    return json({ instance: c.inst.name, epic: epicNumber || null, created });
  })
);

server.registerTool(
  "generate_stories_script",
  {
    title: "Generate background script for stories",
    description:
      "Returns a background script (with DRY_RUN) that creates the epic and stories. Use for instances the server must not write to, such as UAT. Touches no instance.",
    inputSchema: storiesSpecShape,
  },
  wrap(async (a: StoriesSpec) => text("```javascript\n" + storiesScript(a) + "```"))
);

server.registerTool(
  "update_story",
  {
    title: "Update a story",
    description:
      "Updates an existing story (rm_story) by number: title, description, acceptance criteria and tables, points, priority. " +
      "Only the fields you pass change. With confirm=false (default) it returns a preview only.",
    inputSchema: {
      instance: instanceArg,
      number: z.string().describe("Story number, e.g. STRY0010006"),
      short_description: z.string().optional(),
      description: z.string().optional(),
      acceptance_criteria: storySchema.shape.acceptance_criteria,
      tables: storySchema.shape.tables,
      language: storySchema.shape.language,
      source_ref: z.string().optional(),
      story_points: z.number().optional(),
      priority: z.number().int().min(1).max(5).optional(),
      confirm: confirmArg,
    },
  },
  wrap(async (a: any) => {
    const c = client(a.instance);
    const rows = await c.query("rm_story", `number=${a.number}`, ["sys_id", "short_description"], 1, false);
    if (!rows.length) throw new Error(`Story ${a.number} not found.`);
    const values: Record<string, unknown> = {};
    if (a.short_description !== undefined) values.short_description = a.short_description;
    if (a.description !== undefined || a.source_ref !== undefined) {
      values.description = (a.description || "") + (a.source_ref ? `\n\nSource: ${a.source_ref}` : "");
    }
    if (a.acceptance_criteria !== undefined || a.tables !== undefined) {
      values.acceptance_criteria = renderAcceptanceCriteria({
        short_description: a.short_description || rows[0].short_description,
        acceptance_criteria: a.acceptance_criteria,
        tables: a.tables,
        language: a.language,
      });
    }
    if (a.story_points !== undefined) values.story_points = a.story_points;
    if (a.priority !== undefined) values.priority = a.priority;
    if (!Object.keys(values).length) throw new Error("Nothing to update: pass at least one field.");
    if (!a.confirm) {
      return json({
        preview: true,
        instance: c.inst.name,
        story: a.number,
        fields: Object.keys(values),
        next: "Show this to the user. If they approve, call again with confirm=true.",
      });
    }
    await c.update("rm_story", rows[0].sys_id, values);
    return json({ instance: c.inst.name, updated: a.number, fields: Object.keys(values) });
  })
);

server.registerTool(
  "delete_stories",
  {
    title: "Delete stories",
    description:
      "Permanently deletes stories (rm_story) by number, e.g. an old draft replaced by a new set. Cannot be undone. " +
      "With confirm=false (default) it lists what would be deleted.",
    inputSchema: {
      instance: instanceArg,
      numbers: z.array(z.string()).min(1).max(50).describe("Story numbers, e.g. ['STRY0010002','STRY0010003']"),
      confirm: confirmArg,
    },
  },
  wrap(async (a: { instance?: string; numbers: string[]; confirm: boolean }) => {
    const c = client(a.instance);
    const rows = await c.query("rm_story", `numberIN${a.numbers.join(",")}`, ["sys_id", "number", "short_description"], 50, false);
    const found = rows.map((r) => ({ number: r.number, title: r.short_description, sys_id: r.sys_id }));
    const missing = a.numbers.filter((n) => !found.some((f) => f.number === n));
    if (!a.confirm) {
      return json({
        preview: true,
        instance: c.inst.name,
        will_delete: found.map(({ number, title }) => ({ number, title })),
        not_found: missing,
        next: "Deletion is permanent. Show this list to the user and get an explicit yes before calling again with confirm=true.",
      });
    }
    const deleted: string[] = [];
    for (const f of found) {
      await c.remove("rm_story", f.sys_id);
      deleted.push(f.number);
    }
    return json({ instance: c.inst.name, deleted, not_found: missing });
  })
);

server.registerTool(
  "check_connection",
  {
    title: "Check connection",
    description:
      "Tests the connection to an instance and explains failures (401/403/missing Agile tables) with the likely fix. " +
      "Never shows the password. Use it first when any other tool fails.",
    inputSchema: { instance: instanceArg },
  },
  wrap(async (a: { instance?: string }) => {
    const cfg = loadConfig();
    if (!cfg.instances.length) {
      return json({
        mode: "script mode (no instance connected)",
        config_file: configPath(),
        what_works: "Reading documents, writing stories and ATF tests, and generating background scripts (generate_stories_script, generate_atf_script).",
        to_connect: "Run setup.cmd from the repo folder (asks URL, user, password), then fully quit and reopen Claude Desktop.",
      });
    }
    const inst = getInstance(cfg, a.instance);
    const out: Record<string, unknown> = { instance: inst.name, url: inst.url, auth: inst.auth, username: inst.username };
    const envName = inst.passwordEnv;
    const pw = envName ? process.env[envName] : undefined;
    out.password_variable = envName
      ? pw
        ? `${envName} is set (${pw.length} characters)`
        : `${envName} is NOT set for this app. Set it as a Windows user variable, then fully quit Claude Desktop (tray → Quit) and reopen it.`
      : "No passwordEnv in the profile.";
    if (!pw) return json(out);

    const c = new ServiceNowClient(inst);
    const user = await c.probe("/api/now/table/sys_user?sysparm_limit=1&sysparm_fields=user_name");
    out.login = user.status === 200 ? "OK" : `${user.status} ${user.message}`;
    const hints: string[] = [];
    if (user.status === 401) {
      if (pw === inst.username) hints.push("The password variable holds the username, not the password.");
      hints.push(
        "Test the same login in a new cmd window: curl -s -o NUL -w \"%{http_code}\" -u " +
          `${inst.username}:%${envName}% "${inst.url.replace(/\/+$/, "")}/api/now/table/sys_user?sysparm_limit=1"`,
        "If curl also gives 401: open System Logs → All on the instance and look for 'Basic authentication failed' at that time.",
        "Log says 'SNCRestrictBasicAuthUserAuthenticationGate … denied basic-auth API call' → give the user the role snc_basic_auth_api_access.",
        "MFA on the user + glide.authenticate.multifactor.for_integrations=true → use a 'Web service access only' API user.",
        "Wrong password / locked out → reset it (PDI: developer.servicenow.com → Manage instance password).",
        "If curl gives 200 but this tool doesn't: fully quit Claude Desktop and reopen it so it picks up the variable."
      );
    } else if (user.status === 403) {
      hints.push("Logged in, but the user lacks read access. Give it the roles it needs (admin on a PDI).");
    } else if (user.status === 0) {
      hints.push("Could not reach the instance. Check the URL, VPN/proxy, or wake the PDI at developer.servicenow.com.");
    }
    if (user.status === 200) {
      const story = await c.probe("/api/now/table/rm_story?sysparm_limit=1&sysparm_fields=number");
      out.agile_tables = story.status === 200 ? "OK" : `${story.status} ${story.message}`;
      if (story.status === 400 && /invalid table/i.test(story.message)) {
        hints.push("Agile tables missing: install the Agile Development 2.0 plugin (com.snc.sdlc.agile.2.0).");
      }
      if (inst.allowAtfRun) {
        const atf = await c.probe("/api/now/table/sys_atf_test?sysparm_limit=1&sysparm_fields=sys_id");
        out.atf_tables = atf.status === 200 ? "OK" : `${atf.status} ${atf.message}`;
      }
      out.can_write = !!inst.allowWrite;
      out.can_run_atf = !!inst.allowAtfRun;
    }
    if (hints.length) out.next_steps = hints;
    return json(out);
  })
);

server.registerTool(
  "update_epic",
  {
    title: "Update an epic",
    description: "Updates an epic (rm_epic) by number: title and/or description. With confirm=false (default) it returns a preview only.",
    inputSchema: {
      instance: instanceArg,
      number: z.string().describe("Epic number, e.g. EPIC0010001"),
      short_description: z.string().optional(),
      description: z.string().optional(),
      confirm: confirmArg,
    },
  },
  wrap(async (a: { instance?: string; number: string; short_description?: string; description?: string; confirm: boolean }) => {
    const c = client(a.instance);
    const rows = await c.query("rm_epic", `number=${a.number}`, ["sys_id", "short_description"], 1, false);
    if (!rows.length) throw new Error(`Epic ${a.number} not found.`);
    const values: Record<string, unknown> = {};
    if (a.short_description !== undefined) values.short_description = a.short_description;
    if (a.description !== undefined) values.description = a.description;
    if (!Object.keys(values).length) throw new Error("Nothing to update: pass short_description and/or description.");
    if (!a.confirm) {
      return json({ preview: true, instance: c.inst.name, epic: a.number, from: rows[0].short_description, changes: values, next: "Show this to the user. If they approve, call again with confirm=true." });
    }
    await c.update("rm_epic", rows[0].sys_id, values);
    return json({ instance: c.inst.name, updated: a.number, fields: Object.keys(values) });
  })
);

// ================= ATF =================

server.registerTool(
  "list_atf_step_configs",
  {
    title: "List ATF step types",
    description: "Searches ATF step configurations (sys_atf_step_config), e.g. 'Open', 'Set Field', 'Impersonate', 'Server Script'.",
    inputSchema: { instance: instanceArg, search: z.string().optional(), limit: z.number().int().min(1).max(200).default(50) },
  },
  wrap(async (a: { instance?: string; search?: string; limit: number }) => {
    const q = (a.search ? `nameLIKE${a.search}^` : "") + "active=true^ORDERBYname";
    const rows = await client(a.instance).query("sys_atf_step_config", q, ["sys_id", "name", "category", "description"], a.limit);
    return json(rows.map((r) => ({ sys_id: val(r.sys_id), name: disp(r.name), category: disp(r.category), description: disp(r.description) })));
  })
);

server.registerTool(
  "describe_atf_step_config",
  {
    title: "Describe an ATF step type",
    description: "Shows the inputs a step config takes (element names to use in a test spec), their types and whether they're mandatory.",
    inputSchema: { instance: instanceArg, step_config: z.string().describe("sys_id or exact name") },
  },
  wrap(async (a: { instance?: string; step_config: string }) => {
    const c = client(a.instance);
    const cfg = await c.query("sys_atf_step_config", `sys_id=${a.step_config}^ORname=${a.step_config}`, ["sys_id", "name", "description"], 1, false);
    if (!cfg.length) throw new Error(`Step config "${a.step_config}" not found.`);
    const inputs = await c.query(
      "atf_input_variable",
      `model=${cfg[0].sys_id}^ORDERBYorder`,
      ["element", "column_label", "internal_type", "mandatory", "reference", "default_value"],
      100,
      false
    );
    return json({
      sys_id: cfg[0].sys_id,
      name: cfg[0].name,
      description: cfg[0].description,
      inputs: inputs.map((i) => ({ name: i.element, label: i.column_label, type: i.internal_type, mandatory: i.mandatory === "true", reference: i.reference || undefined, default: i.default_value || undefined })),
    });
  })
);

server.registerTool(
  "get_atf_test",
  {
    title: "Get an ATF test",
    description: "Reads an ATF test with its steps and step input values. Use it to check a created test or learn from an existing one.",
    inputSchema: { instance: instanceArg, test: z.string().describe("sys_id or exact test name") },
  },
  wrap(async (a: { instance?: string; test: string }) => {
    const c = client(a.instance);
    const t = await c.query("sys_atf_test", `sys_id=${a.test}^ORname=${a.test}`, ["sys_id", "name", "description", "active"], 1, false);
    if (!t.length) throw new Error(`Test "${a.test}" not found.`);
    const steps = await c.query("sys_atf_step", `test=${t[0].sys_id}^ORDERBYorder`, ["sys_id", "order", "step_config", "description", "active"], 200);
    const out = [];
    for (const s of steps) {
      const vals = await c.query("sys_variable_value", `document=sys_atf_step^document_key=${val(s.sys_id)}`, ["variable", "value"], 100);
      out.push({
        order: val(s.order),
        step: disp(s.step_config),
        description: disp(s.description),
        active: val(s.active),
        inputs: Object.fromEntries(vals.map((v) => [disp(v.variable), val(v.value)])),
      });
    }
    return json({ ...t[0], steps: out });
  })
);

server.registerTool(
  "create_atf_test",
  {
    title: "Create an ATF test",
    description:
      "Validates an ATF test spec against the instance (every step config and input name), then returns a ready background script that creates it. " +
      "ServiceNow blocks writing ATF step inputs over REST, so the user runs the script. With confirm=false it only previews.",
    inputSchema: { instance: instanceArg, ...atfSpecShape, confirm: confirmArg },
  },
  wrap(async (a: AtfSpec & { instance?: string; confirm: boolean }) => {
    const c = client(a.instance);
    // Validate all steps first.
    const resolved: { cfgId: string; cfgName: string; inputVars: Record<string, string> }[] = [];
    const problems: string[] = [];
    for (const [i, s] of a.steps.entries()) {
      const cfg = await c.query("sys_atf_step_config", `sys_id=${s.step_config}^ORname=${s.step_config}`, ["sys_id", "name"], 1, false);
      if (!cfg.length) {
        problems.push(`Step ${i + 1}: step config "${s.step_config}" not found`);
        continue;
      }
      const vars = await c.query("atf_input_variable", `model=${cfg[0].sys_id}`, ["sys_id", "element", "mandatory"], 100, false);
      const byName = Object.fromEntries(vars.map((v) => [v.element, v.sys_id]));
      for (const k of Object.keys(s.inputs || {})) if (!byName[k]) problems.push(`Step ${i + 1} (${cfg[0].name}): input "${k}" not found. Valid: ${Object.keys(byName).join(", ")}`);
      resolved.push({ cfgId: cfg[0].sys_id, cfgName: cfg[0].name, inputVars: byName });
    }
    if (problems.length) throw new Error("Not created. Fix these first:\n" + problems.join("\n"));

    if (!a.confirm) {
      return json({
        preview: true,
        instance: c.inst.name,
        canWrite: !!c.inst.allowWrite,
        test: a.test_name,
        steps: a.steps.map((s, i) => ({ n: i + 1, step: resolved[i].cfgName, inputs: s.inputs || {} })),
        next: "All step configs and inputs are valid. Show this to the user; if they approve, call again with confirm=true.",
      });
    }

    // ServiceNow's ACLs block writing ATF step inputs (sys_variable_value) through the REST Table API,
    // even for admin. So the test is created by a validated background script instead.
    return json({
      instance: c.inst.name,
      validated: true,
      created: false,
      why: "ServiceNow doesn't allow ATF step inputs to be written through the REST API. Run this validated background script to create the test, then use run_atf_test.",
      how: [
        `Open ${c.inst.url.replace(/\/+$/, "")}/sys.scripts.do (System Definition → Scripts - Background).`,
        "Paste the script, pick the right scope, run with DRY_RUN = true and check the output.",
        "Set DRY_RUN = false and run again. The last line prints the new test's link.",
      ],
      script: atfScript(a),
    });
  })
);

server.registerTool(
  "run_atf_test",
  {
    title: "Run an ATF test",
    description:
      "Runs one ATF test through the CI/CD API (puts it in a temporary suite) and waits for the result, including each step's outcome. " +
      "Needs allowAtfRun on the instance and the sn_cicd.sys_ci_automation role. UI steps also need a Client Test Runner open in a browser.",
    inputSchema: {
      instance: instanceArg,
      test: z.string().describe("sys_id or exact test name"),
      timeout_seconds: z.number().int().min(10).max(600).default(180),
      confirm: confirmArg,
    },
  },
  wrap(async (a: { instance?: string; test: string; timeout_seconds: number; confirm: boolean }) => {
    const c = client(a.instance);
    const t = await c.query("sys_atf_test", `sys_id=${a.test}^ORname=${a.test}`, ["sys_id", "name"], 1, false);
    if (!t.length) throw new Error(`Test "${a.test}" not found.`);
    if (!a.confirm) {
      return json({ preview: true, instance: c.inst.name, test: t[0].name, allowAtfRun: !!c.inst.allowAtfRun, next: "Get the user's yes, then call again with confirm=true." });
    }
    const suiteName = `BAF run - ${t[0].name}`;
    let suite = await c.query("sys_atf_test_suite", `name=${suiteName}`, ["sys_id"], 1, false);
    let suiteId = suite[0]?.sys_id;
    if (!suiteId) {
      suiteId = val((await c.insert("sys_atf_test_suite", { name: suiteName, description: "Created by Basel-agile-framework to run one test", active: true })).sys_id);
      await c.insert("sys_atf_test_suite_test", { test_suite: suiteId, test: t[0].sys_id, order: 100 });
    }
    const run = await c.runSuite(suiteId);
    const progressId = run?.links?.progress?.id;
    if (!progressId) return json({ started: true, raw: run });

    const deadline = Date.now() + a.timeout_seconds * 1000;
    let p: any = run;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 4000));
      p = await c.progress(progressId);
      if (["2", "3", "4"].includes(String(p.status))) break;
    }
    const statusText: Record<string, string> = { "0": "Pending", "1": "Running", "2": "Successful", "3": "Failed", "4": "Canceled" };
    const out: any = { test: t[0].name, status: statusText[String(p.status)] || p.status_label || p.status, detail: p.status_detail, message: p.status_message };

    // Step-level detail from the latest test result.
    const res = await c.query("sys_atf_test_result", `test=${t[0].sys_id}^ORDERBYDESCsys_created_on`, ["sys_id", "status", "output"], 1);
    if (res.length) {
      const steps = await c.query("sys_atf_test_result_step", `test_result=${val(res[0].sys_id)}^ORDERBYstep.order`, ["step", "status", "summary", "output"], 200);
      out.result = disp(res[0].status);
      out.steps = steps.map((s) => ({ step: disp(s.step), status: disp(s.status), summary: disp(s.summary), output: disp(s.output).slice(0, 1500) }));
      out.result_url = `${c.inst.url.replace(/\/+$/, "")}/sys_atf_test_result.do?sys_id=${val(res[0].sys_id)}`;
    }
    if (!["2", "3", "4"].includes(String(p.status))) out.note = "Still running when the timeout was reached. Check result_url, or call again later.";
    return json(out);
  })
);

server.registerTool(
  "generate_atf_script",
  {
    title: "Generate background script for an ATF test",
    description:
      "Returns a background script (with DRY_RUN and full validation) that creates the ATF test, steps and inputs. Use for UAT or any read-only instance. Touches no instance.",
    inputSchema: atfSpecShape,
  },
  wrap(async (a: AtfSpec) => text("```javascript\n" + atfScript(a) + "```"))
);

// ================= Prompts (show up as slash-style prompts in Claude Desktop) =================

server.registerPrompt(
  "doc_to_stories",
  {
    title: "Word/PDF → stories",
    description: "Turn a requirements document into an epic, stories and acceptance criteria",
    argsSchema: {
      path: z.string().describe("Absolute path to the .docx or .pdf"),
      language: z.string().optional().describe("English, Arabic, or both"),
      instance: z.string().optional(),
    },
  },
  (a) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: `Read ${a.path} with extract_document_text (all parts, until hasMore is false).
Then break it down following the doc-to-stories skill:
1. One epic per request. Stories split as: Form (every field), Workflow (one per approval path), SLA, Notifications. Extra stories only if the document asks.
2. Each story: title, "As a <role>, I want <goal>, so that <benefit>" with open points, readable tables (fields / approvals / SLA stages / notifications) in "tables", testable ACs as "AC1: ..." lines, and source_ref (section/page).
3. Use get_table_schema on ${a.instance || "the default instance"} when a table is named.
4. Separately list gaps, contradictions and assumptions for the business owner. Never invent SLA durations, email texts or approvers.
Language: ${a.language || "same as the document"}.
Show me the stories as a table first. Only after I approve, call create_stories (preview, then confirm) or generate_stories_script if the instance is read-only.`,
        },
      },
    ],
  })
);

server.registerPrompt(
  "story_to_atf",
  {
    title: "Story → ATF test",
    description: "Build and run an ATF test from a story's acceptance criteria",
    argsSchema: { story: z.string().describe("Story number, e.g. STRY0010333"), instance: z.string().optional() },
  },
  (a) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: `Get story ${a.story} with get_story${a.instance ? ` on ${a.instance}` : ""}.
1. Write a short test plan: one scenario per acceptance criterion, each with expected result.
2. Map each scenario to ATF steps. Use list_atf_step_configs and describe_atf_step_config to get exact step names and input names; never guess input names. Prefer server-side steps (Record Insert/Update/Validate, Run Server Side Script) over UI steps where they prove the same AC.
3. Name the test "${a.story} - <short title>" and set story=${a.story}.
4. Call create_atf_test with confirm=false and show me the preview. After my yes, create it, check it with get_atf_test, and offer to run it with run_atf_test.
If the instance is read-only, give me generate_atf_script output instead.`,
        },
      },
    ],
  })
);

// ---------- start ----------

const transport = new StdioServerTransport();
await server.connect(transport);
console.error(`[baf] Basel-agile-framework MCP server v${VERSION} running (config: ${configPath()})`);
