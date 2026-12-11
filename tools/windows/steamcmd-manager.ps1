param(
    [string]$AllowedOrigin = 'https://degenerates.site',
    [int]$Port = 17864
)

$ErrorActionPreference = 'Stop'
$ManagerVersion = '1.0.14'
$configPath = Join-Path $PSScriptRoot 'steamcmd-manager.json'
$logDir = Join-Path $PSScriptRoot 'steamcmd-manager-logs'
$script:steamProcess = $null
$script:serverProcesses = @{}

function Find-DefaultSteamCmd {
    $candidates = @(
        (Join-Path $PSScriptRoot 'steamcmd.exe'),
        (Join-Path $PSScriptRoot 'steamcmd\steamcmd.exe'),
        (Join-Path $env:USERPROFILE 'Downloads\steamcmd\steamcmd.exe'),
        (Join-Path $env:ProgramFiles 'SteamCMD\steamcmd.exe')
    )
    return $candidates | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
}

function Find-DefaultInstallRoot([string]$steamCmdPath) {
    if ($steamCmdPath) {
        $steamRoot = Split-Path $steamCmdPath -Parent
        $common = Join-Path $steamRoot 'steamapps\common'
        if (Test-Path -LiteralPath $common -PathType Container) { return $common }
    }
    $candidates = @(
        (Join-Path $PSScriptRoot 'steamapps\common'),
        (Join-Path $env:USERPROFILE 'Downloads\steamcmd\steamapps\common'),
        (Join-Path $env:ProgramFiles 'SteamCMD\steamapps\common')
    )
    return $candidates | Where-Object { Test-Path -LiteralPath $_ -PathType Container } | Select-Object -First 1
}

function Save-Config {
    $json = $script:config | ConvertTo-Json -Depth 8
    $tmp = "$configPath.tmp"
    [IO.File]::WriteAllText($tmp, $json, [Text.UTF8Encoding]::new($false))
    if (Test-Path -LiteralPath $configPath) {
        Move-Item -LiteralPath $tmp -Destination $configPath -Force
    } else {
        Move-Item -LiteralPath $tmp -Destination $configPath
    }
}

if (Test-Path -LiteralPath $configPath) {
    $script:config = Get-Content -LiteralPath $configPath -Raw -Encoding UTF8 | ConvertFrom-Json
    if (-not $script:config.token) { throw 'Configuration has no pairing token.' }
    foreach ($savedApp in @($script:config.apps)) {
        if (-not ($savedApp.PSObject.Properties.Name -contains 'configFile')) {
            $savedApp | Add-Member -MemberType NoteProperty -Name configFile -Value ''
        }
    }
} else {
    $randomBytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($randomBytes) } finally { $rng.Dispose() }
    $token = [Convert]::ToBase64String($randomBytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
    $detectedSteamCmd = Find-DefaultSteamCmd
    $detectedInstallRoot = Find-DefaultInstallRoot $detectedSteamCmd
    if (-not $detectedSteamCmd) { $detectedSteamCmd = '' }
    if (-not $detectedInstallRoot) { $detectedInstallRoot = '' }
    $script:config = [pscustomobject]@{
        token = $token
        steamCmdPath = $detectedSteamCmd
        installRoot = $detectedInstallRoot
        apps = @()
        job = $null
    }
    Save-Config
}

function Read-Log([string]$path) {
    if (-not $path -or -not (Test-Path -LiteralPath $path -PathType Leaf)) { return '' }
    try { return (Get-Content -LiteralPath $path -Tail 120 -ErrorAction Stop) -join "`n" }
    catch { return '' }
}

function Refresh-Job {
    $job = $script:config.job
    if ($null -eq $job -or $job.status -ne 'running') { return }

    $stdout = Read-Log $job.stdoutPath
    $stderr = Read-Log $job.stderrPath
    $job.output = ($stdout + "`n" + $stderr).Trim()

    if ($null -ne $script:steamProcess) {
        $script:steamProcess.Refresh()
        if (-not $script:steamProcess.HasExited) { return }
        $exitCode = $script:steamProcess.ExitCode
        $script:steamProcess.Dispose()
        $script:steamProcess = $null
        $successfulUpdate = $job.output -match "(?im)^\s*Success! App '$($job.appId)' (fully installed|already up to date)\.\s*$"
        if (($null -eq $exitCode -or $exitCode -eq 0) -and $successfulUpdate) {
            $job.status = 'succeeded'
            if ($job.autoFolder) {
                $app = @($script:config.apps | Where-Object { $_.appId -eq $job.appId }) | Select-Object -First 1
                try {
                    $resolved = Resolve-AppInstall $job.appId ''
                    if ($app -and $resolved.folder) {
                        $app.folder = $resolved.folder
                        if (-not $app.name -and $resolved.manifest.name) { $app.name = $resolved.manifest.name }
                    }
                } catch {
                    $job.output += "`n$($_.Exception.Message)"
                }
            }
        } else {
            $job.status = 'failed'
            if ($null -ne $exitCode) { $job.output += "`nSteamCMD exit code: $exitCode" }
        }
    } else {
        $old = Get-Process -Id $job.pid -ErrorAction SilentlyContinue
        if ($old -and $old.ProcessName -eq 'steamcmd') { return }
        $job.status = 'failed'
        $job.output += "`nManager restarted during this job; SteamCMD exit status could not be verified."
    }
    $job.finishedAt = (Get-Date).ToUniversalTime().ToString('o')
    Save-Config
}

