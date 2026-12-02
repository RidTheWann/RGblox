import { decideGuard, type HookInput } from "./guard.ts";
import { formatHook } from "./format.ts";

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

function emit(obj: unknown): void {
  process.stdout.write(JSON.stringify(obj));
}

async function main(): Promise<void> {
  const event = process.argv[2];
  const raw = await readStdin();
  let input: HookInput;
  try {
    input = JSON.parse(raw) as HookInput;
  } catch {
    if (event === "pre-tool-use") {
      // Unparseable input on the guard path: ask rather than silently pass.
      emit({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: "RGblox guard could not read the hook input; confirm this Studio tool call yourself." } });
    }
    return;
  }
  if (event === "pre-tool-use") {
    const d = decideGuard(input);
    if (d.decision) {
      emit({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: d.decision, permissionDecisionReason: d.reason ?? "" } });
    } else if (d.context) {
      emit({ hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: d.context } });
    }
    return;
  }
  if (event === "post-tool-use") {
    try {
      const out = await formatHook(input);
      if (out.context) emit({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: out.context } });
    } catch (e) {
      // Fail open: formatting problems must never block edits.
      emit({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: `RGblox edit checks failed to run: ${(e as Error).message.slice(0, 200)}` } });
    }
    return;
  }
  process.stderr.write(`rgblox-hooks: unknown event ${event ?? "(none)"}\n`);
}

main().catch((e: unknown) => {
  process.stderr.write(`rgblox-hooks: ${(e as Error).message}\n`);
  // Exit 0 for post-tool-use (fail open); for the guard, a non-zero exit lets onFailure:block apply.
  process.exit(process.argv[2] === "pre-tool-use" ? 1 : 0);
});
