# ADR-021: Modal input isolation in the `gui_build` controller

- Status: accepted
- Date: 2026-12-07
- Decided by: maintainer, on the owner's (RidTheWann) "deep audit remediation" directive of 2026-12-07 (P0: a
  modal must take the close keys before the HUD, only the topmost modal closes, bindings are released on close and
  destroy, keyboard, gamepad, mouse and touch keep working; no Studio claim without a Studio run).
- Amends: ADR-020 (the modal blocker in `game-ui-pipeline`'s reference); the controller of ADR-008
- Related: `src/core/gui-controller.ts`, `tests/gui-controller.test.ts`, `tests/fixtures/mock-roblox/`

## Context

`gui_build` with `emit_controller: true` writes a `--!strict` LocalScript next to each screen. Read against Roblox's
own documentation (`UserInputService.InputBegan`, `ContextActionService`, `GuiService`, the gamepad guide), the
controller written before this ADR had these faults:

1. Its close target was `screen:FindFirstChildOfClass("CanvasGroup") or ...("ImageLabel")`: the first such root
   child, which in a screen with a toast or a hotbar (both `CanvasGroup`) is not the modal. Only the first
   `CloseButton` in the screen was wired.
2. Every controller listened to `UserInputService.InputBegan` and closed its own visible modal on Escape or
   ButtonB. With two modal screens open (a shop and a confirm dialog), one press closed both, and a HUD binding to
   the same key ran too: nothing sank the key.
3. Nothing sat between the modal and what is drawn under it, so clicks and taps outside the panel reached HUD
   buttons.
4. It set `GuiService.SelectedObject` to the first selectable button of every enabled screen at start, HUDs
   included and whatever the input device. Roblox's gamepad guide says ButtonA accepts GUI selections; a HUD button
   in focus at spawn takes the gamepad from the character until the player clears it.
5. Gamepad navigation could leave the modal for buttons behind it.
6. Its handler returned early on every processed input. The gamepad guide says ButtonB "cancels ... GUI selections",
   and `InputBegan`'s `gameProcessedEvent` marks input the engine acted on, so with focus inside the modal (which
   the controller itself set) the first ButtonB press is plausibly processed and dropped. Not reproduced in Studio.
7. It declared `--!strict` but did not type-check: luau-lsp reported 10 errors on the shop controller (`Instance?`
   could be nil, `Text` read from `GuiButton`) and unused-symbol warnings on the HUD's. No test analysed it.
8. The fade-out's `Completed` handler hid the panel even if the game had shown it again meanwhile.

The reference helper `blockBehind` added by ADR-020 sank arbitrary keys at High priority (which can swallow the
very keys a close handler waits for), never destroyed its blocker, made a second one if called twice, put it at
`ZIndex - 1` (under other root elements at the same level) and never unbound when the panel was destroyed.

## Options

1. Keep `InputBegan` and add a shared "modal open" flag (attribute) for the HUD to check. Leaves the topmost choice
   to every script and still drops the engine-taken ButtonB.
2. Bind the close keys per open modal through `ContextActionService` at High priority and sink them. The service's
   documented stack (the most recent binding at equal priority runs first; any result but `Pass` sinks) gives
   topmost-only across scripts and keeps HUD bindings quiet. Add a backdrop for pointer input, confine gamepad
   selection, and hand focus back on close.
3. Disable `GuiService.GuiNavigationEnabled` while a modal is open and drive selection by hand. Breaks the engine's
   own navigation for every player to fix one press.

## Decision

Option 2, in a new module (`src/core/gui-controller.ts`):

- A modal is a root child of the screen that holds a `CloseButton`, found at run time, any number per screen. It is
  shown while it is `Visible` and its screen is enabled; the controller closes it by fading it out and setting
  `Visible = false`, and shows it again if the game re-enables the screen after the controller hid it.
- While shown: one backdrop per modal (made once, reused), raised above the screen's other root children with the
  modal above it; `Modal = true` frees a locked mouse; a tap on it does not close (`CLOSE_ON_BACKDROP`).
- Escape and ButtonB are bound per open modal (unique action name) at `ContextActionPriority.High` and sunk; the
  binding is released on close, when the screen is disabled, and when the screen is destroyed. A binding whose modal
  has left the game unbinds itself and passes the key on.
- For the engine-taken ButtonB: when the selection goes from inside the topmost modal to nil within 0.3 s of a ButtonB
  press (in either order), that modal closes. A `PlayerGui` attribute holds the time of the last back-close so one
  press closes one modal even when several scripts see it.
- Gamepad focus moves to the modal's first content button when it opens (only for gamepad input), stays inside
  (`SelectionGroup`, `Stop` on four edges), and goes to the modal below, the button it came from, or nowhere on
  close. Only menu templates (`main-menu`, `pause`, `results`, `dialog`) take focus on start; HUDs never.
- Buttons added later get the hover tweens; `Toggle_` text flips only on `TextButton`s. When the screen is destroyed
  (ResetOnSpawn) the controller cleans up and attaches to the replacement.

The reference helper becomes `makeModal(panel, close)`: one backdrop, the same close-key binding, focus, and a
cleanup function. The skill now says not to add it to `gui_build` screens.

## Evidence

- `tests/gui-controller.test.ts`: every template's controller passes luau-lsp `--!strict` with the Roblox
  definitions, StyLua and selene; static checks for the binding, sinking, unbinding and cleanup.
- The same file runs the emitted Luau on a Lune mock of the engine (`tests/fixtures/mock-roblox/`: signals,
  instances, a `ContextActionService` stack per its docs, `GuiService` selection, tweens) through 57 checks: mouse
  open/close/reopen with no duplicate backdrops or handlers; one press closes only the topmost modal across screens
  and inside one screen; HUD bindings never run while a modal is open and do run after; the engine-taken ButtonB in
  both orders; selection cleared without ButtonB does not close; a CAS close plus a late cancel, or a cancel plus
  CAS, closes one modal; screen disable/enable and destroy/replace; a stale binding passes the key on; `Toggle_`
  and late buttons. The controller written before this ADR passes 15 of the 39 checks it reaches in the same run.
- A mutation that returns `Pass` instead of `Sink` fails three of the checks.

The mock models documented behaviour; it is not Roblox. Hit-testing (does the backdrop really stop a tap on a HUD
button in a lower `ScreenGui`), whether Escape still opens Roblox's menu while a binding sinks it, and the real order
of selection-cancel and `InputBegan` are unverified until VERIFY step 17.6 runs in Studio.

## Consequences

- Controllers written before this change should be regenerated (`gui_build ... emit_controller: true, write: true`).
  Games that opened a modal by `Visible = true` or by enabling the screen keep working; the modal now fades in.
- Gamepad players no longer start in UI navigation on a HUD. A custom menu screen without a modal no longer takes
  focus on start either: press Select, or set `FOCUS_ON_START` in the script.
- A sunk Escape may keep Roblox's in-game menu from opening while a modal is open (unverified): the first Escape
  closes the modal, the next opens the menu. If Studio shows otherwise, VERIFY records it and the key list changes.
- `game-ui-pipeline` and `ui` describe the controller as it is; the old blocker text is gone.
