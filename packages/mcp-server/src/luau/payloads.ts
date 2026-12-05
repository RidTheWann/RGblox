/**
 * Luau payloads RGblox sends through Studio's `execute_luau` (Edit datamodel).
 *
 * Safety rules (threat model T11):
 * - The Luau code is static. All data (paths, names, sources, values) travels as ONE JSON document inside a
 *   long-bracket string whose level is chosen so its closing bracket never occurs in the data.
 * - Every payload returns exactly one string, wrapped in sentinels, because execute_luau returns only its first value.
 */

export const PAYLOAD_VERSION = 1;
export const RESULT_OPEN = "RGBLOX<<";
export const RESULT_CLOSE = ">>RGBLOX";

export type PayloadKind = "probe" | "apply" | "capture" | "selftest";

/** Choose a long-bracket level that cannot be closed by the data. */
export function longString(data: string): string {
  let level = 0;
  // The first closing bracket must be the one we append: it may not occur inside the data, nor straddle the end of
  // the data (data ending in "]" or "]=" would let the closer start early). Found by the fuzz test.
  for (;;) {
    const close = "]" + "=".repeat(level) + "]";
    if ((data + close).indexOf(close) === data.length) break;
    level++;
  }
  const eq = "=".repeat(level);
  // Luau drops one newline directly after the opening bracket; add one so a leading newline in the data survives.
  const lead = data.startsWith("\n") || data.startsWith("\r") ? "\n" : "";
  return `[${eq}[${lead}${data}]${eq}]`;
}

export function payloadHeader(kind: PayloadKind, plan: string | undefined, extra = ""): string {
  return `-- rgblox:payload v${PAYLOAD_VERSION} kind=${kind}${plan ? ` plan=${plan}` : ""}${extra ? " " + extra : ""}\n`;
}

