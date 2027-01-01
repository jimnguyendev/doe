#!/usr/bin/env node
// Writes the whole screen to a PNG: node tools/windows/shot.mjs window.png
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

const script = `
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type 'using System.Runtime.InteropServices; public class Dpi { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }'
[void][Dpi]::SetProcessDPIAware()
$all = [System.Windows.Forms.SystemInformation]::VirtualScreen
$picture = New-Object System.Drawing.Bitmap $all.Width, $all.Height
$pen = [System.Drawing.Graphics]::FromImage($picture)
$pen.CopyFromScreen($all.Location, [System.Drawing.Point]::Empty, $all.Size)
$picture.Save($env:SHOT, 'Png')
"$($all.Width) x $($all.Height)"`
execFileSync('powershell', ['-NoProfile', '-Command', script], { stdio: 'inherit', env: { ...process.env, SHOT: resolve(process.argv[2] ?? 'window.png') } })
