--!strict
-- Shop catalogue shared by the shop menu and the server. Pure module: no engine calls, so it can be unit-tested in
-- Lune (tests/ShopItems.spec.luau).
export type Item = {
	id: string,
	name: string,
	price: number,
}

local ShopItems = {}

ShopItems.list = {
	{ id = "speed-coil", name = "Speed Coil", price = 150 },
	{ id = "gravity-coil", name = "Gravity Coil", price = 250 },
	{ id = "trail", name = "Rainbow Trail", price = 400 },
} :: { Item }

function ShopItems.get(id: string): Item?
	for _, item in ShopItems.list do
		if item.id == id then
			return item
		end
	end
	return nil
end

function ShopItems.canAfford(coins: number, id: string): boolean
	local item = ShopItems.get(id)
	return item ~= nil and coins >= item.price
end

return ShopItems