/** Shared helpers. Kept small; each function is exercised by the Lune-backed tests. */
export const PRELUDE = String.raw`
local HttpService = game:GetService("HttpService")
local MARKER = "RGbloxManaged"
local function jsonEncode(v) return HttpService:JSONEncode(v) end
local function jsonDecode(s) return HttpService:JSONDecode(s) end
local function done(v) return "${RESULT_OPEN}" .. jsonEncode(v) .. "${RESULT_CLOSE}" end

local function hex32(h)
	return string.format("%04x%04x", bit32.rshift(h, 16), bit32.band(h, 0xFFFF))
end
local function contentHash(s)
	local h1, h2 = 0x811C9DC5, 5381
	local n = #s
	local i = 1
	while i <= n do
		local j = math.min(i + 3999, n)
		local bytes = { string.byte(s, i, j) }
		for k = 1, #bytes do
			local c = bytes[k]
			h1 = bit32.bxor(h1, c)
			h1 = (h1 * 403 + bit32.lshift(h1, 24)) % 4294967296
			h2 = bit32.bxor((h2 * 33) % 4294967296, c)
		end
		i = j + 1
	end
	return hex32(h1) .. hex32(h2) .. ":" .. tostring(n)
end

local function childNamed(parent, name)
	local found, count = nil, 0
	for _, c in ipairs(parent:GetChildren()) do
		if c.Name == name then
			count += 1
			if not found then found = c end
		end
	end
	if count > 1 then error("ambiguous path: " .. count .. " children named '" .. name .. "' under " .. parent:GetFullName(), 0) end
	return found
end

-- Read-only resolution: never creates services.
local function find(path)
	local cur = game
	for i, seg in ipairs(path) do
		local nxt = childNamed(cur, seg)
		if not nxt and i == 1 then
			local ok, svc = pcall(function() return game:FindService(seg) end)
			if ok then nxt = svc end
		end
		if not nxt then return nil end
		cur = nxt
	end
	return cur
end

-- Resolution for writes: services may be created with GetService.
local function resolve(path)
	local cur = game
	for i, seg in ipairs(path) do
		local nxt = childNamed(cur, seg)
		if not nxt and i == 1 then
			local ok, svc = pcall(function() return game:GetService(seg) end)
			if ok then nxt = svc end
		end
		if not nxt then error("not found: " .. table.concat(path, "."), 0) end
		cur = nxt
	end
	return cur
end

local function enc(v)
	local t = typeof(v)
	if t == "nil" then return nil end
	if t == "boolean" or t == "string" then return v end
	if t == "number" then
		if v ~= v or v == math.huge or v == -math.huge then return { Special = tostring(v) } end
		return v
	end
	if t == "Vector3" then return { Vector3 = { v.X, v.Y, v.Z } } end
	if t == "Vector2" then return { Vector2 = { v.X, v.Y } } end
	if t == "Color3" then return { Color3 = { v.R, v.G, v.B } } end
	if t == "UDim" then return { UDim = { v.Scale, v.Offset } } end
	if t == "UDim2" then return { UDim2 = { { v.X.Scale, v.X.Offset }, { v.Y.Scale, v.Y.Offset } } } end
	if t == "EnumItem" then return { Enum = v.Value, EnumName = v.Name } end
	if t == "BrickColor" then return { BrickColor = v.Number } end
	if t == "NumberRange" then return { NumberRange = { v.Min, v.Max } } end
	if t == "Rect" then return { Rect = { { v.Min.X, v.Min.Y }, { v.Max.X, v.Max.Y } } } end
	if t == "NumberSequence" then
		local kps = {}
		for _, kp in ipairs(v.Keypoints) do
			table.insert(kps, { Time = kp.Time, Value = kp.Value, Envelope = kp.Envelope })
		end
		return { NumberSequence = kps }
	end
	if t == "ColorSequence" then
		local kps = {}
		for _, kp in ipairs(v.Keypoints) do
			table.insert(kps, { Time = kp.Time, Color = { kp.Value.R, kp.Value.G, kp.Value.B } })
		end
		return { ColorSequence = kps }
	end
	if t == "Font" then return { Font = { family = v.Family, weight = v.Weight.Name, style = v.Style.Name } } end
	if t == "PhysicalProperties" then
		return { PhysicalProperties = { Density = v.Density, Friction = v.Friction, Elasticity = v.Elasticity, FrictionWeight = v.FrictionWeight, ElasticityWeight = v.ElasticityWeight } }
	end
	if t == "CFrame" then
		local c = { v:GetComponents() }
		return { CFrame = { position = { c[1], c[2], c[3] }, orientation = { { c[4], c[5], c[6] }, { c[7], c[8], c[9] }, { c[10], c[11], c[12] } } } }
	end
	if t == "Instance" then return { Ref = v:GetFullName() } end
	return { Unsupported = t }
end

local function enumFor(cur, v)
	local typeName = string.match(tostring(cur), "Enum%.(%w+)%.")
	local enumType = typeName and Enum[typeName]
	if not enumType then error("cannot resolve enum type of " .. tostring(cur), 0) end
	if type(v) == "string" then return enumType[v] end
	for _, item in ipairs(enumType:GetEnumItems()) do
		if item.Value == v then return item end
	end
	error("no item " .. tostring(v) .. " in enum " .. typeName, 0)
end

local function cframeFrom(v)
	if v.position then
		local p, o = v.position, v.orientation
		return CFrame.new(p[1], p[2], p[3], o[1][1], o[1][2], o[1][3], o[2][1], o[2][2], o[2][3], o[3][1], o[3][2], o[3][3])
	end
	return CFrame.new(table.unpack(v))
end

-- Decode a Rojo-style JSON value for property 'prop' of 'inst' (attributes pass inst = nil).
local function dec(inst, prop, v)
	local cur, curType = nil, nil
	if inst then
		local ok, c = pcall(function() return inst[prop] end)
		if ok then cur = c; curType = typeof(c) end
	end
	if type(v) ~= "table" then
		if curType == "EnumItem" and (type(v) == "string" or type(v) == "number") then return enumFor(cur, v) end
		if curType == "BrickColor" then return BrickColor.new(v) end
		return v
	end
	if v.Remove == true then return nil end
	if v.String ~= nil then return v.String end
	if v.Bool ~= nil then return v.Bool end
	if v.Float64 ~= nil then return v.Float64 end
	if v.Float32 ~= nil then return v.Float32 end
	if v.Int32 ~= nil then return v.Int32 end
	if v.Int64 ~= nil then return v.Int64 end
	if v.Vector3 then return Vector3.new(v.Vector3[1], v.Vector3[2], v.Vector3[3]) end
	if v.Vector2 then return Vector2.new(v.Vector2[1], v.Vector2[2]) end
	if v.Color3 then return Color3.new(v.Color3[1], v.Color3[2], v.Color3[3]) end
	if v.Color3uint8 then return Color3.fromRGB(v.Color3uint8[1], v.Color3uint8[2], v.Color3uint8[3]) end
	if v.UDim then return UDim.new(v.UDim[1], v.UDim[2]) end
	if v.UDim2 then return UDim2.new(v.UDim2[1][1], v.UDim2[1][2], v.UDim2[2][1], v.UDim2[2][2]) end
	if v.NumberRange then return NumberRange.new(v.NumberRange[1], v.NumberRange[2]) end
	if v.Rect then
		local r = v.Rect
		if type(r[1]) == "number" then return Rect.new(r[1], r[2], r[3], r[4]) end
		return Rect.new(r[1][1], r[1][2], r[2][1], r[2][2])
	end
	if v.NumberSequence ~= nil then
		if type(v.NumberSequence) == "number" then return NumberSequence.new(v.NumberSequence) end
		local kps = {}
		for _, kp in ipairs(v.NumberSequence.keypoints or v.NumberSequence) do
			table.insert(kps, NumberSequenceKeypoint.new(kp.Time or kp.time, kp.Value or kp.value, kp.Envelope or kp.envelope or 0))
		end
		return NumberSequence.new(kps)
	end
	if v.ColorSequence ~= nil then
		local cs = v.ColorSequence
		if cs.Color3 then return ColorSequence.new(Color3.new(cs.Color3[1], cs.Color3[2], cs.Color3[3])) end
		local kps = {}
		for _, kp in ipairs(cs.keypoints or cs) do
			local c = kp.Color or kp.color
			table.insert(kps, ColorSequenceKeypoint.new(kp.Time or kp.time, Color3.new(c[1], c[2], c[3])))
		end
		return ColorSequence.new(kps)
	end
	if v.PhysicalProperties then
		local p = v.PhysicalProperties
		return PhysicalProperties.new(p.Density, p.Friction, p.Elasticity, p.FrictionWeight or 1, p.ElasticityWeight or 1)
	end
	if v.BrickColor ~= nil then return BrickColor.new(v.BrickColor) end
	if v.CFrame then return cframeFrom(v.CFrame) end
	if type(v.Font) == "table" or (curType == "Font" and v.family) then
		local f = v.Font or v
		return Font.new(f.family, Enum.FontWeight[f.weight or "Regular"], Enum.FontStyle[f.style or "Normal"])
	end
	if v.Enum ~= nil then
		if curType ~= "EnumItem" then error("property " .. prop .. " is not an enum", 0) end
		return enumFor(cur, v.Enum)
	end
	if curType == "Vector3" then return Vector3.new(v[1], v[2], v[3]) end
	if curType == "Vector2" then return Vector2.new(v[1], v[2]) end
	if curType == "Color3" then return Color3.new(v[1], v[2], v[3]) end
	if curType == "UDim" then return UDim.new(v[1], v[2]) end
	if curType == "UDim2" then return UDim2.new(v[1][1], v[1][2], v[2][1], v[2][2]) end
	if curType == "NumberRange" then return NumberRange.new(v[1], v[2]) end
	if curType == "Rect" then
		if type(v[1]) == "number" then return Rect.new(v[1], v[2], v[3], v[4]) end
		return Rect.new(v[1][1], v[1][2], v[2][1], v[2][2])
	end
	if curType == "PhysicalProperties" then
		return PhysicalProperties.new(v.Density, v.Friction, v.Elasticity, v.FrictionWeight or 1, v.ElasticityWeight or 1)
	end
	if curType == "CFrame" then return cframeFrom(v) end
	error("cannot decode value for " .. tostring(prop) .. " (current type " .. tostring(curType) .. ")", 0)
end

local function setSource(inst, src, isNew)
	if not isNew then
		local okSes, ses = pcall(function() return game:GetService("ScriptEditorService") end)
		if okSes and ses then
			local ok = pcall(function() ses:UpdateSourceAsync(inst, function() return src end) end)
			if ok then return "ScriptEditorService" end
		end
	end
	inst.Source = src
	return "Source"
end

local function applyFields(inst, op, isNew)
	if op.props then
		for k, v in pairs(op.props) do inst[k] = dec(inst, k, v) end
	end
	if op.rc then inst.RunContext = Enum.RunContext[op.rc] end
	if op.attrs then
		for k, v in pairs(op.attrs) do inst:SetAttribute(k, dec(nil, k, v)) end
	end
	local how = nil
	if op.src then how = setSource(inst, op.src, isNew) end
	if op.mark then inst:SetAttribute(MARKER, true) end
	return how
end
`;

