---
type: llm
---

PASS if the response specifies declarative `Lighting` properties (`ClockTime`, `Brightness`, `EnvironmentDiffuseScale`, `EnvironmentSpecularScale`, `GlobalShadows`), an `Atmosphere` object, and restrained `BloomEffect` (`Threshold >= 0.9`) + `ColorCorrectionEffect` without pushing unapproved changes to Studio.
FAIL if it relies solely on deprecated `FogStart`/`FogEnd` without `Atmosphere` or pushes to Studio unasked.
