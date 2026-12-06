# Exercise the manager's read-only state query without starting its HTTP listener or SteamCMD.
$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot 'steamcmd-manager.ps1'
$tokens = $null
$errors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile($source, [ref]$tokens, [ref]$errors)
if ($errors) { throw ($errors -join "`n") }
foreach ($definition in $ast.FindAll({ param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] }, $false)) {
    . ([scriptblock]::Create($definition.Extent.Text))
}
function Get-CimInstance { return @() }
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
    Write-Output 'PASS: existing installations, special characters, legacy paths, duplicate installs and invalid folders'
} finally {
    [IO.Directory]::Delete($temp, $true)
}