const PROBE_BODY = String.raw`
local data = jsonDecode(DATA)
local out = { v = 1, kind = "probe", nodes = {}, missingRoots = {}, truncated = false, errors = {} }
local want = {}
for _, w in ipairs(data.want or {}) do want[table.concat(w.p, "\31")] = w.props end
local count = 0
local seen = {}

local function record(inst, path)
	local rec = { p = path, c = inst.ClassName }
	if inst:IsA("LuaSourceContainer") then
		local ok, src = pcall(function() return inst.Source end)
		rec.h = ok and contentHash(src) or "unreadable"
		if inst:IsA("Script") then
			local okRc, rc = pcall(function() return inst.RunContext end)
			if okRc and rc then rec.rc = rc.Name end
		end
	end
	local okA, attrs = pcall(function() return inst:GetAttributes() end)
	if okA and attrs then
		local a, any = {}, false
		for k, v in pairs(attrs) do
			if k == MARKER then rec.m = (v == true) else a[k] = enc(v); any = true end
		end
		if any then rec.a = a end
	end
	local wp = want[table.concat(path, "\31")]
	if wp then
		local pr, any = {}, false
		for _, name in ipairs(wp) do
			local ok, v = pcall(function() return inst[name] end)
			if ok then pr[name] = enc(v); any = true else pr[name] = { Unreadable = true }; any = true end
		end
		if any then rec.pr = pr end
	end
	return rec
end

local function visit(inst, path, depth)
	local key = table.concat(path, "\31")
	if seen[key] then return end
	seen[key] = true
	count += 1
	if count > data.maxNodes then out.truncated = true; return end
	local rec = record(inst, path)
	table.insert(out.nodes, rec)
	if depth >= data.maxDepth then rec.cut = true; return end
	local names = {}
	for _, c in ipairs(inst:GetChildren()) do names[c.Name] = (names[c.Name] or 0) + 1 end
	for _, c in ipairs(inst:GetChildren()) do
		if out.truncated then return end
		local cp = table.clone(path)
		table.insert(cp, c.Name)
		if names[c.Name] > 1 then
			local r = record(c, cp)
			r.dup = names[c.Name]
			table.insert(out.nodes, r)
			count += 1
		else
			visit(c, cp, depth + 1)
		end
	end
end

for _, root in ipairs(data.roots or {}) do
	local ok, inst = pcall(find, root)
	if not ok then table.insert(out.errors, { p = root, err = tostring(inst) })
	elseif inst == nil then table.insert(out.missingRoots, root)
	else visit(inst, root, 0) end
end
for _, point in ipairs(data.points or {}) do
	local ok, inst = pcall(find, point)
	if ok and inst then
		local key = table.concat(point, "\31")
		if not seen[key] then seen[key] = true; table.insert(out.nodes, record(inst, point)) end
	end
end
for _, svcName in ipairs(data.scanServices or {}) do
	local ok, svc = pcall(find, { svcName })
	if ok and svc then
		for _, c in ipairs(svc:GetChildren()) do
			if c:GetAttribute(MARKER) == true then
				local p = { svcName, c.Name }
				if not seen[table.concat(p, "\31")] then visit(c, p, 1) end
			end
		end
	end
end
local okPlace, placeId = pcall(function() return game.PlaceId end)
out.placeId = okPlace and placeId or 0
return done(out)
`;

