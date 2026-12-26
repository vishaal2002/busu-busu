# Puts the Windows build into the package the Microsoft Store takes. The Store signs it.
param(
  [Parameter(Mandatory)] [string] $Exe,
  [Parameter(Mandatory)] [string] $Identity,
  [Parameter(Mandatory)] [string] $Publisher,
  [Parameter(Mandatory)] [string] $PublisherName,
  [string] $Out = "Busu-Busu.msix"
)
$ErrorActionPreference = "Stop"
$root = Resolve-Path "$PSScriptRoot/../.."
$version = (Get-Content "$root/src-tauri/tauri.conf.json" -Raw | ConvertFrom-Json).version + ".0"

$stage = Join-Path ([IO.Path]::GetTempPath()) "busu-msix-$([guid]::NewGuid())"
New-Item -ItemType Directory "$stage/Assets" | Out-Null
Copy-Item $Exe "$stage/busu-busu.exe"
Copy-Item "$root/src-tauri/icons/Square*Logo.png", "$root/src-tauri/icons/StoreLogo.png", "$PSScriptRoot/Wide310x150Logo.png" "$stage/Assets"

$words = @{ IDENTITY = $Identity; PUBLISHER = $Publisher; PUBLISHER_NAME = $PublisherName; VERSION = $version }
$manifest = Get-Content "$PSScriptRoot/AppxManifest.xml" -Raw
foreach ($word in $words.Keys) { $manifest = $manifest.Replace("{$word}", [Security.SecurityElement]::Escape($words[$word])) }
[IO.File]::WriteAllText("$stage/AppxManifest.xml", $manifest)

$kits = "${env:ProgramFiles(x86)}\Windows Kits\10\bin"
$makeappx = Get-ChildItem "$kits\10.*\x64\makeappx.exe" | Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1
& $makeappx.FullName pack /o /h SHA256 /d $stage /p $Out
if ($LASTEXITCODE -ne 0) { throw "makeappx could not make the package" }
