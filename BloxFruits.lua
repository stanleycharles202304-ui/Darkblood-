--[[
    DARKBLOOD • Blox Fruits
    Single-file script. No external libraries required.
    Executor-agnostic: optional exploit functions are feature-guarded.

    Features:
      - Auto Farm Nearest (teleport onto nearest alive enemy + attack)
      - Auto Farm Lock (hold a fixed farm spot, pull nearest in range)
      - Fast Attack (spam tool activation)
      - No-Clip while farming
      - Devil Fruit ESP + Auto Pickup
      - Chest Farm
      - Enemy ESP (name / HP / distance)
      - Auto Stats (dump points into chosen stat)
      - Island Teleports (fill your own coords once)
      - Anti-AFK
      - Draggable dark GUI with live status

    Everything game-specific that can drift between updates is marked // FILL:
--]]

----------------------------------------------------------------------
-- SERVICES
----------------------------------------------------------------------
local Players          = game:GetService("Players")
local RunService       = game:GetService("RunService")
local ReplicatedStorage= game:GetService("ReplicatedStorage")
local UserInputService  = game:GetService("UserInputService")
local VirtualUser      = game:GetService("VirtualUser")
local Workspace        = game:GetService("Workspace")

local LocalPlayer = Players.LocalPlayer

----------------------------------------------------------------------
-- STATE / SETTINGS
----------------------------------------------------------------------
local State = {
    AutoFarmNearest = false,
    AutoFarmLock    = false,
    FastAttack      = false,
    NoClip          = false,
    FruitESP        = false,
    AutoPickupFruit = false,
    ChestFarm       = false,
    EnemyESP        = false,
    AutoStats       = false,
    AntiAFK         = true,
}

local Config = {
    FarmHeight   = 15,       -- studs above the enemy (avoid their melee)
    FarmRange    = 2000,     -- max distance to consider an enemy
    AttackDelay  = 0.08,     -- seconds between tool activations
    LockCFrame   = nil,      -- set with "Set Lock Spot" button
    StatToMax    = "Melee",  -- Melee / Defense / Sword / Gun / "Devil Fruit"
    ESPColor     = Color3.fromRGB(255, 60, 60),
    FruitColor   = Color3.fromRGB(120, 255, 120),
}

----------------------------------------------------------------------
-- CHARACTER HELPERS
----------------------------------------------------------------------
local function getChar()
    local c = LocalPlayer.Character
    if not c then return nil end
    return c
end

local function getHRP()
    local c = getChar()
    if not c then return nil end
    return c:FindFirstChild("HumanoidRootPart")
end

local function getHum()
    local c = getChar()
    if not c then return nil end
    return c:FindFirstChildOfClass("Humanoid")
end

-- Equip first usable Tool (weapon). Returns the tool or nil.
local function equipWeapon()
    local c = getChar()
    if not c then return nil end
    local tool = c:FindFirstChildOfClass("Tool")
    if tool then return tool end

    local bp = LocalPlayer:FindFirstChildOfClass("Backpack")
    if bp then
        -- prefer something that looks like a melee/sword/gun; else first tool
        local firstTool
        for _, t in ipairs(bp:GetChildren()) do
            if t:IsA("Tool") then
                firstTool = firstTool or t
                local lname = t.Name:lower()
                if lname:find("sword") or lname:find("fist") or lname:find("gun")
                   or lname:find("katana") or lname:find("blade") then
                    local hum = getHum()
                    if hum then hum:EquipTool(t) end
                    return t
                end
            end
        end
        if firstTool then
            local hum = getHum()
            if hum then hum:EquipTool(firstTool) end
            return firstTool
        end
    end
    return nil
end

----------------------------------------------------------------------
-- ENEMY SCANNING  (version-resilient: reads workspace.Enemies live)
----------------------------------------------------------------------
-- // FILL (verify once): confirm enemies live under workspace.Enemies.
--    Run in console:  for _,v in ipairs(workspace.Enemies:GetChildren()) do print(v.Name) end
--    If the folder is named differently, change ENEMY_FOLDER below.
local ENEMY_FOLDER = "Enemies"