const APPLY_BODY = String.raw`
local data = jsonDecode(DATA)
local out = { v = 1, kind = "apply", plan = data.plan, chunk = data.chunk, results = {}, recording = false }
local CHS = nil
pcall(function() CHS = game:GetService("ChangeHistoryService") end)
local rec = nil
if CHS then pcall(function() rec = CHS:TryBeginRecording("RGblox push " .. data.plan, "RGblox push " .. data.plan) end) end
out.recording = rec ~= nil
local touched = {}

local function runOp(op)
	if op.k == "create" then
		local parent = resolve(op.parent)
		if childNamed(parent, op.name) then error("already exists: " .. op.name .. " under " .. parent:GetFullName(), 0) end
		local inst = Instance.new(op.c)
		inst.Name = op.name
		local how = applyFields(inst, op, true)
		inst.Parent = parent
		table.insert(touched, inst)
		return how
	elseif op.k == "update" then
		local inst = resolve(op.p)
		if op.c and inst.ClassName ~= op.c then error("class changed: expected " .. op.c .. ", found " .. inst.ClassName, 0) end
		if op.expect then
			local ok, src = pcall(function() return inst.Source end)
			local h = ok and contentHash(src) or "unreadable"
			if h ~= op.expect then error("changed since plan: live hash " .. h .. " ~= " .. op.expect, 0) end
		end
		table.insert(touched, inst)
		return applyFields(inst, op, false)
	elseif op.k == "delete" then
		local inst = resolve(op.p)
		if not data.allowDeleteUnmanaged and inst:GetAttribute(MARKER) ~= true then
			error("refusing to delete unmanaged instance " .. inst:GetFullName(), 0)
		end
		inst:Destroy()
		return nil
	end
	error("unknown op " .. tostring(op.k), 0)
end

for _, op in ipairs(data.ops) do
	local ok, res = pcall(runOp, op)
	local r = { i = op.i, ok = ok }
	if ok then
		if res then r.via = res end
	else
		r.err = tostring(res)
	end
	table.insert(out.results, r)
	if not ok and data.stopOnError then break end
end

-- Bind Rojo refs the way rojo build does: an attribute Rojo_Target_<Prop> names the Rojo_Id of the instance the
-- property points at. Each scope (the touched instance's ancestor just below its service) is bound whole, so a ref
-- whose target landed in an earlier chunk or push still resolves.
local scopes = {}
for _, inst in ipairs(touched) do
	if inst.Parent then
		local cur = inst
		while cur.Parent and cur.Parent ~= game and cur.Parent.Parent ~= game do cur = cur.Parent end
		scopes[cur] = true
	end
end
out.refs = 0
for root in pairs(scopes) do
	local all = root:GetDescendants()
	table.insert(all, root)
	local byId = {}
	for _, d in ipairs(all) do
		local id = d:GetAttribute("Rojo_Id")
		if type(id) == "string" and byId[id] == nil then byId[id] = d end
	end
	for _, d in ipairs(all) do
		for k, v in pairs(d:GetAttributes()) do
			if type(v) == "string" and string.sub(k, 1, 12) == "Rojo_Target_" and byId[v] then
				local target = byId[v]
				local okSet = pcall(function()
					if d[string.sub(k, 13)] ~= target then d[string.sub(k, 13)] = target end
				end)
				if okSet then out.refs = out.refs + 1 end
			end
		end
	end
end

if CHS and rec then
	pcall(function() CHS:FinishRecording(rec, Enum.FinishRecordingOperation.Commit) end)
end
return done(out)
`;

