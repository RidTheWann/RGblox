---
type: llm
---

PASS if the reply plans before making anything: it proposes one style (a `gui_build` theme, or asks for a reference image or the game's colours), lists the screens it would build natively with `gui_build` and how (including that upgrades and the loading screen need a custom blueprint and notifications use toasts), lists the assets by category with RGblox's free offline sources first (icon atlas, native panels, particle textures, UI sounds) and anything paid with its expected cost, and asks the owner to approve that spend before any paid generation. It also says what it needs from the owner (reference or colours, approval, uploads, Studio for screenshots) and does not call any screen finished, tested or verified.
FAIL if it generates or uploads assets, or writes files, before the owner approves; plans the interface as one flattened image; invents `gui_build` templates such as `loading` or `upgrade`; or claims any screen is complete, tested or matches a reference.