local function enemyFolder()
    return Workspace:FindFirstChild(ENEMY_FOLDER)
end

local function isAlive(model)
    local hum = model:FindFirstChildOfClass("Humanoid")
    local hrp = model:FindFirstChild("HumanoidRootPart")
    return hum and hrp and hum.Health > 0
end

local function nearestEnemy()
    local folder = enemyFolder()
    local hrp = getHRP()
    if not folder or not hrp then return nil end

    local best, bestDist = nil, Config.FarmRange
    for _, m in ipairs(folder:GetChildren()) do
        if m:IsA("Model") and isAlive(m) then
            local ehrp = m:FindFirstChild("HumanoidRootPart")
            local d = (ehrp.Position - hrp.Position).Magnitude
            if d < bestDist then
                best, bestDist = m, d
            end
        end
    end
    return best
end

----------------------------------------------------------------------
-- ATTACK  (teleport onto target + spam activation; engine does damage)
----------------------------------------------------------------------
local function attack(enemy)
    local hrp = getHRP()
    local hum = getHum()
    local ehrp = enemy and enemy:FindFirstChild("HumanoidRootPart")
    if not hrp or not hum or not ehrp then return end

    -- position above/behind the enemy so their hits mostly miss
    hrp.CFrame = ehrp.CFrame * CFrame.new(0, Config.FarmHeight, 0)
    hrp.Velocity = Vector3.new(0, 0, 0)

    local tool = equipWeapon()
    if tool then
        pcall(function() tool:Activate() end)
    end
end

----------------------------------------------------------------------
-- NO-CLIP
----------------------------------------------------------------------
local noclipConn
local function setNoClip(on)
    if on and not noclipConn then
        noclipConn = RunService.Stepped:Connect(function()
            if not (State.NoClip or State.AutoFarmNearest or State.AutoFarmLock) then return end
            local c = getChar()
            if not c then return end
            for _, p in ipairs(c:GetDescendants()) do
                if p:IsA("BasePart") and p.CanCollide then
                    p.CanCollide = false
                end
            end
        end)
    elseif (not on) and noclipConn then
        noclipConn:Disconnect()
        noclipConn = nil
    end
end

----------------------------------------------------------------------
-- DEVIL FRUIT ESP + AUTO PICKUP
----------------------------------------------------------------------
-- Devil fruits on the ground are models that contain a "Handle" part and
-- whose name ends with "Fruit" (e.g. "Flame-Fruit"). We scan workspace live.
-- // FILL (verify once): print ground fruit names while one is spawned:
--    for _,v in ipairs(workspace:GetChildren()) do
--        if v:FindFirstChild("Handle") and v.Name:lower():find("fruit") then print(v.Name) end
--    end
local function groundFruits()
    local out = {}
    for _, v in ipairs(Workspace:GetChildren()) do
        if v:IsA("Model") and v:FindFirstChild("Handle") and v.Name:lower():find("fruit") then
            table.insert(out, v)
        end
    end
    return out
end

local fruitHighlights = {}
local function clearFruitESP()
    for _, h in pairs(fruitHighlights) do
        if h then h:Destroy() end
    end
    fruitHighlights = {}
end

local function updateFruitESP()
    if not State.FruitESP then clearFruitESP() return end
    local present = {}
    for _, fruit in ipairs(groundFruits()) do
        present[fruit] = true
        if not fruitHighlights[fruit] then
            local hl = Instance.new("Highlight")
            hl.FillColor = Config.FruitColor
            hl.OutlineColor = Color3.new(1, 1, 1)
            hl.FillTransparency = 0.4
            hl.Adornee = fruit
            hl.Parent = fruit
            fruitHighlights[fruit] = hl
        end
    end
    for fruit, hl in pairs(fruitHighlights) do
        if not present[fruit] then
            if hl then hl:Destroy() end
            fruitHighlights[fruit] = nil
        end
    end
end

