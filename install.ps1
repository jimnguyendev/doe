# Installs the newest release of Doe for one person, without an administrator:
#   irm https://raw.githubusercontent.com/jimnguyendev/doe/main/install.ps1 | iex
# DOE_VERSION picks a release, such as 0.1.0.
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  $repo = 'https://github.com/jimnguyendev/doe'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

  if ($env:OS -ne 'Windows_NT') { throw 'This is for Windows. On a Mac or Linux use install.sh.' }
  $processor = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
  if ($processor -ne 'AMD64') { throw "There is no Doe for Windows on $processor yet." }

  $version = $env:DOE_VERSION
  if (-not $version) {
    $ask = [Net.WebRequest]::Create("$repo/releases/latest")
    $ask.Method = 'HEAD'
    $reply = $ask.GetResponse()
    $version = ($reply.ResponseUri.AbsoluteUri -split '/v')[-1]
    $reply.Close()
  }
  if ($version -notmatch '^[0-9][0-9A-Za-z.-]*$') { throw "No release of Doe was found at $repo/releases." }

  $work = Join-Path ([IO.Path]::GetTempPath()) "doe-$([Guid]::NewGuid())"
  New-Item -ItemType Directory $work | Out-Null
  try {
    $name = "doe-$version-windows-x86_64"
    Write-Host "Doe $version for Windows, x86_64"
    foreach ($file in "$name.zip", 'SHA256SUMS') { Invoke-WebRequest -UseBasicParsing "$repo/releases/download/v$version/$file" -OutFile (Join-Path $work $file) }
    $want = Get-Content (Join-Path $work 'SHA256SUMS') | ForEach-Object { $sum, $file = $_ -split '\s+\*?'; if ($file -eq "$name.zip") { $sum } }
    $got = (Get-FileHash -Algorithm SHA256 (Join-Path $work "$name.zip")).Hash
    if (-not $want -or $got -ne $want) { throw 'The download is not what the release says it is. Nothing was installed.' }
    Expand-Archive (Join-Path $work "$name.zip") $work
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $work "$name\install.ps1")
    if ($LASTEXITCODE) { throw 'Doe was not installed.' }
  } finally { Remove-Item -Recurse -Force $work }
}
