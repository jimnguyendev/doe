# Installs Doe for one person, without an administrator:
#   powershell -ExecutionPolicy Bypass -File install.ps1
# Takes it away again:
#   powershell -ExecutionPolicy Bypass -File install.ps1 -Uninstall
# DOE_PREFIX is where it goes, %LOCALAPPDATA%\Programs\Doe when it is not set.
param([switch]$Uninstall)
$ErrorActionPreference = 'Stop'
$to = if ($env:DOE_PREFIX) { $env:DOE_PREFIX } elseif ($Uninstall -and (Test-Path (Join-Path $PSScriptRoot 'bin\doe-app.exe'))) { $PSScriptRoot } else { Join-Path $env:LOCALAPPDATA 'Programs\Doe' }
if (-not [IO.Path]::IsPathRooted($to)) { throw "DOE_PREFIX is $to, which is not a full path." }
$bin = Join-Path $to 'bin'
$link = Join-Path ([Environment]::GetFolderPath('Programs')) 'Doe.lnk'

# Read without expanding, so that %NAME% in the PATH of a person stays as it is.
function Edit-Path([scriptblock]$change) {
  $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment')
  try {
    $was = [string]$key.GetValue('Path', '', 'DoNotExpandEnvironmentNames')
    $parts = @(& $change @($was -split ';' | Where-Object { $_ }))
    $now = $parts -join ';'
    if ($now -eq $was) { return $false }
    $key.SetValue('Path', $now, 'ExpandString')
  } finally { $key.Dispose() }
  # Tells the programs that are open. Setting any variable this way sends the message.
  [Environment]::SetEnvironmentVariable('DOE_INSTALL', $null, 'User')
  return $true
}

function Remove-Files {
  foreach ($name in 'bin\doe.exe', 'bin\doe-app.exe', 'install.ps1') { Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $to $name) }
  foreach ($name in 'share\doe', 'share\licenses\doe') { Remove-Item -Recurse -Force -ErrorAction SilentlyContinue (Join-Path $to $name) }
  foreach ($name in 'share\licenses', 'share', 'bin', '') {
    $folder = Join-Path $to $name
    if ((Test-Path $folder) -and -not (Get-ChildItem -Force $folder)) { Remove-Item -Force $folder }
  }
}

$open = Get-Process doe, doe-app -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($bin, 'OrdinalIgnoreCase') }
if ($open) { throw 'Doe is open. Close it, then run this again.' }

if ($Uninstall) {
  if (-not (Test-Path (Join-Path $bin 'doe-app.exe'))) { throw "Doe is not in $to. Set DOE_PREFIX to the folder it was put in." }
  Remove-Files
  Remove-Item -Force -ErrorAction SilentlyContinue $link
  [void](Edit-Path { param($parts) $parts | Where-Object { $_ -ne $bin } })
  if (Test-Path (Join-Path $bin 'doe-app.exe')) { throw "Doe could not be taken away from $to." }
  Write-Host "Doe is gone from $to."
  Write-Host "Your history is still in $env:LOCALAPPDATA\Doe, your settings in $env:APPDATA\Doe, and your secrets in the Credential Manager."
  return
}

if (-not (Test-Path (Join-Path $PSScriptRoot 'bin\doe-app.exe'))) { throw 'Run install.ps1 from the folder the zip made.' }
if ([IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\') -eq [IO.Path]::GetFullPath($to).TrimEnd('\')) { throw "This is the Doe that is already in $to. Run install.ps1 from the folder the zip made, or with -Uninstall." }
Remove-Files
New-Item -ItemType Directory -Force $to | Out-Null
foreach ($name in 'bin', 'share', 'install.ps1') { Copy-Item -Recurse -Force (Join-Path $PSScriptRoot $name) $to }
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($link)
$shortcut.TargetPath = Join-Path $bin 'doe-app.exe'
$shortcut.WorkingDirectory = $env:USERPROFILE
$shortcut.Save()
Write-Host "Doe is in $bin and in the Start menu. To take it away: powershell -ExecutionPolicy Bypass -File `"$to\install.ps1`" -Uninstall"
if (Edit-Path { param($parts) if ($parts -contains $bin) { $parts } else { @($parts) + $bin } }) { Write-Host "$bin is now on your PATH. Terminals that are open do not see it yet." }