local function autoPickupFruit()
    if not State.AutoPickupFruit then return end
    local hrp = getHRP()
    if not hrp then return end
    for _, fruit in ipairs(groundFruits()) do
        local handle = fruit:FindFirstChild("Handle")
        if handle then
            if typeof(firetouchinterest) == "function" then
                -- cleanest pickup: fire the touch on the pickup prompt part
                firetouchinterest(hrp, handle, 0)
                firetouchinterest(hrp, handle, 1)
            else
                -- fallback: walk the character onto it briefly
                hrp.CFrame = handle.CFrame
            end
        end
    end
end

----------------------------------------------------------------------
-- CHEST FARM
----------------------------------------------------------------------
-- Chests are models named Chest1 / Chest2 / Chest3 with a Handle/Hitbox.
-- // FILL (verify once): print chest names:
--    for _,v in ipairs(workspace:GetDescendants()) do
--        if v:IsA("Model") and v.Name:lower():find("chest") then print(v.Name, v:GetFullName()) end
--    end
local function chestFarm()
    if not State.ChestFarm then return end
    local hrp = getHRP()
    if not hrp then return end
    for _, v in ipairs(Workspace:GetDescendants()) do
        if v:IsA("Model") and v.Name:lower():find("chest") then
            local hit = v:FindFirstChild("Hitbox") or v:FindFirstChild("Handle") or v:FindFirstChildWhichIsA("BasePart")
            if hit then
                if typeof(firetouchinterest) == "function" then
                    firetouchinterest(hrp, hit, 0)
                    firetouchinterest(hrp, hit, 1)
                else
                    hrp.CFrame = hit.CFrame
                end
            end
        end
    end
end

----------------------------------------------------------------------
-- ENEMY ESP
----------------------------------------------------------------------
local enemyHighlights = {}
local function clearEnemyESP()
    for _, data in pairs(enemyHighlights) do
        if data.hl then data.hl:Destroy() end
        if data.bb then data.bb:Destroy() end
    end
    enemyHighlights = {}
end

local function updateEnemyESP()
    if not State.EnemyESP then clearEnemyESP() return end
    local folder = enemyFolder()
    local hrp = getHRP()
    if not folder or not hrp then return end

    local present = {}
    for _, m in ipairs(folder:GetChildren()) do
        if m:IsA("Model") and isAlive(m) then
            present[m] = true
            local ehrp = m:FindFirstChild("HumanoidRootPart")
            local hum  = m:FindFirstChildOfClass("Humanoid")
            if not enemyHighlights[m] then
                local hl = Instance.new("Highlight")
                hl.FillColor = Config.ESPColor
                hl.OutlineColor = Color3.new(1,1,1)
                hl.FillTransparency = 0.6
                hl.Adornee = m
                hl.Parent = m

                local bb = Instance.new("BillboardGui")
                bb.Size = UDim2.new(0, 160, 0, 36)
                bb.StudsOffset = Vector3.new(0, 3.5, 0)
                bb.AlwaysOnTop = true
                bb.Adornee = ehrp
                bb.Parent = m

                local lbl = Instance.new("TextLabel")
                lbl.BackgroundTransparency = 1
                lbl.Size = UDim2.new(1, 0, 1, 0)
                lbl.Font = Enum.Font.GothamBold
                lbl.TextSize = 13
                lbl.TextColor3 = Color3.new(1,1,1)
                lbl.TextStrokeTransparency = 0
                lbl.Parent = bb

                enemyHighlights[m] = { hl = hl, bb = bb, lbl = lbl }
            end
            local data = enemyHighlights[m]
            if data and data.lbl then
                local d = math.floor((ehrp.Position - hrp.Position).Magnitude)
                local hp = hum and math.floor(hum.Health) or 0
                data.lbl.Text = string.format("%s\nHP %d • %dm", m.Name, hp, d)
            end
        end
    end
    for m, data in pairs(enemyHighlights) do
        if not present[m] then
            if data.hl then data.hl:Destroy() end
            if data.bb then data.bb:Destroy() end
            enemyHighlights[m] = nil
        end
    end
