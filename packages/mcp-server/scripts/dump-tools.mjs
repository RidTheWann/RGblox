// Write plugins/rgblox/evals/mocks/rgblox/_tools.json from the committed bundle's tools/list, so eval mocks carry
// the real descriptions and input schemas.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const transport = new StdioClientTransport({ command: process.execPath, args: [join(root, "plugins/rgblox/dist/rgblox-mcp.mjs")], env: { PATH: process.env.PATH ?? "", RGBLOX_TRANSPORT: "plan-only" } });
const client = new Client({ name: "dump-tools", version: "0" });
await client.connect(transport);
const { tools } = await client.listTools();
await client.close();
writeFileSync(join(root, "plugins/rgblox/evals/mocks/rgblox/_tools.json"), JSON.stringify({ tools }, null, 2) + "\n");
console.log(`wrote ${tools.length} tools`);