function Public-State {
    Refresh-Job
    $job = $null
    if ($script:config.job) {
        $j = $script:config.job
        $job = @{
            id = $j.id; appId = $j.appId; status = $j.status
            startedAt = $j.startedAt; finishedAt = $j.finishedAt; output = $j.output
        }
    }
    $appsList = @($script:config.apps)
    $processSnapshot = @()
    if ($appsList.Count -gt 0) {
        $processSnapshot = @(Get-CimInstance Win32_Process)
    }
    return @{
        managerVersion = $ManagerVersion
        steamCmdPath = $script:config.steamCmdPath
        installRoot = $script:config.installRoot
        apps = @($appsList | ForEach-Object {
            $app = $_
            $name = $app.name
            $folder = $app.folder
            $installIssue = $null
            $installed = $null
            try {
                $installed = Get-AppTarget ([int]$app.appId)
            } catch {
                $installIssue = $_.Exception.Message
            }
            $executable = $null
            $process = $null
            if ($installed) {
                $folder = $installed.folder
                if (-not $name) { $name = $installed.name }
                $process = Find-RunningServer ([int]$app.appId) $installed.target $processSnapshot
                if ($process) { $executable = $process.Path }
            }
            [pscustomobject]@{
                appId = $app.appId; name = $name; folder = $folder; installIssue = $installIssue
                running = ($null -ne $process); executable = $executable; configFile = $app.configFile
            }
        })
        job = $job
    }
}

function Test-AllowedOrigin($origin, $configuredOrigin = 'https://degenerates.site') {
    if ($null -eq $origin) { return $false }
    $originText = [string]$origin
    if ([string]::IsNullOrWhiteSpace($originText)) { return $false }
    $normalizedConfigured = 'https://degenerates.site'
    if ($null -ne $configuredOrigin -and -not [string]::IsNullOrWhiteSpace([string]$configuredOrigin)) {
        $normalizedConfigured = ([string]$configuredOrigin).Trim().TrimEnd('/')
    }
    if ($originText -ieq $normalizedConfigured) { return $true }
    if ($originText -match '^http://(?:localhost|127\.0\.0\.1):([1-9][0-9]{0,4})$') {
        $originPort = [int]$Matches[1]
        if ($originPort -ge 1 -and $originPort -le 65535) { return $true }
    }
    return $false
}

function Test-ConstantTimeEquals($left, $right) {
    if ($null -eq $left -or $null -eq $right) { return $false }
    $leftBytes = [Text.Encoding]::UTF8.GetBytes([string]$left)
    $rightBytes = [Text.Encoding]::UTF8.GetBytes([string]$right)
    $maxLen = [Math]::Max($leftBytes.Length, $rightBytes.Length)
    $diff = $leftBytes.Length -bxor $rightBytes.Length
    for ($i = 0; $i -lt $maxLen; $i++) {
        $lb = 0
        $rb = 0
        if ($i -lt $leftBytes.Length) { $lb = [int]$leftBytes[$i] }
        if ($i -lt $rightBytes.Length) { $rb = [int]$rightBytes[$i] }
        $diff = $diff -bor ($lb -bxor $rb)
    }
    return ($diff -eq 0)
}

function Send-Json($context, [int]$status, $value) {
    $response = $context.Response
    $response.StatusCode = $status
    $response.KeepAlive = $false
    $response.ContentType = 'application/json; charset=utf-8'
    $response.Headers['Cache-Control'] = 'no-store'
    $response.Headers['Vary'] = 'Origin'
    $origin = [string]$context.Request.Headers['Origin']
    if (Test-AllowedOrigin $origin $AllowedOrigin) {
        $response.Headers['Access-Control-Allow-Origin'] = $origin
        $response.Headers['Access-Control-Allow-Private-Network'] = 'true'
    }
    $json = $value | ConvertTo-Json -Depth 8 -Compress
    $bytes = [Text.Encoding]::UTF8.GetBytes($json)
    $response.ContentLength64 = $bytes.Length
    try { $response.OutputStream.Write($bytes, 0, $bytes.Length) }
    finally { $response.Close() }
}

function Read-Body($request) {
    if ($request.ContentLength64 -gt 1048576) { throw 'Request body is too large.' }
    $reader = New-Object IO.StreamReader($request.InputStream, [Text.Encoding]::UTF8)
    $body = $reader.ReadToEnd()
    if ($body.Length -gt 1048576) { throw 'Request body is too large.' }
    if ([string]::IsNullOrWhiteSpace($body)) { throw 'Request body is empty.' }
    return $body | ConvertFrom-Json
}

function Browse-Path([string]$kind) {
    Add-Type -AssemblyName System.Windows.Forms
    if ($kind -eq 'steamcmd') {
        $dialog = New-Object Windows.Forms.OpenFileDialog
        try {
            $dialog.Filter = 'steamcmd.exe|steamcmd.exe'
            $dialog.Title = '选择 steamcmd.exe'
            if ($dialog.ShowDialog() -eq [Windows.Forms.DialogResult]::OK) { return $dialog.FileName }
            return $null
        } finally {
            $dialog.Dispose()
        }
    }
    $dialog = New-Object Windows.Forms.FolderBrowserDialog
    try {
        $dialog.Description = '选择游戏安装根目录（通常是 steamapps\common）'
        $dialog.ShowNewFolderButton = $true
        if ($dialog.ShowDialog() -eq [Windows.Forms.DialogResult]::OK) { return $dialog.SelectedPath }
        return $null
    } finally {
        $dialog.Dispose()
    }
}