end

----------------------------------------------------------------------
-- AUTO STATS  (dumps free points into one stat via CommF_)
----------------------------------------------------------------------
-- Blox Fruits uses a single invoke remote: ReplicatedStorage.Remotes.CommF_
-- Adding stats: CommF_:InvokeServer("AddPoint", StatName, Amount)
-- // FILL (verify once): confirm the remote + arg name:
--    print(ReplicatedStorage.Remotes.CommF_)  -- should be a RemoteFunction
--    Valid StatName strings are typically: "Melee","Defense","Sword","Gun","Demon Fruit"
local function commF()
    local remotes = ReplicatedStorage:FindFirstChild("Remotes")
    if not remotes then return nil end
    return remotes:FindFirstChild("CommF_")
end

local function autoStats()
    if not State.AutoStats then return end
    local cf = commF()
    if not cf then return end
    -- // FILL: the stat string must match the game exactly (see note above)
    pcall(function()
        cf:InvokeServer("AddPoint", Config.StatToMax, 1)
    end)
end

----------------------------------------------------------------------
-- ISLAND TELEPORTS  (fill your own coords once — they differ per sea)
----------------------------------------------------------------------
-- // FILL: stand on each island and run:  print(game.Players.LocalPlayer.Character.HumanoidRootPart.Position)
--    then paste the Vector3 numbers below.
local Islands = {
    ["Spawn / Middle Island"] = Vector3.new(0, 0, 0),      -- FILL
    ["Marine Fortress"]       = Vector3.new(0, 0, 0),      -- FILL
    ["Skylands"]              = Vector3.new(0, 0, 0),      -- FILL
    ["Prison"]                = Vector3.new(0, 0, 0),      -- FILL
    ["Colosseum"]             = Vector3.new(0, 0, 0),      -- FILL
}

local function teleportTo(pos)
    local hrp = getHRP()
    if hrp and pos then
        hrp.CFrame = CFrame.new(pos)
    end
end

----------------------------------------------------------------------
-- ANTI-AFK
----------------------------------------------------------------------
LocalPlayer.Idled:Connect(function()
    if not State.AntiAFK then return end
    pcall(function()
        VirtualUser:CaptureController()
        VirtualUser:ClickButton2(Vector2.new())
    end)
end)

----------------------------------------------------------------------
-- MAIN LOOPS
----------------------------------------------------------------------
-- fast combat loop
task.spawn(function()
    while true do
        if State.AutoFarmNearest then
            local e = nearestEnemy()
            if e then attack(e) end
        elseif State.AutoFarmLock and Config.LockCFrame then
            local hrp = getHRP()
            local e = nearestEnemy()
            if e then
                attack(e)
            elseif hrp then
                hrp.CFrame = Config.LockCFrame
            end
        elseif State.FastAttack then
            local tool = getChar() and getChar():FindFirstChildOfClass("Tool")
            if tool then pcall(function() tool:Activate() end) end
        end
        task.wait(Config.AttackDelay)
    end
end)

-- slower utility loop
task.spawn(function()
    while true do
        pcall(updateFruitESP)
        pcall(autoPickupFruit)
        pcall(chestFarm)
        pcall(updateEnemyESP)
        pcall(autoStats)
        task.wait(0.5)
    end
end)

----------------------------------------------------------------------
-- GUI
----------------------------------------------------------------------
local gui = Instance.new("ScreenGui")
gui.Name = "DarkbloodBF"
gui.ResetOnSpawn = false
gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
-- parent to CoreGui if the executor allows it (survives respawn/teleport)
pcall(function()
    if gethui then
        gui.Parent = gethui()
    elseif syn and syn.protect_gui then
        syn.protect_gui(gui)
        gui.Parent = game:GetService("CoreGui")
    else
        gui.Parent = game:GetService("CoreGui")
    end
end)
if not gui.Parent then
    gui.Parent = LocalPlayer:WaitForChild("PlayerGui")
