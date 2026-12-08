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
  sword       = "$a\sword_1handed.gltf"
  shield      = "$a\shield_badge_color.gltf"
  blade       = "$a\Skeleton_Blade.gltf"
  tree        = "$a\Tree_1_A_Color1.gltf"
  rock        = "$a\Rock_1_J_Color1.gltf"
  bush        = "$a\Bush_1_E_Color1.gltf"
  target      = "$a\target.gltf"
  barrel      = "$a\barrel.gltf"
  crate       = "$a\crate_A_big.gltf"
  rack        = "$a\weaponrack.gltf"
}

function Get-Mime($p) {
  switch ([IO.Path]::GetExtension($p).ToLower()) { '.png' {'image/png'} '.jpg' {'image/jpeg'} '.jpeg' {'image/jpeg'} default {'application/octet-stream'} }
}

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
    # swap every external file reference (.bin buffers, .png textures) for an embedded data: URI
    $json = [regex]::Replace($json, '"uri"\s*:\s*"([^"]+)"', {
      param($m)
      $f = Join-Path $dir $m.Groups[1].Value
      if (-not (Test-Path $f)) {
        # textures are sometimes kept next to the model under another folder
        $alt = Get-ChildItem -Path (Split-Path $dir) -Recurse -Filter $m.Groups[1].Value -ErrorAction SilentlyContinue | Select-Object -First 1
        if (-not $alt) { throw "Missing file $($m.Groups[1].Value) for $p" }
        $f = $alt.FullName
      }
      '"uri":"data:' + (Get-Mime $f) + ';base64,' + [Convert]::ToBase64String([IO.File]::ReadAllBytes($f)) + '"'
    })
    $entry = '{"type":"gltf","data":' + (ConvertTo-Json -InputObject $json -Compress) + '}'
  }
  if (-not $first) { [void]$sb.Append(',') }
  [void]$sb.Append('"' + $k + '":' + $entry)
  $first = $false
}
[void]$sb.Append('};</script>')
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
$html = $html.Replace('/*@@LOGIC@@*/', (Safe-Js (Read-Text 'src\logic.js')))
$html = $html.Replace('/*@@APP@@*/', (Safe-Js (Read-Text 'src\app.js')))
$html = $html.Replace('/*@@SELFTEST@@*/', (Safe-Js (Read-Text 'src\selftest.js')))

[IO.File]::WriteAllText($out, $html, (New-Object Text.UTF8Encoding $false))
$size = (Get-Item $out).Length
"Built $out  ({0:N1} MB)" -f ($size / 1MB)
