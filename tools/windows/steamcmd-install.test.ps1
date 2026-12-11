# Exercise the manager's read-only state query and security helpers without starting its HTTP listener or SteamCMD.
$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot 'steamcmd-manager.ps1'
$tokens = $null
$errors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile($source, [ref]$tokens, [ref]$errors)
if ($errors) { throw ($errors -join "`n") }
foreach ($definition in $ast.FindAll({ param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] }, $false)) {
    . ([scriptblock]::Create($definition.Extent.Text))
}
$script:cimCalls = 0
$script:mockProcesses = @()
function Get-CimInstance {
    $script:cimCalls++
    return $script:mockProcesses
}
function Assert($condition, [string]$message) { if (-not $condition) { throw $message } }

$temp = [IO.Directory]::CreateDirectory((Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))).FullName
try {
    $steamApps = [IO.Directory]::CreateDirectory((Join-Path $temp 'steamapps')).FullName
    $root = [IO.Directory]::CreateDirectory((Join-Path $steamApps 'common')).FullName
    $name = "帕鲁's [测试] (Dedicated) & Friends"
    $target = [IO.Directory]::CreateDirectory((Join-Path $root $name)).FullName
    $steamCmd = Join-Path $temp 'steamcmd.exe'
    [IO.File]::WriteAllText($steamCmd, '')
    $app = [pscustomobject]@{ appId = 42; name = ''; folder = ''; configFile = 'settings.ini' }
    $script:config = [pscustomobject]@{ apps = @($app); installRoot = $root; steamCmdPath = $steamCmd; job = $null }
    $script:serverProcesses = @{}
    $file = Join-Path $steamApps 'appmanifest_42.acf'
    foreach ($record in @($name, $target, $target.Replace('\', '\\'))) {
        [IO.File]::WriteAllText($file, "`"appid`" `"42`"`n`"name`" `"Demo`"`n`"installdir`" `"$record`"")
        $state = Public-State
        Assert ($state.apps[0].folder -ceq $name -and $state.apps[0].name -eq 'Demo' -and -not $state.job) 'Existing installation was not identified'
    }
    $app.folder = $target
    Assert ((Get-AppTarget 42).target -ceq $target) 'Legacy absolute install path was not recovered'
    $app.folder = ''
    [IO.File]::Delete($file)
    $nested = [IO.Directory]::CreateDirectory((Join-Path $target 'steamapps')).FullName
    $localManifest = Join-Path $nested 'appmanifest_42.acf'
    [IO.File]::WriteAllText($localManifest, '"appid" "42"')
    Assert ((Get-AppTarget 42).target -ceq $target) 'Local manifest not found'
    $second = [IO.Directory]::CreateDirectory((Join-Path $root 'Other')).FullName
    $marker = Join-Path $second 'steam_appid.txt'
    [IO.File]::WriteAllText($marker, '42')
    Assert ((Public-State).apps[0].installIssue -like '*多个*') 'Ambiguous match was accepted'
    [IO.File]::WriteAllText($localManifest, '"appid" "43"')
    Assert ((Get-AppTarget 42).target -ceq $second) 'Exact App ID marker not respected'
    [IO.File]::WriteAllText($marker, '420')
    Assert ((Public-State).apps[0].installIssue -like '*未找到*') 'Partial App ID matched'
    [IO.File]::WriteAllText($file, "`"installdir`" `"$second/../../outside`"")
    Assert ((Public-State).apps[0].installIssue -like '*不在*') 'Outside path accepted'
    foreach ($invalid in @('..', 'a/b', 'a\b', 'x:y', 'aa*', 'LPT1.ini', 'COM¹', 'x.', 'x ')) {
        $rejected = $false
        try { Check-Folder $invalid } catch { $rejected = $true }
        Assert $rejected "Invalid folder accepted: $invalid"
    }

    # Prefix boundary check (App must not match App2)
    $sibling = [IO.Directory]::CreateDirectory((Join-Path $root 'Other2')).FullName
    Assert (-not (Test-PathWithinRoot (Join-Path $sibling 'settings.ini') $second)) 'Sibling prefix escaped root boundary'
    Assert (Test-PathWithinRoot (Join-Path $second 'settings.ini') $second) 'Child path rejected by root boundary'

    # Config extension whitelist & script/executable denylist
    foreach ($okFile in @('settings.ini', 'config.json', 'server.cfg', 'notes.txt', 'a.xml', 'a.yaml', 'a.yml', 'a.toml', 'a.conf', 'a.config', 'a.properties', 'a.vdf', 'config')) {
        Assert-AllowedConfigExtension (Join-Path $second $okFile)
    }
    foreach ($badFile in @('evil.ps1', 'run.bat', 'run.cmd', 'srv.exe', 'x.vbs', 'x.js', 'x.wsf', 'x.msi', 'x.dll', 'x.scr', 'x.com', 'x.hta', 'x.reg', 'unknown.bin', 'README')) {
        $rejected = $false
        try { Assert-AllowedConfigExtension (Join-Path $second $badFile) } catch { $rejected = $true }
        Assert $rejected "Disallowed config extension accepted: $badFile"
    }

    # Origin allowlist (empty origin rejected; prod + localhost:<port> allowed)
    Assert (-not (Test-AllowedOrigin '' 'https://degenerates.site')) 'Empty origin accepted'
    Assert (-not (Test-AllowedOrigin $null 'https://degenerates.site')) 'Null origin accepted'
    Assert (-not (Test-AllowedOrigin 'null' 'https://degenerates.site')) 'Literal null origin accepted'
    Assert (-not (Test-AllowedOrigin 'https://evil.example' 'https://degenerates.site')) 'Untrusted origin accepted'
    Assert (-not (Test-AllowedOrigin 'http://localhost:70000' 'https://degenerates.site')) 'Out-of-range port accepted'
    Assert (Test-AllowedOrigin 'https://degenerates.site' 'https://degenerates.site') 'Production origin rejected'
    Assert (Test-AllowedOrigin 'http://localhost:5173' 'https://degenerates.site') 'Localhost dev origin rejected'
    Assert (Test-AllowedOrigin 'http://127.0.0.1:4173' 'https://degenerates.site') 'Loopback dev origin rejected'

    # Constant-time token comparison
    Assert (Test-ConstantTimeEquals 'secret-Token_123' 'secret-Token_123') 'Identical tokens failed constant-time check'
    Assert (-not (Test-ConstantTimeEquals 'secret-token_123' 'secret-Token_123')) 'Case mismatch passed constant-time check'
    Assert (-not (Test-ConstantTimeEquals 'short' 'longer-token')) 'Length mismatch passed constant-time check'
    Assert (-not (Test-ConstantTimeEquals $null 'token')) 'Null token passed constant-time check'

    # Safe SteamCMD argument building
    $argsWithDir = Build-SteamCmdArguments '2394010' 'C:\My Games\Pal Server'
    Assert ($argsWithDir.Count -eq 7 -and $argsWithDir[0] -eq '+force_install_dir' -and $argsWithDir[1] -eq '"C:\My Games\Pal Server"' -and $argsWithDir[5] -eq '2394010') 'SteamCMD args with space path malformed'
    foreach ($badAppId in @('2394010 +quit', 'abc', '0', '-5', '')) {
        $rejected = $false
        try { $null = Build-SteamCmdArguments $badAppId '' } catch { $rejected = $true }
        Assert $rejected "Invalid App ID accepted in Build-SteamCmdArguments: $badAppId"
    }

    # Public-State queries WMI at most once across multiple apps
    $script:cimCalls = 0
    $app2 = [pscustomobject]@{ appId = 43; name = 'App2'; folder = 'Other'; configFile = '' }
    $app.folder = $name
    $script:config.apps = @($app, $app2)
    $null = Public-State
    Assert ($script:cimCalls -eq 1) "Expected 1 Win32_Process query per Public-State, got $script:cimCalls"

    # PID reuse guard: cached PID belonging to another path must be evicted
    $script:serverProcesses[42] = $PID
    $reused = Find-RunningServer 42 $target @()
    Assert ($null -eq $reused -and -not $script:serverProcesses.ContainsKey(42)) 'Reused PID outside target was not evicted'

    Write-Output 'PASS: installs, path boundaries, extensions, origin/token security, args, batch WMI and PID reuse guard'
} finally {
    [IO.Directory]::Delete($temp, $true)
}
