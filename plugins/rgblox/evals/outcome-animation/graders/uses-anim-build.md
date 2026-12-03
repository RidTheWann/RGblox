---
type: llm
---

PASS if the agent loads `animation` (or calls `anim_build`) with the `brawler` pack or the matching generators and the `snappy` style as a dry run, reports each clip's QA grade and markers (for example `Hit`, `Hit1`-`Hit3`), names the output path (such as `src/shared/Animations/BrawlerAnims.model.json`), and mentions that the clips must be published in Studio before live servers can play them.
FAIL if it writes files, calls `studio_push`, hand-writes raw `Instance.new("Keyframe")` loops instead of using `anim_build`, or claims the animations were verified playing in Studio.
