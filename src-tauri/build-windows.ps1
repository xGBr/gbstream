$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path $PSScriptRoot -Parent
Push-Location $ProjectRoot

try {
    Write-Host "=== PulseCast Studio - Gerador de Instalador Windows (.exe / .msi) ===" -ForegroundColor Cyan

    $CargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
    if ((Test-Path $CargoBin) -and ($env:Path -notlike "*$CargoBin*")) {
        $env:Path = "$CargoBin;$env:Path"
    }

    if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
        Write-Host ""
        Write-Host "Rust/Cargo nao encontrado neste PC." -ForegroundColor Red
        Write-Host "Para compilar o instalador no Windows, instale:" -ForegroundColor Yellow
        Write-Host "  1) Rust: https://rustup.rs/  (ou: winget install Rustlang.Rustup)"
        Write-Host "  2) Visual Studio Build Tools (Desenvolvimento para desktop com C++):"
        Write-Host '     winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"'
        Write-Host "  3) Feche e reabra o PowerShell e execute .\src-tauri\build-windows.cmd"
        exit 1
    }

    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        Write-Host "Node.js nao encontrado. Instale Node.js 20+ em https://nodejs.org/" -ForegroundColor Red
        exit 1
    }

    $VsWhere = Join-Path ${env:ProgramFiles(x86)} "Microsoft Visual Studio\Installer\vswhere.exe"
    if (Test-Path $VsWhere) {
        $VsPath = & $VsWhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath 2>$null
        if ($VsPath -and (Test-Path $VsPath)) {
            $VsDevCmd = Join-Path $VsPath "Common7\Tools\VsDevCmd.bat"
            if (Test-Path $VsDevCmd) {
                Write-Host "Carregando ambiente Visual Studio C++..." -ForegroundColor Cyan
                $envLines = cmd /c "`"$VsDevCmd`" -arch=amd64 -host_arch=amd64 >nul && set"
                foreach ($line in $envLines) {
                    if ($line -match '^([^=]+)=(.*)$') {
                        [System.Environment]::SetEnvironmentVariable($matches[1], $matches[2], 'Process')
                    }
                }
            }
        }
    }

    if (-not (Get-Command cl.exe -ErrorAction SilentlyContinue)) {
        Write-Host ""
        Write-Host "Compilador/Linker C++ (link.exe / MSVC) nao encontrado neste PC." -ForegroundColor Red
        Write-Host "O Rust/Tauri no Windows precisa do Visual Studio Build Tools com a carga C++." -ForegroundColor Yellow
        Write-Host ""
        Write-Host "Opcao A - Instalar automaticamente (abra o PowerShell como Administrador):" -ForegroundColor Cyan
        Write-Host '  winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"' -ForegroundColor Green
        Write-Host ""
        Write-Host "Opcao B - Instalador manual:" -ForegroundColor Cyan
        Write-Host "  1) Baixe em: https://visualstudio.microsoft.com/visual-cpp-build-tools/"
        Write-Host "  2) Marque a caixa: 'Desenvolvimento para desktop com C++'"
        Write-Host "  3) Reinicie o PowerShell e execute .\src-tauri\build-windows.cmd"
        Write-Host ""
        Write-Host "Opcao C - Sem instalar nada no PC: use o workflow .github/workflows/release.yml no GitHub." -ForegroundColor Gray
        exit 1
    }

    if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
        Write-Warning "FFmpeg nao encontrado no PATH. O instalador sera gerado, mas para streaming/gravacao instale: winget install Gyan.FFmpeg"
    }

    Write-Host "1/3 Instalando dependencias frontend..." -ForegroundColor Yellow
    npm install
    if ($LASTEXITCODE -ne 0) {
        Write-Host "Falha ao instalar dependencias npm (codigo $LASTEXITCODE)." -ForegroundColor Red
        exit $LASTEXITCODE
    }

    Write-Host "2/3 Compilando frontend e backend Rust (Tauri v2)..." -ForegroundColor Yellow
    npx --yes @tauri-apps/cli build --bundles nsis,msi
    if ($LASTEXITCODE -ne 0) {
        Write-Host "Falha na compilacao do Tauri (codigo $LASTEXITCODE)." -ForegroundColor Red
        exit $LASTEXITCODE
    }

    Write-Host "3/3 Concluido! Instaladores gerados em:" -ForegroundColor Green
    Write-Host "  - src-tauri\target\release\bundle\nsis\PulseCast Studio_0.1.0_x64-setup.exe"
    Write-Host "  - src-tauri\target\release\bundle\msi\PulseCast Studio_0.1.0_x64_pt-BR.msi"
}
finally {
    Pop-Location
}
