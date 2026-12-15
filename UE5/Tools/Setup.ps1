[CmdletBinding()]
param([string]$EngineRoot, [switch]$Interactive)

$ErrorActionPreference = 'Stop'
$installers = Join-Path (Split-Path -Parent $PSScriptRoot) 'Installers'
Write-Host 'CitySandbox: UE 5.6 / Windows x64'
Write-Host "Local installer directory: $installers"
foreach ($pattern in @('*Epic*.msi','vs_BuildTools.exe')) {
    $files = Get-ChildItem -LiteralPath $installers -File -Filter $pattern -ErrorAction SilentlyContinue
    if (!$files) {
        Write-Host "[NOT FOUND] $pattern" -ForegroundColor Yellow
        continue
    }
    foreach ($file in $files) {
        Write-Host "[LOCAL] $($file.FullName)"
    }
}

if ($Interactive) {
    function Confirm-Installer([string]$Pattern, [string]$Publisher) {
        $file = Get-ChildItem -LiteralPath $installers -File -Filter $Pattern | Select-Object -First 1
        if (!$file) { throw "Missing installer: $Pattern" }
        $sig = Get-AuthenticodeSignature -LiteralPath $file.FullName
        if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notlike "*CN=$Publisher,*") {
            throw "Installer signature check failed: $($file.FullName)"
        }
        return $file.FullName
    }
    $choice = Read-Host '1 = Epic Games Launcher, 2 = VS 2022 C++ Build Tools, Enter = check only'
    if ($choice -eq '1') {
        $msi = Confirm-Installer '*Epic*.msi' 'Epic Games Inc.'
        Start-Process -FilePath "$env:SystemRoot\System32\msiexec.exe" -ArgumentList @('/i', ('"{0}"' -f $msi))
        exit 0
    }
    if ($choice -eq '2') {
        $vs = Confirm-Installer 'vs_BuildTools.exe' 'Microsoft Corporation'
        Start-Process -FilePath $vs -ArgumentList @(
            '--add', 'Microsoft.VisualStudio.Workload.VCTools',
            '--add', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64',
            '--add', 'Microsoft.VisualStudio.Component.Windows11SDK.22621',
            '--norestart'
        )
        exit 0
    }
}

Write-Host @'

Only install missing prerequisites. Verify the publisher before opening files.
1. Open the Epic Games Launcher MSI manually and follow its interactive prompts.
   In Epic Games Launcher, go to Unreal Engine > Library > Engine Versions.
   Select a 5.6.x release and install the engine with Windows support.
2. Open the VS 2022 vs_BuildTools.exe manually, or modify your existing VS 2022
   installation (17.8 or later). Select "Desktop development with C++" and:
   - MSVC v143 - VS 2022 C++ x64/x86 build tools (14.38.33130 or later)
   - Windows 11 SDK 10.0.22621.0 or later
   Confirm all licenses and system prompts yourself. Restart only when ready.
3. Run "Run.cmd -CheckOnly" in the project folder, then double-click Run.cmd.
   You do not need the installer files if the prerequisites are already present.

Current project and toolchain:
'@
& (Join-Path $PSScriptRoot 'Run.ps1') -CheckOnly -EngineRoot $EngineRoot
exit $LASTEXITCODE
