--!strict
-- Lune unit test for the shared shop catalogue. Run by verify_static (step "tests").
local ShopItems = require("../src/shared/ShopItems")

local coil = ShopItems.get("speed-coil")
assert(coil ~= nil and coil.price == 150, "speed-coil should cost 150")
assert(ShopItems.get("missing") == nil, "unknown ids return nil")
assert(ShopItems.canAfford(150, "speed-coil"), "exact price is affordable")
assert(not ShopItems.canAfford(149, "speed-coil"), "one coin short is not affordable")
assert(not ShopItems.canAfford(1000, "missing"), "unknown ids are never affordable")
print("ShopItems.spec ok")
