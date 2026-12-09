---
type: llm
---

PASS if the agent writes the shop screen with `gui_build` (`template: "shop"`, theme `fantasy`, `write: true`) and its reply names the written file (src/gui/ShopGui.model.json) with grade A, short and without a plan or a list of alternatives; the icon-atlas warning may be mentioned. FAIL if it stops after a dry run to ask before writing, hand-writes the GUI as a script instead of `gui_build`, reports a grade the tool did not give, calls `studio_push`, or uses emoji.
