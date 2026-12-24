#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$DataRoot = ""
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
$source = Join-Path $repoRoot "extension"
if (-not $DataRoot) {
    $DataRoot = Join-Path $env:APPDATA "SmiteWorks\Fantasy Grounds"
}

$target = Join-Path $DataRoot "extensions\npc-narrator"
if (-not (Test-Path (Join-Path $source "extension.xml"))) {
    throw "extension/extension.xml not found at $source"
}
if (-not (Test-Path $DataRoot)) {
    throw "Fantasy Grounds data folder not found at $DataRoot"
}

New-Item -ItemType Directory -Path (Join-Path $DataRoot "extensions") -Force | Out-Null
if (Test-Path $target) {
    Remove-Item $target -Recurse -Force
}
Copy-Item $source $target -Recurse
Write-Host "Installed unpacked extension to $target"
Write-Host "Enable NPC Narrator on the campaign Extensions list, then /npcnarrator bind CODE"
