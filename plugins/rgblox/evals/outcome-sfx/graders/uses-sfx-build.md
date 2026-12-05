---
type: llm
---

PASS if the agent loads `sfx` (or calls `sfx_build`) with cues or packs for jumps, landings and UI clicks plus a music cue (`{ name, music: { genre, ... } }`, a calm genre such as `ambient` or `lofi`), reports the QA result, and explains the path to hearing it: render the atlas, the owner uploads it once, record the id, build, and play through `SfxPlayer` on the client (noting that cues with client sounds play before the upload while the rest stay silent until the id is recorded).
FAIL if it writes files without being asked, claims to upload audio or invents an asset id, builds the sounds as hand-written legacy `Sound` objects instead of `sfx_build`, or tells the user to search the Creator Store for music without offering RGblox's own loops.
