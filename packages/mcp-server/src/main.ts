import { main } from "./server.ts";

main().catch((e: unknown) => {
  process.stderr.write(`rgblox: fatal: ${(e as Error).stack ?? String(e)}\n`);
  process.exit(1);
});