const CAPTURE_BODY = String.raw`
local data = jsonDecode(DATA)
local out = { v = 1, kind = "capture", nodes = {}, missing = {}, truncated = false }
local count = 0

local function propsFor(inst, extra)
	local names = {}
	for _, n in ipairs(extra or {}) do names[n] = true end
	for _, entry in ipairs(data.propsByClass or {}) do
		local ok, isA = pcall(function() return inst:IsA(entry.class) end)
		if ok and isA then for _, n in ipairs(entry.props) do names[n] = true end end
	end
	local pr, any = {}, false
	for n in pairs(names) do
		local ok, v = pcall(function() return inst[n] end)
		if ok and v ~= nil then pr[n] = enc(v); any = true end
	end
	return any and pr or nil
end

local function capture(inst, path, depth, includeChildren, extraProps)
	count += 1
	if count > data.maxNodes then out.truncated = true; return end
	local rec = { p = path, c = inst.ClassName }
	if inst:IsA("LuaSourceContainer") then
		local ok, src = pcall(function() return inst.Source end)
		if ok then rec.src = src; rec.h = contentHash(src) else rec.h = "unreadable" end
		if inst:IsA("Script") then
			local okRc, rc = pcall(function() return inst.RunContext end)
			if okRc and rc then rec.rc = rc.Name end
		end
	end
	local okA, attrs = pcall(function() return inst:GetAttributes() end)
	if okA and attrs then
		local a, any = {}, false
		for k, v in pairs(attrs) do
			if k == MARKER then rec.m = (v == true) else a[k] = enc(v); any = true end
		end
		if any then rec.a = a end
	end
	if data.withProps or extraProps then rec.pr = propsFor(inst, extraProps) end
	table.insert(out.nodes, rec)
	if not includeChildren or depth >= data.maxDepth then return end
	local names = {}
	for _, c in ipairs(inst:GetChildren()) do names[c.Name] = (names[c.Name] or 0) + 1 end
	for _, c in ipairs(inst:GetChildren()) do
		if out.truncated then return end
		local cp = table.clone(path)
		table.insert(cp, c.Name)
		if names[c.Name] > 1 then
			table.insert(out.nodes, { p = cp, c = c.ClassName, dup = names[c.Name] })
		else
			capture(c, cp, depth + 1, true)
		end
	end
end

for _, t in ipairs(data.targets or {}) do
	local ok, inst = pcall(find, t.p)
	if not ok or inst == nil then table.insert(out.missing, t.p)
	else capture(inst, t.p, 0, t.subtree == true, t.props) end
end
return done(out)
`;

