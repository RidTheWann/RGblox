--!strict
-- Lune unit test for a pure module. Run by verify_static (step "tests").
local Greeting = require("../src/shared/Greeting")

assert(Greeting.format("Ana") == "Hello, Ana!", "format should greet by name")
print("greeting.spec ok")