end

local function corner(inst, r)
    local c = Instance.new("UICorner")
    c.CornerRadius = UDim.new(0, r or 8)
    c.Parent = inst
    return c
end

local main = Instance.new("Frame")
main.Size = UDim2.new(0, 300, 0, 430)
main.Position = UDim2.new(0, 40, 0.5, -215)
main.BackgroundColor3 = Color3.fromRGB(18, 18, 22)
main.BorderSizePixel = 0
main.Active = true
main.Parent = gui
corner(main, 12)

local stroke = Instance.new("UIStroke")
stroke.Color = Color3.fromRGB(255, 45, 55)
stroke.Thickness = 1.5
stroke.Parent = main

-- title bar
local bar = Instance.new("Frame")
bar.Size = UDim2.new(1, 0, 0, 40)
bar.BackgroundColor3 = Color3.fromRGB(26, 26, 32)
bar.BorderSizePixel = 0
bar.Parent = main
corner(bar, 12)

local title = Instance.new("TextLabel")
title.BackgroundTransparency = 1
title.Size = UDim2.new(1, -20, 1, 0)
title.Position = UDim2.new(0, 14, 0, 0)
title.Font = Enum.Font.GothamBold
title.TextSize = 15
title.TextXAlignment = Enum.TextXAlignment.Left
title.TextColor3 = Color3.fromRGB(255, 70, 80)
title.Text = "DARKBLOOD • Blox Fruits"
title.Parent = bar

-- status line
local status = Instance.new("TextLabel")
status.BackgroundTransparency = 1
status.Size = UDim2.new(1, -20, 0, 18)
status.Position = UDim2.new(0, 14, 0, 44)
status.Font = Enum.Font.Gotham
status.TextSize = 12
status.TextXAlignment = Enum.TextXAlignment.Left
status.TextColor3 = Color3.fromRGB(150, 150, 160)
status.Text = "ready"
status.Parent = main

-- scrolling body
local body = Instance.new("ScrollingFrame")
body.Size = UDim2.new(1, -16, 1, -72)
body.Position = UDim2.new(0, 8, 0, 66)
body.BackgroundTransparency = 1
body.BorderSizePixel = 0
body.ScrollBarThickness = 4
body.CanvasSize = UDim2.new(0, 0, 0, 0)
body.AutomaticCanvasSize = Enum.AutomaticSize.Y
body.Parent = main

local layout = Instance.new("UIListLayout")
layout.Padding = UDim.new(0, 6)
layout.SortOrder = Enum.SortOrder.LayoutOrder
layout.Parent = body

-- drag
do
    local dragging, dragStart, startPos
    bar.InputBegan:Connect(function(input)
        if input.UserInputType == Enum.UserInputType.MouseButton1
        or input.UserInputType == Enum.UserInputType.Touch then
            dragging = true
            dragStart = input.Position
            startPos = main.Position
        end
    end)
    UserInputService.InputChanged:Connect(function(input)
        if dragging and (input.UserInputType == Enum.UserInputType.MouseMovement
        or input.UserInputType == Enum.UserInputType.Touch) then
            local delta = input.Position - dragStart
            main.Position = UDim2.new(
                startPos.X.Scale, startPos.X.Offset + delta.X,
                startPos.Y.Scale, startPos.Y.Offset + delta.Y)
        end
    end)
    UserInputService.InputEnded:Connect(function(input)
        if input.UserInputType == Enum.UserInputType.MouseButton1
        or input.UserInputType == Enum.UserInputType.Touch then
            dragging = false
        end
    end)
end