function Check-Folder([string]$folder) {
    if ([string]::IsNullOrWhiteSpace($folder) -or $folder.Length -gt 255 -or
        $folder -match '[<>:"/\\|?*\x00-\x1F]' -or
        $folder.EndsWith('.') -or $folder.EndsWith(' ') -or
        $folder -match '^(?i:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)') {
        throw '安装文件夹名只能填写一级目录名，例如「帕鲁 (Server)」。请在「安装目录」中选择它的上一级目录。'
    }
}

function Assert-SafeLocalPath([string]$rawPath, [string]$label) {
    if ([string]::IsNullOrWhiteSpace($rawPath)) {
        throw "请在「安装目录」中选择有效的$label。"
    }
    $trimmed = $rawPath.Trim()
    if ($trimmed -notmatch '^[A-Za-z]:\\') {
        throw "$label必须是本地磁盘绝对路径（例如 D:\Servers），不支持网络共享路径或设备路径。"
    }
    try {
        $full = Normalize-FullPath $trimmed
    } catch {
        throw "$label路径格式无效。"
    }
    $volumeRoot = Normalize-FullPath ([IO.Path]::GetPathRoot($full))
    if ($full -ieq $volumeRoot) {
        throw "$label不能是磁盘根目录。"
    }
    $sysRoots = @($env:SystemRoot, $env:windir) | Where-Object { -not [string]::IsNullOrWhiteSpace($_) } | Select-Object -Unique
    foreach ($sysRoot in $sysRoots) {
        $normSysRoot = Normalize-FullPath $sysRoot
        if ($full -ieq $normSysRoot -or (Test-PathWithinRoot $full $normSysRoot)) {
            throw "$label不能位于 Windows 系统目录内。"
        }
    }
    Assert-NoReparsePointInTree $full
    return $full
}

function Check-Settings([string]$steamCmdPath, [string]$installRoot) {
    if ([string]::IsNullOrWhiteSpace($steamCmdPath)) {
        throw '请在「安装目录」中选择 steamcmd.exe 并保存。'
    }
    $normSteamCmd = Assert-SafeLocalPath $steamCmdPath 'SteamCMD 路径'
    if (-not (Test-Path -LiteralPath $normSteamCmd -PathType Leaf) -or
        [IO.Path]::GetFileName($normSteamCmd) -ine 'steamcmd.exe') {
        throw '请在「安装目录」中选择 steamcmd.exe 并保存。'
    }
    if ([string]::IsNullOrWhiteSpace($installRoot)) {
        throw '请在「安装目录」中选择已有的游戏安装根目录并保存。'
    }
    $normInstallRoot = Assert-SafeLocalPath $installRoot '游戏安装根目录'
    if (-not (Test-Path -LiteralPath $normInstallRoot -PathType Container)) {
        throw '请在「安装目录」中选择已有的游戏安装根目录并保存。'
    }
}

function Read-AppManifest([string]$appManifestPath, [int]$appId) {
    if (-not (Test-Path -LiteralPath $appManifestPath -PathType Leaf)) { return $null }
    $text = Get-Content -LiteralPath $appManifestPath -Raw -Encoding UTF8
    $idMatch = [regex]::Match($text, '(?im)^\s*"appid"\s+"([^"]+)"')
    if ($idMatch.Success -and $idMatch.Groups[1].Value -ne [string]$appId) { return $null }
    $nameMatch = [regex]::Match($text, '(?m)^\s*"name"\s+"([^"]+)"')
    $installdirMatch = [regex]::Match($text, '(?m)^\s*"installdir"\s+"([^"]+)"')
    if (-not ($installdirMatch.Success -or $idMatch.Success)) { return $null }
    $name = ''
    if ($nameMatch.Success) { $name = $nameMatch.Groups[1].Value }
    return @{ name = $name; folder = $installdirMatch.Groups[1].Value }
}

