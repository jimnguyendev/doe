#!/usr/bin/env node
// Moves, maximizes, minimizes and closes the open window of Doe with the mouse: node tools/windows/frame.mjs
import { execFileSync } from 'node:child_process'

const script = `
$ErrorActionPreference = 'Stop'
Add-Type @'
using System; using System.Runtime.InteropServices;
public struct Box { public int L, T, R, B; }
public struct Spot { public int X, Y; }
public class Win {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr w, out Box b);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr w, ref Spot p);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr w, out Box b);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr w, IntPtr after, int x, int y, int wide, int high, uint how);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr w);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr w);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr w, int how);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr w);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint what, int x, int y, uint data, UIntPtr more);
}
'@
[void][Win]::SetProcessDPIAware()
$app = Get-Process doe-app
$w = $app.MainWindowHandle
function Box { $b = New-Object Box; [void][Win]::GetWindowRect($w, [ref]$b); $b }
function Inside { $b = New-Object Box; [void][Win]::GetClientRect($w, [ref]$b); $p = New-Object Spot; [void][Win]::ClientToScreen($w, [ref]$p); $b.L += $p.X; $b.R += $p.X; $b.T += $p.Y; $b.B += $p.Y; $b }
function Button($from_right) { $b = Inside; Click ($b.R - $from_right) ($b.T + 16) }
function To($x, $y) { [void][Win]::SetCursorPos($x, $y); Start-Sleep -Milliseconds 120 }
function Down { [Win]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 15 }
function Up { [Win]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 15 }
function Click($x, $y) { To $x $y; Down; Up; Start-Sleep -Milliseconds 900 }
function Check($name, $ok) { "$(if ($ok) { 'ok  ' } else { 'FAIL' }) $name"; if (-not $ok) { $script:bad = 1 } }
$bad = 0
[void][Win]::SetForegroundWindow($w)
# Small, so that a computer which draws without a graphics card keeps up with two quick presses.
[void][Win]::SetWindowPos($w, [IntPtr]::Zero, 20, 20, 940, 560, 4)
Start-Sleep 2
$a = Box; $in = Inside
Check 'there is no title bar above the window' ($in.T - $a.T -le 1)
$x = $a.L + 400; $y = $a.T + 16
To $x $y; Down; for ($i = 1; $i -le 8; $i++) { To ($x + 5 * $i) ($y + 3 * $i) }; Up; Start-Sleep -Milliseconds 500
$b = Box
Check "dragging the top moves it by $($b.L - $a.L), $($b.T - $a.T)" ($b.L - $a.L -gt 20 -and $b.T - $a.T -gt 10)
To ($x - 200) ($y + 200); To ($x - 300) ($y + 250)
$c = Box
Check 'it stays when the button is let go' ($c.L -eq $b.L -and $c.T -eq $b.T)
To ($b.L + 400) ($b.T + 16); Down; Up; Down; Up; Start-Sleep -Milliseconds 900
Check 'pressing the top twice maximizes it' ([Win]::IsZoomed($w))
if (-not [Win]::IsZoomed($w)) { Button 69; Check 'the middle button maximizes it' ([Win]::IsZoomed($w)) }
Button 69
Check 'the middle button gives its size back' (-not [Win]::IsZoomed($w) -and -not [Win]::IsIconic($w))
Button 115
Check 'the left button puts it away' ([Win]::IsIconic($w))
[void][Win]::ShowWindow($w, 9); Start-Sleep -Milliseconds 900
Button 23
Start-Sleep 2
Check 'the right button closes it' $app.HasExited
exit $bad`
try {
  execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms\n${script}`], { stdio: 'inherit' })
} catch { process.exit(1) }
