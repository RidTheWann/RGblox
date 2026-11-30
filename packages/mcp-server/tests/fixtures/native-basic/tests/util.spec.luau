-- Lune unit test for a pure module (no Roblox APIs needed).
local Util = require("../src/shared/Util")
assert(Util.add(2, 3) == 5, "add should sum")
print("util.spec ok")
