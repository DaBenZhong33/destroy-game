[CmdletBinding()]
param(
    [switch]$CheckOnly,
    [switch]$SmokeTest,
    [string]$EngineRoot
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$project = Join-Path $projectRoot 'CitySandbox.uproject'
$build = 'Engine\Build\BatchFiles\Build.bat'
$editor = 'Engine\Binaries\Win64\UnrealEditor.exe'

function Get-EngineCandidates {
    if ($EngineRoot) {
        $EngineRoot
        return
    }
    $registry = 'HKLM:\SOFTWARE\EpicGames\Unreal Engine\5.6'
    (Get-ItemProperty -LiteralPath $registry -ErrorAction SilentlyContinue).InstalledDirectory
    $inventory = Join-Path $env:ProgramData 'Epic\UnrealEngineLauncher\LauncherInstalled.dat'
    if (Test-Path -LiteralPath $inventory -PathType Leaf) {
        try {
            $data = Get-Content -LiteralPath $inventory -Encoding UTF8 -Raw | ConvertFrom-Json
            $data.InstallationList | Where-Object AppName -eq 'UE_5.6' |
                Select-Object -ExpandProperty InstallLocation
        } catch {
            Write-Warning "Could not read $inventory. Checking standard locations."
        }
    }
    Join-Path $env:ProgramFiles 'Epic Games\UE_5.6'
    'D:\Epic Games\UE_5.6'
    'D:\UE_5.6'
}

function Find-Engine {
    foreach ($candidate in Get-EngineCandidates) {
        if (!$candidate -or !(Test-Path -LiteralPath $candidate -PathType Container)) { continue }
        $directory = (Resolve-Path -LiteralPath $candidate).ProviderPath
        $versionFile = Join-Path $directory 'Engine\Build\Build.version'
        if (!(Test-Path -LiteralPath $versionFile -PathType Leaf)) { continue }
        try {
            $version = Get-Content -LiteralPath $versionFile -Encoding UTF8 -Raw | ConvertFrom-Json
        } catch {
            Write-Warning "Cannot read $versionFile"
            continue
        }
        if ($version.MajorVersion -eq 5 -and $version.MinorVersion -eq 6 -and
            (Test-Path -LiteralPath (Join-Path $directory $build) -PathType Leaf) -and
            (Test-Path -LiteralPath (Join-Path $directory $editor) -PathType Leaf)) {
            return $directory
        }
    }
}

function Find-Compiler {
    $vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
    if (!(Test-Path -LiteralPath $vswhere -PathType Leaf)) { return }
    $installs = & $vswhere -products '*' -version '[17.8,18.0)' -property installationPath
    foreach ($install in $installs) {
        $tools = Join-Path $install 'VC\Tools\MSVC'
        $versions = Get-ChildItem -LiteralPath $tools -Directory -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -match '^14\.\d+\.\d+$' -and [version]$_.Name -ge [version]'14.38.33130' } |
            Sort-Object { [version]$_.Name } -Descending
        foreach ($version in $versions) {
            $bin = Join-Path $version.FullName 'bin\Hostx64\x64'
            if ((Test-Path -LiteralPath (Join-Path $bin 'cl.exe')) -and
                (Test-Path -LiteralPath (Join-Path $bin 'link.exe'))) {
                return $version.FullName
            }
        }
    }
}

function Find-Sdk {
    $registry = 'HKLM:\SOFTWARE\Microsoft\Windows Kits\Installed Roots'
    $kits = (Get-ItemProperty -LiteralPath $registry -ErrorAction SilentlyContinue).KitsRoot10
    if (!$kits) { $kits = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10' }
    $versions = Get-ChildItem -LiteralPath (Join-Path $kits 'Include') -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match '^10\.0\.\d+\.\d+$' -and [version]$_.Name -ge [version]'10.0.22621.0' } |
        Sort-Object { [version]$_.Name } -Descending
    foreach ($version in $versions) {
        $name = $version.Name
        if ((Test-Path -LiteralPath (Join-Path $kits "Include\$name\um\Windows.h")) -and
            (Test-Path -LiteralPath (Join-Path $kits "Lib\$name\um\x64\kernel32.lib")) -and
            (Test-Path -LiteralPath (Join-Path $kits "Lib\$name\ucrt\x64\ucrt.lib")) -and
            (Test-Path -LiteralPath (Join-Path $kits "bin\$name\x64\rc.exe"))) {
            return $name
        }
    }
}

$root = Find-Engine
$checks = [ordered]@{
    'Unreal Engine 5.6' = $root
    'VS 2022 MSVC v143 x64' = Find-Compiler
    'Windows SDK 10.0.22621.0+' = Find-Sdk
}
foreach ($file in @('CitySandbox.uproject', 'Source\CitySandboxEditor.Target.cs',
                    'Content\City\Block.json', 'Content\City\Materials.json')) {
    $path = Join-Path $projectRoot $file
    $checks[$file] = if (Test-Path -LiteralPath $path -PathType Leaf) { $path } else { $null }
}
$ready = $true
foreach ($check in $checks.GetEnumerator()) {
    if ($check.Value) {
        Write-Host "[OK] $($check.Key): $($check.Value)"
    } else {
        Write-Host "[MISSING] $($check.Key)" -ForegroundColor Yellow
        $ready = $false
    }
}
if (!$ready) {
    Write-Host 'Run Tools\Setup.ps1 for manual setup instructions.'
    Write-Host 'For a custom install, use: Run.cmd -EngineRoot "D:\Epic Games\UE_5.6"'
    exit 2
}
if ($CheckOnly) { exit 0 }

Write-Host 'Building CitySandboxEditor (Win64 Development)...'
& (Join-Path $root $build) CitySandboxEditor Win64 Development "-Project=$project" -WaitMutex
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if ($SmokeTest) {
    $log = Join-Path $projectRoot 'Saved\Logs\CitySmoke.log'
    $process = Start-Process -FilePath (Join-Path $root $editor) -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru -ArgumentList @(
        ('"{0}"' -f $project), '-game', '-unattended', '-nullrhi', '-nosound', '-CitySmokeTest', ('-abslog="{0}"' -f $log)
    )
    if (!$process.WaitForExit(300000)) {
        Write-Warning "Check $log. Timed out waiting for the test process (PID $($process.Id))."
        exit 3
    }
    if ($process.ExitCode -ne 0 -or !(Test-Path -LiteralPath $log) -or
        !(Select-String -Path $log -Pattern 'CitySmoke: PASS' -SimpleMatch -Quiet)) {
        Write-Host "CitySmoke failed: $log"
        exit 1
    }
    Write-Host 'CitySmoke: PASS'
    exit 0
}
Write-Host 'Starting CitySandbox (DirectX 11, 1280x720)...'
Start-Process -FilePath (Join-Path $root $editor) -WorkingDirectory $projectRoot -ArgumentList @(
    ('"{0}"' -f $project), '-game', '-dx11', '-windowed', '-ResX=1280', '-ResY=720'
)
exit 0
