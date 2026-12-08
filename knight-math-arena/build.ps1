# Builds one self-contained HTML file: three.js, the KayKit models/animations and the game code all inlined.
# Usage:  powershell -ExecutionPolicy Bypass -File build.ps1
$ErrorActionPreference = 'Stop'
$root   = $PSScriptRoot
$a      = Join-Path $root 'assets'   # KayKit models (CC0), copied here so the folder builds on its own
$out    = Join-Path $root 'KnightMathArena.html'
if ($args.Count -gt 0) { $out = $args[0] }

$assets = [ordered]@{
  knight      = "$a\Knight.glb"
  skeleton    = "$a\Skeleton_Minion.glb"
  animGeneral = "$a\Rig_Medium_General.glb"
  animCombat  = "$a\Rig_Medium_CombatMelee.glb"
  animMove    = "$a\Rig_Medium_MovementBasic.glb"
  animRanged  = "$a\Rig_Medium_CombatRanged.glb"
  h_mage      = "$a\Mage.glb"
  h_barbarian = "$a\Barbarian.glb"
  h_ranger    = "$a\Ranger.glb"
  h_rogue     = "$a\Rogue_Hooded.glb"
  w_wand      = "$a\wand.gltf"
  w_bow       = "$a\bow_withString.gltf"
  w_arrow     = "$a\arrow_bow.gltf"
  w_dagger    = "$a\dagger.gltf"
  w_axe2      = "$a\axe_2handed.gltf"
  sword       = "$a\sword_1handed.gltf"
  shield      = "$a\shield_badge_color.gltf"
  blade       = "$a\Skeleton_Blade.gltf"
  warrior     = "$a\Skeleton_Warrior.glb"
  g_shield_round  = "$a\shield_round_color.gltf"
  g_shield_square = "$a\shield_square_color.gltf"
  g_shield_spikes = "$a\shield_spikes_color.gltf"
  g_axe           = "$a\axe_1handed.gltf"
  g_greatsword    = "$a\sword_2handed_color.gltf"
  tree1       = "$a\Tree_1_A_Color1.gltf"
  tree2       = "$a\Tree_2_A_Color1.gltf"
  tree3       = "$a\Tree_3_B_Color1.gltf"
  tree4       = "$a\Tree_4_A_Color1.gltf"
  bush        = "$a\Bush_1_E_Color1.gltf"
  bush2       = "$a\Bush_2_A_Color1.gltf"
  rock        = "$a\Rock_1_J_Color1.gltf"
  rock2       = "$a\Rock_2_A_Color1.gltf"
  rock3       = "$a\Rock_3_A_Color1.gltf"
  grass       = "$a\Grass_1_A_Color1.gltf"
  bare1       = "$a\Tree_Bare_1_A_Color1.gltf"
  bare2       = "$a\Tree_Bare_2_A_Color1.gltf"
  target      = "$a\target.gltf"
  barrel      = "$a\barrel.gltf"
  crate       = "$a\crate_A_big.gltf"
  rack        = "$a\weaponrack.gltf"
  cloud       = "$a\cloud_big.gltf"
  home_a      = "$a\building_home_A_blue.gltf"
  home_b      = "$a\building_home_B_red.gltf"
  tavern      = "$a\building_tavern_green.gltf"
  market      = "$a\building_market_red.gltf"
  well        = "$a\building_well_blue.gltf"
  windmill    = "$a\building_windmill_yellow.gltf"
  grain       = "$a\building_grain.gltf"
  fence       = "$a\fence_wood_straight.gltf"
  wheelbarrow = "$a\wheelbarrow.gltf"
  sack        = "$a\sack.gltf"
  treesM      = "$a\trees_A_medium.gltf"
  bridge      = "$a\building_bridge_A.gltf"
  watermill   = "$a\building_watermill_blue.gltf"
  lily        = "$a\waterlily_A.gltf"
  wplant      = "$a\waterplant_A.gltf"
  rockS       = "$a\rock_single_A.gltf"
  treeS       = "$a\tree_single_A.gltf"
  destroyed   = "$a\building_destroyed.gltf"
  stonefence  = "$a\fence_stone_straight.gltf"
  sk_shield   = "$a\Skeleton_Shield_Large_A.gltf"
  sk_axe      = "$a\Skeleton_Axe.gltf"
  sk_arrow    = "$a\Skeleton_Arrow_Broken.gltf"
  chunks      = "$a\Stone_Chunks_Large.gltf"
  bricks      = "$a\Stone_Bricks_Stack_Large.gltf"
  lantern     = "$a\lantern.gltf"
  wall        = "$a\wall_straight.gltf"
  wallgate    = "$a\wall_straight_gate.gltf"
  corner      = "$a\wall_corner_A_outside.gltf"
  towerA      = "$a\building_tower_A_red.gltf"
  mountain    = "$a\mountain_A_grass.gltf"
  mountainB   = "$a\mountain_B.gltf"
  castle      = "$a\building_castle_red.gltf"
  towerB      = "$a\building_tower_B_red.gltf"
  flag        = "$a\flag_red.gltf"
  torch       = "$a\torch.gltf"
}