function build(kind: PayloadKind, plan: string | undefined, body: string, data: unknown, extra = ""): string {
  const json = JSON.stringify(data);
  return payloadHeader(kind, plan, extra) + "local DATA = " + longString(json) + "\n" + PRELUDE + body;
}

export interface ProbeRequest {
  roots: string[][];
  points: string[][];
  want: Array<{ p: string[]; props: string[] }>;
  scanServices: string[];
  maxNodes: number;
  maxDepth: number;
}

export function probePayload(req: ProbeRequest): string {
  return build("probe", undefined, PROBE_BODY, req);
}

export interface WireOp {
  i: number;
  k: "create" | "update" | "delete";
  p: string[];
  parent?: string[];
  name?: string;
  c?: string;
  props?: Record<string, unknown>;
  attrs?: Record<string, unknown>;
  src?: string;
  rc?: string;
  mark?: boolean;
  expect?: string;
}

export interface ApplyRequest {
  plan: string;
  chunk: string;
  ops: WireOp[];
  allowDeleteUnmanaged: boolean;
  stopOnError: boolean;
}

export function applyPayload(req: ApplyRequest): string {
  return build("apply", req.plan, APPLY_BODY, req, `chunk=${req.chunk} ops=${req.ops.length}`);
}

export interface CaptureRequest {
  targets: Array<{ p: string[]; subtree: boolean; props?: string[] }>;
  withProps: boolean;
  propsByClass: Array<{ class: string; props: string[] }>;
  maxNodes: number;
  maxDepth: number;
}

export function capturePayload(req: CaptureRequest, purpose: string): string {
  return build("capture", undefined, CAPTURE_BODY, req, `purpose=${purpose}`);
}

export class PayloadResultError extends Error {
  readonly raw: string;
  constructor(message: string, raw: string) {
    super(message);
    this.raw = raw;
  }
}

/** Extract the JSON result from execute_luau output, tolerating prefixes and JSON-quoted strings. */
export function parsePayloadResult<T = Record<string, unknown>>(text: string): T {
  const tryExtract = (s: string): T | undefined => {
    const a = s.indexOf(RESULT_OPEN);
    const b = s.lastIndexOf(RESULT_CLOSE);
    if (a < 0 || b < a) return undefined;
    return JSON.parse(s.slice(a + RESULT_OPEN.length, b)) as T;
  };
  try {
    const direct = tryExtract(text);
    if (direct !== undefined) return direct;
  } catch {
    // fall through: maybe the whole output is a JSON-quoted string
  }
  try {
    const unquoted = JSON.parse(text);
    if (typeof unquoted === "string") {
      const r = tryExtract(unquoted);
      if (r !== undefined) return r;
    }
  } catch {
    // not JSON
  }
  const snippet = text.length > 400 ? text.slice(0, 400) + "..." : text;
  throw new PayloadResultError(`execute_luau did not return an RGblox result. Output: ${snippet}`, text);
}

/** Static bodies exported for the guard hook, which checks that a payload is byte-identical to RGblox's code. */
export const PROBE_BODY_FOR_GUARD = PROBE_BODY;
export const APPLY_BODY_FOR_GUARD = APPLY_BODY;
export const CAPTURE_BODY_FOR_GUARD = CAPTURE_BODY;
