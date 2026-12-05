param(
    [string]$OutputPath = ""
)

$ErrorActionPreference = "Stop"
$projectRoot = $PSScriptRoot
$mindRoot = Split-Path -Parent $projectRoot
if ([string]::IsNullOrWhiteSpace($OutputPath)) {
    $OutputPath = Join-Path $mindRoot "release\Mind.exe"
}
$sdkRoot = Join-Path $projectRoot ".sdk\pkg"
$coreDll = Join-Path $sdkRoot "lib\net462\Microsoft.Web.WebView2.Core.dll"
$winFormsDll = Join-Path $sdkRoot "lib\net462\Microsoft.Web.WebView2.WinForms.dll"
$loaderDll = Join-Path $sdkRoot "runtimes\win-x64\native\WebView2Loader.dll"
$indexHtml = Join-Path $projectRoot "app\index.html"
$favicon = Join-Path $projectRoot "app\favicon.svg"
$icon = Join-Path $projectRoot "mind.ico"
$manifest = Join-Path $projectRoot "Mind.exe.manifest"
$source = Join-Path $projectRoot "Program.cs"
$csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"

$required = @(
    $coreDll,
    $winFormsDll,
    $loaderDll,
    $indexHtml,
    $favicon,
    $icon,
    $manifest,
    $source,
    $csc
)

foreach ($file in $required) {
    if (-not (Test-Path -LiteralPath $file)) {
        throw "Missing build dependency: $file"
    }
}

$outputDirectory = Split-Path -Parent $OutputPath
if (-not (Test-Path -LiteralPath $outputDirectory)) {
    New-Item -ItemType Directory -Path $outputDirectory | Out-Null
}

& $csc `
    /nologo `
    /target:winexe `
    /platform:x64 `
    /optimize+ `
    /out:$OutputPath `
    /win32icon:$icon `
    /win32manifest:$manifest `
    /reference:System.dll `
    /reference:System.Core.dll `
    /reference:System.Drawing.dll `
    /reference:System.Windows.Forms.dll `
    /reference:$coreDll `
    /reference:$winFormsDll `
    "/resource:$coreDll,WebView2.Core.dll" `
    "/resource:$winFormsDll,WebView2.WinForms.dll" `
    "/resource:$loaderDll,WebView2Loader.dll" `
    "/resource:$indexHtml,Mind.App.index.html" `
    "/resource:$favicon,Mind.App.favicon.svg" `
    $source

if ($LASTEXITCODE -ne 0) {
    throw "Mind desktop build failed with exit code $LASTEXITCODE"
}

Get-Item -LiteralPath $OutputPath |
    Select-Object FullName, Length, LastWriteTime |
    Format-List