function Get-Mime($p) {
  switch ([IO.Path]::GetExtension($p).ToLower()) { '.png' {'image/png'} '.jpg' {'image/jpeg'} '.jpeg' {'image/jpeg'} default {'application/octet-stream'} }
}

# Textures are shared by many models, so each one is stored once (KMA_TEX) and models point to it as "kmatex:<n>".
$texList = New-Object System.Collections.ArrayList
$texIndex = @{}
$sb = New-Object Text.StringBuilder
[void]$sb.Append('<script>window.KMA_ASSETS={')
$first = $true
foreach ($k in $assets.Keys) {
  $p = (Resolve-Path $assets[$k]).Path
  if ($p.ToLower().EndsWith('.glb')) {
    $entry = '{"type":"glb","data":"' + [Convert]::ToBase64String([IO.File]::ReadAllBytes($p)) + '"}'
  } else {
    $dir  = Split-Path $p
    $json = [IO.File]::ReadAllText($p)
    $json = [regex]::Replace($json, '"uri"\s*:\s*"([^"]+)"', {
      param($m)
      $f = Join-Path $dir $m.Groups[1].Value
      if (-not (Test-Path $f)) { throw "Missing file $($m.Groups[1].Value) for $p" }
      $mime = Get-Mime $f
      $b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($f))
      if ($mime -like 'image/*') {
        if (-not $texIndex.ContainsKey($b64)) { $texIndex[$b64] = $texList.Count; [void]$texList.Add('data:' + $mime + ';base64,' + $b64) }
        return '"uri":"kmatex:' + $texIndex[$b64] + '"'
      }
      '"uri":"data:' + $mime + ';base64,' + $b64 + '"'
    })
    $entry = '{"type":"gltf","data":' + (ConvertTo-Json -InputObject $json -Compress) + '}'
  }
  if (-not $first) { [void]$sb.Append(',') }
  [void]$sb.Append('"' + $k + '":' + $entry)
  $first = $false
}
[void]$sb.Append('};window.KMA_TEX=[')
[void]$sb.Append((($texList | ForEach-Object { '"' + $_ + '"' }) -join ','))
[void]$sb.Append('];</script>')
$assetScript = $sb.ToString()

function Read-Text($p) { [IO.File]::ReadAllText((Join-Path $root $p)) }
function Safe-Js($s) { $s.Replace('</script', '<\/script') }

$vendor = ''
foreach ($v in 'vendor\three.min.js', 'vendor\GLTFLoader.js', 'vendor\SkeletonUtils.js') {
  $vendor += "<script>`n" + (Safe-Js (Read-Text $v)) + "`n</script>`n"
}

$html = Read-Text 'src\index.html'
$html = $html.Replace('/*@@CSS@@*/', (Read-Text 'src\style.css'))
$html = $html.Replace('<!--@@VENDOR@@-->', $vendor)
$html = $html.Replace('<!--@@ASSETS@@-->', $assetScript)
$html = $html.Replace('/*@@LOGIC@@*/', (Safe-Js ((Read-Text 'src\logic.js') + "`n" + (Read-Text 'src\stages.js'))))
$html = $html.Replace('/*@@APP@@*/', (Safe-Js (Read-Text 'src\app.js')))
$html = $html.Replace('/*@@SELFTEST@@*/', (Safe-Js (Read-Text 'src\selftest.js')))

[IO.File]::WriteAllText($out, $html, (New-Object Text.UTF8Encoding $false))
$size = (Get-Item $out).Length
"Built $out  ({0:N1} MB, {1} models, {2} shared textures)" -f ($size / 1MB), $assets.Count, $texList.Count