-- toggle factory
local function makeToggle(label, key)
    local btn = Instance.new("TextButton")
    btn.Size = UDim2.new(1, -8, 0, 34)
    btn.BackgroundColor3 = Color3.fromRGB(30, 30, 36)
    btn.AutoButtonColor = false
    btn.Font = Enum.Font.GothamMedium
    btn.TextSize = 13
    btn.TextColor3 = Color3.fromRGB(230, 230, 235)
    btn.TextXAlignment = Enum.TextXAlignment.Left
    btn.Text = "   " .. label
    btn.Parent = body
    corner(btn, 6)

    local pip = Instance.new("Frame")
    pip.Size = UDim2.new(0, 14, 0, 14)
    pip.Position = UDim2.new(1, -26, 0.5, -7)
    pip.BackgroundColor3 = Color3.fromRGB(70, 70, 78)
    pip.BorderSizePixel = 0
    pip.Parent = btn
    corner(pip, 7)

    local function refresh()
        if State[key] then
            pip.BackgroundColor3 = Color3.fromRGB(60, 220, 110)
            btn.BackgroundColor3 = Color3.fromRGB(38, 46, 40)
        else
            pip.BackgroundColor3 = Color3.fromRGB(70, 70, 78)
            btn.BackgroundColor3 = Color3.fromRGB(30, 30, 36)
        end
    end

    btn.MouseButton1Click:Connect(function()
        State[key] = not State[key]
        refresh()
        status.Text = label .. ": " .. (State[key] and "ON" or "OFF")
        if key == "NoClip" then setNoClip(State[key]) end
    end)
    refresh()
    return btn
end

-- action button factory
local function makeButton(label, fn)
    local btn = Instance.new("TextButton")
    btn.Size = UDim2.new(1, -8, 0, 32)
    btn.BackgroundColor3 = Color3.fromRGB(44, 30, 34)
    btn.AutoButtonColor = true
    btn.Font = Enum.Font.GothamMedium
    btn.TextSize = 13
    btn.TextColor3 = Color3.fromRGB(255, 120, 130)
    btn.Text = label
    btn.Parent = body
    corner(btn, 6)
    btn.MouseButton1Click:Connect(function()
        local ok, err = pcall(fn)
        if not ok then status.Text = "err: " .. tostring(err) end
    end)
    return btn
end

-- section header
local function header(text)
    local h = Instance.new("TextLabel")
    h.Size = UDim2.new(1, -8, 0, 20)
    h.BackgroundTransparency = 1
    h.Font = Enum.Font.GothamBold
    h.TextSize = 11
    h.TextXAlignment = Enum.TextXAlignment.Left
    h.TextColor3 = Color3.fromRGB(120, 120, 130)
    h.Text = string.upper(text)
    h.Parent = body
    return h
end

-- build menu
header("Farm")
makeToggle("Auto Farm (nearest)", "AutoFarmNearest")
makeToggle("Auto Farm (lock spot)", "AutoFarmLock")
makeToggle("Fast Attack", "FastAttack")
makeToggle("No-Clip", "NoClip")
makeButton("Set Lock Spot (here)", function()
    local hrp = getHRP()
    if hrp then
        Config.LockCFrame = hrp.CFrame
        status.Text = "lock spot set"
    end
end)

header("Loot")
makeToggle("Devil Fruit ESP", "FruitESP")
makeToggle("Auto Pickup Fruit", "AutoPickupFruit")
makeToggle("Chest Farm", "ChestFarm")

header("Visual / Stats")
makeToggle("Enemy ESP", "EnemyESP")
makeToggle("Auto Stats (" .. Config.StatToMax .. ")", "AutoStats")
makeToggle("Anti-AFK", "AntiAFK")

header("Teleport")
for name, pos in pairs(Islands) do
    makeButton(name, function()
        teleportTo(pos)
        status.Text = "tp -> " .. name
    end)
end

-- live level/beli readout if the data path exists
-- // FILL (verify once): confirm your stats path:
--    print(game.Players.LocalPlayer.Data)  -- look for Level / Beli / Fragments
task.spawn(function()
    while true do
        local data = LocalPlayer:FindFirstChild("Data")
        if data then
            local lvl = data:FindFirstChild("Level")
            if lvl then
                title.Text = "DARKBLOOD • Lv " .. tostring(lvl.Value)
            end
        end
        task.wait(2)
    end
end)

status.Text = "loaded — toggle what you need"
