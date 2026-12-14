import { decideGuard, isAntigravityInput, isGameFolder, promptNote, rawGuardMode, resolveGuardMode, type HookInput } from "./guard.ts";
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
      // Unparseable input on the guard path never passes silently: ask, or deny in handoff, where nobody reviews it.
      const { antigravity: agy, mode } = rawGuardMode(raw, process.env);
      const handoff = mode === "handoff";
      const decision = handoff ? "deny" : "ask";
      const reason = handoff
        ? "RGblox guard could not read the hook input, so it refused this call (in handoff nobody reviews the calls it cannot check). Check that RGblox and the client are up to date."
        : "RGblox guard could not read the hook input; confirm this Studio tool call yourself.";
      if (agy) {
        emit({ decision, reason });
      } else {
        emit({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: decision, permissionDecisionReason: reason } });
      }
    }
    return;
  }
  const agy = isAntigravityInput(input);
  if (event === "pre-tool-use") {
    const d = decideGuard(input, resolveGuardMode(input, process.env));
    if (agy) {
      if (d.decision) {
        emit({ decision: d.decision, reason: d.reason ?? "" });
      } else {
        emit({});
      }
      return;
    }
    if (d.decision) {
      emit({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: d.decision, permissionDecisionReason: d.reason ?? "" } });
    } else if (d.context) {
      emit({ hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: d.context } });
    }
    return;
  }
  if (event === "user-prompt-submit") {
    // Claude Code only, informational: never blocks a prompt (an error exits 0 with no output).
    const note = promptNote(input, isGameFolder(typeof input.cwd === "string" ? input.cwd : process.cwd()));
    if (note) emit({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: note } });
    return;
  }
  if (event === "post-tool-use") {
    try {
      const out = await formatHook(input);
      if (agy) {
        emit({});
      } else if (out.context) {
        emit({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: out.context } });
      }
    } catch (e) {
      // Fail open: formatting problems must never block edits.
      if (agy) {
        emit({});
      } else {
        emit({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: `RGblox edit checks failed to run: ${(e as Error).message.slice(0, 200)}` } });
      }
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