# Older managers could save the full installdir from a SteamCMD manifest.
function Get-InstallFolderName([string]$value, [string]$root) {
    if ($value.StartsWith('\\\\') -or -not $value.StartsWith('\\')) {
        $value = $value.Replace('\\', '\')
    }
    if ([IO.Path]::IsPathRooted($value)) {
        $path = [IO.Path]::GetFullPath($value).TrimEnd([IO.Path]::DirectorySeparatorChar)
        $parent = [IO.Path]::GetDirectoryName($path)
        if (-not $parent -or $parent.TrimEnd([IO.Path]::DirectorySeparatorChar) -ine $root.TrimEnd([IO.Path]::DirectorySeparatorChar)) {
            throw 'Steam 记录的安装位置不在当前游戏安装根目录下。请在「安装目录」中选择游戏文件夹的上一级目录。'
        }
        $value = [IO.Path]::GetFileName($path)
    }
    Check-Folder $value
    return $value
}

function Resolve-AppInstall([int]$appId, [string]$folder) {
    $root = [IO.Path]::GetFullPath($script:config.installRoot)
    if ($folder) { return @{ folder = Get-InstallFolderName $folder $root; manifest = $null } }

    $file = "appmanifest_$appId.acf"
    $library = (Get-Item -LiteralPath $root).Parent
    $steamApps = Join-Path (Split-Path $script:config.steamCmdPath -Parent) 'steamapps'
    $locations = @($steamApps)
    if ($library) { $locations = @($library.FullName, $steamApps) | Select-Object -Unique }
    $found = @{}
    $issue = $null
    foreach ($location in $locations) {
        $manifest = Read-AppManifest (Join-Path $location $file) $appId
        if (-not $manifest.folder) { continue }
        # Relative names in a separate SteamCMD library belong to that library's common directory.
        if ($location -eq $steamApps -and $location -ne $library.FullName -and
            -not [IO.Path]::IsPathRooted($manifest.folder)) { continue }
        try {
            $candidate = Get-InstallFolderName $manifest.folder $root
        } catch {
            $issue = $_.Exception.Message
            continue
        }
        $item = Get-Item -LiteralPath (Join-Path $root $candidate) -ErrorAction SilentlyContinue
        if ($item.PSIsContainer -and -not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            $found[$candidate] = $manifest
        }
    }

    # force_install_dir can keep the manifest in the installation's own steamapps.
    foreach ($child in (Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue)) {
        if ($child.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
        $manifest = Read-AppManifest (Join-Path $child.FullName "steamapps\$file") $appId
        if (-not $manifest) {
            if ($found.ContainsKey($child.Name)) { continue }
            $marker = Get-Item -LiteralPath (Join-Path $child.FullName 'steam_appid.txt') -ErrorAction SilentlyContinue
            if (-not $marker -or $marker.PSIsContainer -or $marker.Length -gt 64 -or
                ($marker.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
                ([string](Get-Content -LiteralPath $marker.FullName -Raw)).Trim() -ne [string]$appId) { continue }
        }
        Check-Folder $child.Name
        if (-not $found.ContainsKey($child.Name) -or $manifest.name) { $found[$child.Name] = $manifest }
    }
    if ($found.Count -gt 1) { throw "找到多个 App ID $appId 的安装。请在「添加服务器」中填写要管理的安装文件夹名。" }
    if ($found.Count -eq 1) {
        $candidate = @($found.Keys)[0]
        return @{ folder = $candidate; manifest = $found[$candidate] }
    }
    if ($issue) { throw $issue }
    return @{ folder = ''; manifest = $null }
}

function Find-ServerExecutable([string]$target) {
    $files = @(Get-ChildItem -LiteralPath $target -Filter '*.exe' -File -Recurse -ErrorAction SilentlyContinue)
    $preferred = $files | Where-Object { $_.Name -match '(?i)(server|dedicated|headless)' -and $_.Name -notmatch '(?i)(steamcmd|unins|crash|redist)' } | Select-Object -First 1
    if ($preferred) { return $preferred.FullName }
    if ($files.Count -eq 1) { return $files[0].FullName }
    return $null
}

function Normalize-FullPath([string]$path) {
    $full = [IO.Path]::GetFullPath($path)
    $rootPath = [IO.Path]::GetPathRoot($full)
    if ($full.Length -gt $rootPath.Length) {
        $full = $full.TrimEnd([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar)
    }
    return $full
}

function Get-NormalizedDirPrefix([string]$dir) {
    $sep = [IO.Path]::DirectorySeparatorChar
    $norm = Normalize-FullPath $dir
    if ($norm.EndsWith([string]$sep)) { return $norm }
    return $norm + $sep
}

function Test-PathWithinRoot($path, $root) {
    if ($null -eq $path -or $null -eq $root) { return $false }
    $pathText = [string]$path
    $rootText = [string]$root
    if ([string]::IsNullOrWhiteSpace($pathText) -or [string]::IsNullOrWhiteSpace($rootText)) { return $false }
    if ($pathText -match '^(?:\\\?\?\\|\\\\[\?\.]\\|\\Device\\)') { return $false }
    try {
        $fullPath = Normalize-FullPath $pathText
        $prefix = Get-NormalizedDirPrefix $rootText
        return $fullPath.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)
    } catch {
        return $false
    }
}

function Assert-NoReparsePointInTree([string]$path, [string]$root = '') {
    $fullPath = Normalize-FullPath $path
    if (-not [string]::IsNullOrWhiteSpace($root)) {
        $fullRoot = Normalize-FullPath $root
        if ($fullPath -ine $fullRoot -and -not (Test-PathWithinRoot $fullPath $fullRoot)) {
            throw '路径必须位于目标目录内。'
        }
    }
    $volumeRoot = Normalize-FullPath ([IO.Path]::GetPathRoot($fullPath))
    $current = $fullPath
    while ($current) {
        if ($current -ieq $volumeRoot) { break }
        try {
            $attr = [IO.File]::GetAttributes($current)
            if (($attr -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
                throw '不允许访问符号链接或目录联接点。'
            }
        } catch {
            $ex = $_.Exception
            if ($ex -is [Management.Automation.MethodInvocationException] -and $null -ne $ex.InnerException) {
                $ex = $ex.InnerException
            }
            if (($ex -is [IO.FileNotFoundException]) -or ($ex -is [IO.DirectoryNotFoundException])) {
                # Segment does not exist yet; continue checking existing ancestor directories.
            } else {
                throw
            }
        }
        $parent = [IO.Path]::GetDirectoryName($current)
        if (-not $parent) { break }
        $parent = Normalize-FullPath $parent
        if ($parent -ieq $current) { break }
        $current = $parent
    }
}

function Assert-AllowedConfigExtension([string]$path) {
    $blockedExtensions = @(
        '.ps1', '.psm1', '.psd1', '.bat', '.cmd', '.exe', '.vbs', '.vbe',
        '.js', '.jse', '.wsf', '.wsh', '.msi', '.msp', '.dll', '.scr',
        '.com', '.hta', '.reg', '.lnk', '.pif', '.cpl', '.sh'
    )
    $allowedExtensions = @(
        '.ini', '.json', '.cfg', '.txt', '.xml', '.yaml', '.yml',
        '.toml', '.conf', '.config', '.properties', '.vdf'
    )
    $fileName = [IO.Path]::GetFileName($path)
    $ext = [IO.Path]::GetExtension($path)
    if ($ext) {
        $lowerExt = $ext.ToLowerInvariant()
        if ($blockedExtensions -contains $lowerExt) {
            throw "不允许读写脚本或可执行文件类型（$lowerExt）。"
        }
        if ($allowedExtensions -notcontains $lowerExt) {
            throw "不支持的配置文件类型（$lowerExt）。仅允许纯文本配置文件。"
        }
        return
    }
    if ($fileName -ine 'config') {
        throw '不支持无扩展名的配置文件。'
    }
}

function Get-AppTarget([int]$appId) {
    $app = @($script:config.apps | Where-Object { $_.appId -eq $appId }) | Select-Object -First 1
    if (-not $app) { throw 'App ID is not configured.' }
    Check-Settings $script:config.steamCmdPath $script:config.installRoot
    $resolved = Resolve-AppInstall $appId ([string]$app.folder)
    if (-not $resolved.folder) { throw '未找到对应的 Steam 安装清单。请检查游戏安装根目录，或为此 App ID 填写已有的安装文件夹名。' }
    Check-Folder $resolved.folder
    $root = Normalize-FullPath $script:config.installRoot
    $target = Normalize-FullPath (Join-Path $root $resolved.folder)
    if (-not (Test-PathWithinRoot $target $root)) { throw 'Install folder is outside the configured root.' }
    if (-not (Test-Path -LiteralPath $target -PathType Container)) { throw "未找到安装文件夹「$($resolved.folder)」。请检查游戏安装根目录，或点击「下载／更新」。" }
    Assert-NoReparsePointInTree $target $root
    return @{ app = $app; target = $target; folder = $resolved.folder; name = $resolved.manifest.name }
}

function Get-ProcessExecutablePath($process, [object[]]$processSnapshot = $null) {
    if ($null -eq $process) { return $null }
    if ($process.PSObject.Properties.Name -contains 'ExecutablePath') {
        if ($process.ExecutablePath) { return [string]$process.ExecutablePath }
        return $null
    }
    $procId = $null
    if ($process.PSObject.Properties.Name -contains 'Id') { $procId = [int]$process.Id }
    elseif ($process.PSObject.Properties.Name -contains 'ProcessId') { $procId = [int]$process.ProcessId }

    if ($null -ne $processSnapshot -and $null -ne $procId) {
        $snap = $processSnapshot | Where-Object { $_.ProcessId -eq $procId } | Select-Object -First 1
        if ($snap -and $snap.ExecutablePath) { return [string]$snap.ExecutablePath }
    }
    try {
        if ($process.PSObject.Properties.Name -contains 'Path' -and $process.Path) {
            return [string]$process.Path
        }
    } catch { }
    if ($null -ne $procId -and $null -eq $processSnapshot) {
        try {
            $wmi = Get-CimInstance Win32_Process -Filter "ProcessId = $procId" -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($wmi -and $wmi.ExecutablePath) { return [string]$wmi.ExecutablePath }
        } catch { }
    }
    return $null
}

function Test-ProcessInTarget($process, [string]$target, [object[]]$processSnapshot = $null) {
    $exePath = Get-ProcessExecutablePath $process $processSnapshot
    if (-not $exePath) { return $false }
    return Test-PathWithinRoot $exePath $target
}

function Find-RunningServers([int]$appId, [string]$target, [object[]]$processSnapshot = $null) {
    $snapshot = $processSnapshot
    if ($null -eq $snapshot) {
        $snapshot = @(Get-CimInstance Win32_Process)
    }

    $results = New-Object 'System.Collections.Generic.List[object]'
    $seenPids = @{}

    if ($script:serverProcesses.ContainsKey($appId)) {
        $trackedPid = [int]$script:serverProcesses[$appId]
        $trackedProc = Get-Process -Id $trackedPid -ErrorAction SilentlyContinue
        if ($trackedProc -and (Test-ProcessInTarget $trackedProc $target $snapshot)) {
            $trackedExe = Get-ProcessExecutablePath $trackedProc $snapshot
            $results.Add([pscustomobject]@{
                Id = $trackedProc.Id
                Path = $trackedExe
                Process = $trackedProc
            })
            $seenPids[$trackedProc.Id] = $true
        } else {
            # Evict stale or reused PID whose executable is not verified inside target.
            $script:serverProcesses.Remove($appId)
        }
    }

    foreach ($entry in $snapshot) {
        if (-not (Test-ProcessInTarget $entry $target $snapshot)) { continue }
        $entryPid = [int]$entry.ProcessId
        if ($seenPids.ContainsKey($entryPid)) { continue }
        $proc = Get-Process -Id $entryPid -ErrorAction SilentlyContinue
        if ($proc) {
            $results.Add([pscustomobject]@{
                Id = $proc.Id
                Path = [string]$entry.ExecutablePath
                Process = $proc
            })
            $seenPids[$proc.Id] = $true
        }
    }

    return $results.ToArray()
}

function Find-RunningServer([int]$appId, [string]$target, [object[]]$processSnapshot = $null) {
    $all = @(Find-RunningServers $appId $target $processSnapshot)
    if ($all.Count -gt 0) { return $all[0] }
    return $null
}

function Get-ConfigPath([int]$appId) {
    $resolved = Get-AppTarget $appId
    $app = $resolved.app
    if (-not $app.configFile) { throw '请先选择服务器配置文件。' }
    if ([IO.Path]::IsPathRooted([string]$app.configFile)) {
        throw '配置文件必须位于服务器安装目录内。'
    }
    $path = Normalize-FullPath (Join-Path $resolved.target $app.configFile)
    if (-not (Test-PathWithinRoot $path $resolved.target)) {
        throw '配置文件必须位于服务器安装目录内。'
    }
    Assert-NoReparsePointInTree $path $resolved.target
    Assert-AllowedConfigExtension $path
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        throw '配置文件必须位于服务器安装目录内。'
    }
    return @{ app = $app; target = $resolved.target; path = $path }
}

function Browse-Config([int]$appId) {
    $resolved = Get-AppTarget $appId
    Add-Type -AssemblyName System.Windows.Forms
    $dialog = New-Object Windows.Forms.OpenFileDialog
    try {
        $dialog.InitialDirectory = $resolved.target
        $dialog.Filter = '配置文件|config;*.config;*.ini;*.cfg;*.json;*.xml;*.yaml;*.yml;*.toml;*.conf;*.properties;*.vdf;*.txt'
        if ($dialog.ShowDialog() -ne [Windows.Forms.DialogResult]::OK) { return $null }
        $selectedFile = $dialog.FileName
    } finally {
        $dialog.Dispose()
    }
    $path = Normalize-FullPath $selectedFile
    $targetPrefix = Get-NormalizedDirPrefix $resolved.target
    if (-not $path.StartsWith($targetPrefix, [StringComparison]::OrdinalIgnoreCase)) {
        throw '配置文件必须位于服务器安装目录内。'
    }
    Assert-NoReparsePointInTree $path $resolved.target
    Assert-AllowedConfigExtension $path
    $configFile = $path.Substring($targetPrefix.Length)
    if ($resolved.app.PSObject.Properties.Name -contains 'configFile') {
        $resolved.app.configFile = $configFile
    } else {
        $resolved.app | Add-Member -MemberType NoteProperty -Name configFile -Value $configFile
    }
    Save-Config
    return $resolved.app.configFile
}

function Start-Server([int]$appId) {
    $resolved = Get-AppTarget $appId
    $existing = Find-RunningServer $appId $resolved.target
    if ($existing) { throw 'Server is already running.' }
    $exe = Find-ServerExecutable $resolved.target
    if (-not $exe) { throw '找不到服务器可执行文件。请在安装目录中放置包含 server 或 dedicated 的 exe。' }
    $process = Start-Process -FilePath $exe -WorkingDirectory $resolved.target -PassThru
    $script:serverProcesses[$appId] = $process.Id
    Save-Config
}

function Wait-ServerProcessesExit([int]$appId, [string]$target, [int]$timeoutMs) {
    $deadline = [DateTime]::UtcNow.AddMilliseconds($timeoutMs)
    while ([DateTime]::UtcNow -lt $deadline) {
        $remaining = @(Find-RunningServers $appId $target)
        if ($remaining.Count -eq 0) { return $true }
        Start-Sleep -Milliseconds 200
    }
    return (@(Find-RunningServers $appId $target).Count -eq 0)
}

function Stop-Server([int]$appId) {
    $resolved = Get-AppTarget $appId
    $runningList = @(Find-RunningServers $appId $resolved.target)
    if ($runningList.Count -gt 0) {
        $anyGraceful = $false
        foreach ($running in $runningList) {
            $procId = [int]$running.Id
            $proc = $running.Process
            $gracefulRequested = $false
            if ($proc) {
                try { $gracefulRequested = $proc.CloseMainWindow() } catch { $gracefulRequested = $false }
            }
            if ($gracefulRequested) {
                $anyGraceful = $true
            } else {
                try { & taskkill.exe /PID $procId /T 2>$null | Out-Null } catch { }
            }
        }

        $gracefulWaitMs = 2000
        if ($anyGraceful) { $gracefulWaitMs = 5000 }
        $exited = Wait-ServerProcessesExit $appId $resolved.target $gracefulWaitMs

        if (-not $exited) {
            $stillRunningList = @(Find-RunningServers $appId $resolved.target)
            foreach ($stillRunning in $stillRunningList) {
                $killPid = [int]$stillRunning.Id
                try { & taskkill.exe /PID $killPid /T /F 2>$null | Out-Null } catch { }
                $check = Get-Process -Id $killPid -ErrorAction SilentlyContinue
                if ($check -and (Test-ProcessInTarget $check $resolved.target)) {
                    Stop-Process -Id $killPid -Force -ErrorAction SilentlyContinue
                }
            }
            $exited = Wait-ServerProcessesExit $appId $resolved.target 5000
        }

        if (-not $exited) {
            throw '停止服务器超时，目标进程尚未完全退出，请稍后重试。'
        }
    }
    $script:serverProcesses.Remove($appId)
}

function Format-WindowsArgument([string]$arg) {
    if ($null -eq $arg -or $arg.Length -eq 0) { return '""' }
    if ($arg -notmatch '[\s"]') { return $arg }
    $escaped = [regex]::Replace($arg, '(\\*)"', '$1$1\"')
    $escaped = [regex]::Replace($escaped, '(\\+)$', '$1$1')
    return '"' + $escaped + '"'
}

function Build-SteamCmdArguments([string]$appIdText, [string]$targetDir) {
    if ($appIdText -notmatch '^\d+$' -or [long]$appIdText -le 0 -or [long]$appIdText -gt [int]::MaxValue) {
        throw 'Invalid App ID.'
    }
    $argList = New-Object 'System.Collections.Generic.List[string]'
    if (-not [string]::IsNullOrWhiteSpace($targetDir)) {
        if ($targetDir -match '[\r\n\x00"]') {
            throw 'Install directory path contains invalid characters.'
        }
        $argList.Add('+force_install_dir')
        $argList.Add((Format-WindowsArgument $targetDir))
    }
    $argList.Add('+login')
    $argList.Add('anonymous')
    $argList.Add('+app_update')
    $argList.Add($appIdText)
    $argList.Add('+quit')
    return $argList.ToArray()
}

function Start-Update($appId) {
    $appIdText = ([string]$appId).Trim()
    if ($appIdText -notmatch '^\d+$' -or [long]$appIdText -le 0 -or [long]$appIdText -gt [int]::MaxValue) {
        throw 'Invalid App ID.'
    }
    $parsedAppId = [int]$appIdText
    Refresh-Job
    if ($script:config.job -and $script:config.job.status -eq 'running') {
        throw 'A SteamCMD job is already running.'
    }
    $app = @($script:config.apps | Where-Object { $_.appId -eq $parsedAppId }) | Select-Object -First 1
    if ($null -eq $app) { throw 'App ID is not configured.' }
    Check-Settings $script:config.steamCmdPath $script:config.installRoot
    $resolved = Resolve-AppInstall $parsedAppId ([string]$app.folder)
    if ($resolved.folder) { Check-Folder $resolved.folder }

    $root = Normalize-FullPath $script:config.installRoot
    $target = $root
    if ($resolved.folder) { $target = Normalize-FullPath (Join-Path $root $resolved.folder) }
    if ($target -ine $root -and -not (Test-PathWithinRoot $target $root)) {
        throw 'Install folder is outside the configured root.'
    }
    Assert-NoReparsePointInTree $root
    Assert-NoReparsePointInTree $target $root
    $processSnapshot = @(Get-CimInstance Win32_Process)
    $running = $processSnapshot | Where-Object {
        Test-ProcessInTarget $_ $target $processSnapshot
    } | Select-Object -First 1
    if ($running) { throw 'A game server in this folder is running. Stop it before updating.' }

    [System.IO.Directory]::CreateDirectory($target) | Out-Null
    [System.IO.Directory]::CreateDirectory($logDir) | Out-Null
    $jobId = [guid]::NewGuid().ToString('N')
    $out = Join-Path $logDir "$jobId.out.log"
    $err = Join-Path $logDir "$jobId.err.log"
    if ($resolved.folder) {
        [string[]]$steamArgs = Build-SteamCmdArguments $appIdText $target
    } else {
        [string[]]$steamArgs = Build-SteamCmdArguments $appIdText ''
    }
    $script:steamProcess = Start-Process -FilePath $script:config.steamCmdPath -ArgumentList $steamArgs `
        -WorkingDirectory (Split-Path $script:config.steamCmdPath -Parent) -PassThru `
        -RedirectStandardOutput $out -RedirectStandardError $err
    # Keep a process handle so Windows can report ExitCode after it exits.
    $null = $script:steamProcess.Handle
    $script:config.job = [pscustomobject]@{
        id = $jobId; appId = $parsedAppId; status = 'running'
        startedAt = (Get-Date).ToUniversalTime().ToString('o')
        finishedAt = $null; output = ''; pid = $script:steamProcess.Id
        stdoutPath = $out; stderrPath = $err; autoFolder = [string]::IsNullOrWhiteSpace([string]$app.folder)
    }
    Save-Config
}

$listener = New-Object Net.HttpListener
$listener.IgnoreWriteExceptions = $true
$listener.Prefixes.Add("http://127.0.0.1:$Port/")
$listener.Start()
Write-Host "SteamCMD manager listening on http://127.0.0.1:$Port/"
Write-Host "SteamCMD manager version: $ManagerVersion"
Write-Host "Open $AllowedOrigin/game-gallery/server-manager on this Windows machine."
Write-Host "Pairing key: $($script:config.token)"

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        try {
            $request = $context.Request
            $origin = [string]$request.Headers['Origin']
            if ($request.Url.Host -ne '127.0.0.1' -or
                -not (Test-AllowedOrigin $origin $AllowedOrigin)) {
                Send-Json $context 403 @{ error = 'Origin is not allowed.' }
                continue
            }
            if ($request.HttpMethod -eq 'OPTIONS') {
                $context.Response.Headers['Access-Control-Allow-Origin'] = $origin
                $context.Response.Headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, OPTIONS'
                $context.Response.Headers['Access-Control-Allow-Headers'] = 'Content-Type, X-Manager-Token'
                $context.Response.Headers['Access-Control-Allow-Private-Network'] = 'true'
                $context.Response.Headers['Vary'] = 'Origin'
                $context.Response.StatusCode = 204
                $context.Response.Close()
                continue
            }
            $providedToken = $request.Headers['X-Manager-Token']
            if ([string]::IsNullOrEmpty($providedToken) -or
                -not (Test-ConstantTimeEquals $providedToken $script:config.token)) {
                Send-Json $context 401 @{ error = 'Incorrect pairing key.' }
                continue
            }

            $path = $request.Url.AbsolutePath.TrimEnd('/')
            if ($request.HttpMethod -eq 'GET' -and $path -eq '/api/state') {
                Send-Json $context 200 (Public-State)
            } elseif ($request.HttpMethod -eq 'GET' -and $path -eq '/api/browse') {
                $kind = [string]$context.Request.QueryString['kind']
                if ($kind -notin @('folder', 'steamcmd')) { throw 'Invalid browse kind.' }
                $selected = Browse-Path $kind
                Send-Json $context 200 @{ path = $selected }
            } elseif ($request.HttpMethod -eq 'PUT' -and $path -eq '/api/settings') {
                Refresh-Job
                if ($script:config.job -and $script:config.job.status -eq 'running') { throw 'Cannot change folders during an update.' }
                $body = Read-Body $request
                Check-Settings ([string]$body.steamCmdPath) ([string]$body.installRoot)
                $script:config.steamCmdPath = Normalize-FullPath ([string]$body.steamCmdPath).Trim()
                $script:config.installRoot = Normalize-FullPath ([string]$body.installRoot).Trim()
                Save-Config
                Send-Json $context 200 (Public-State)
            } elseif ($request.HttpMethod -eq 'POST' -and $path -eq '/api/apps') {
                $body = Read-Body $request
                $id = [string]$body.appId
                if ($id -notmatch '^[1-9][0-9]{0,9}$' -or [long]$id -gt [int]::MaxValue) { throw 'Invalid App ID.' }
                $appName = ([string]$body.name).Trim()
                $folder = ([string]$body.folder).Trim()
                if ($appName.Length -gt 100) { throw 'Invalid game name.' }
                if ($folder) { Check-Folder $folder }
                $other = @($script:config.apps | Where-Object { $folder -and $_.folder -ieq $folder -and $_.appId -ne [int]$id })
                if ($other.Count -gt 0) { throw 'This folder is already assigned to another App ID.' }
                $saved = $script:config.apps | Where-Object { $_.appId -eq [int]$id } | Select-Object -First 1
                if ($saved) {
                    if ($appName) { $saved.name = $appName }
                    if ($folder -and $folder -ine $saved.folder) { $saved.configFile = '' }
                    $saved.folder = $folder
                } else {
                    $script:config.apps += @([pscustomobject]@{ appId = [int]$id; name = $appName; folder = $folder; configFile = '' })
                }
                Save-Config
                Send-Json $context 200 (Public-State)
            } elseif ($path -match '^/api/apps/([1-9][0-9]*)$' -and $request.HttpMethod -eq 'DELETE') {
                $id = [int]$Matches[1]
                Refresh-Job
                if ($script:config.job -and $script:config.job.status -eq 'running') { throw 'Cannot delete a configuration during an update.' }
                $script:config.apps = @($script:config.apps | Where-Object { $_.appId -ne $id })
                Save-Config
                Send-Json $context 200 (Public-State)
            } elseif ($path -match '^/api/apps/([1-9][0-9]*)/update$' -and $request.HttpMethod -eq 'POST') {
                Start-Update $Matches[1]
                Send-Json $context 200 (Public-State)
            } elseif ($path -match '^/api/apps/([1-9][0-9]*)/start$' -and $request.HttpMethod -eq 'POST') {
                Start-Server ([int]$Matches[1])
                Send-Json $context 200 (Public-State)
            } elseif ($path -match '^/api/apps/([1-9][0-9]*)/stop$' -and $request.HttpMethod -eq 'POST') {
                Stop-Server ([int]$Matches[1])
                Send-Json $context 200 (Public-State)
            } elseif ($path -match '^/api/apps/([1-9][0-9]*)/restart$' -and $request.HttpMethod -eq 'POST') {
                $restartId = [int]$Matches[1]
                Stop-Server $restartId
                Start-Server $restartId
                Send-Json $context 200 (Public-State)
            } elseif ($path -match '^/api/apps/([1-9][0-9]*)/config/browse$' -and $request.HttpMethod -eq 'GET') {
                Send-Json $context 200 @{ path = Browse-Config ([int]$Matches[1]) }
            } elseif ($path -match '^/api/apps/([1-9][0-9]*)/config$' -and $request.HttpMethod -eq 'GET') {
                $serverConfigFile = Get-ConfigPath ([int]$Matches[1])
                Send-Json $context 200 @{ file = $serverConfigFile.app.configFile; content = [IO.File]::ReadAllText($serverConfigFile.path, [Text.Encoding]::UTF8) }
            } elseif ($path -match '^/api/apps/([1-9][0-9]*)/config$' -and $request.HttpMethod -eq 'PUT') {
                $serverConfigFile = Get-ConfigPath ([int]$Matches[1])
                $body = Read-Body $request
                if ([string]$body.content -and ([string]$body.content).Length -gt 1048576) { throw 'Configuration file is too large.' }
                [IO.File]::WriteAllText($serverConfigFile.path, [string]$body.content, [Text.UTF8Encoding]::new($false))
                Send-Json $context 200 (Public-State)
            } else {
                Send-Json $context 404 @{ error = 'Unknown endpoint.' }
            }
        } catch {
            Write-Warning $_.Exception.Message
            try { Send-Json $context 400 @{ error = $_.Exception.Message } } catch { }
        }
    }
} finally {
    $listener.Stop()
    $listener.Close()
}
