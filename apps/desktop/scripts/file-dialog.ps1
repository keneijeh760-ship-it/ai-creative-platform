# Fills in a Windows file dialog of one process with window messages, without taking the keyboard or the mouse.
param([Parameter(Mandatory)][int]$ProcessId, [Parameter(Mandatory)][string]$Path, [int]$TimeoutSeconds = 60)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class FileDialog {
  delegate bool Each(IntPtr window, IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, Each each, IntPtr data);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr window);
  [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr window);
  [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr window);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int size);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr window, uint message, IntPtr w, string l);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);
  static string ClassOf(IntPtr window) { var name = new StringBuilder(64); GetClassName(window, name, 64); return name.ToString(); }
  public static bool Fill(uint process, string path) {
    IntPtr dialog = IntPtr.Zero;
    EnumWindows((window, data) => {
      uint owner; GetWindowThreadProcessId(window, out owner);
      if (owner == process && IsWindowVisible(window) && ClassOf(window) == "#32770") dialog = window;
      return true;
    }, IntPtr.Zero);
    if (dialog == IntPtr.Zero) return false;
    // The name box is inside control 1148 when opening a file and is control 1001 when saving one. Button 1 confirms.
    IntPtr edit = IntPtr.Zero, button = IntPtr.Zero;
    EnumChildWindows(dialog, (child, data) => {
      string kind = ClassOf(child); int id = GetDlgCtrlID(child);
      if (kind == "Button" && id == 1 && GetParent(child) == dialog) button = child;
      if (kind == "Edit" && IsWindowVisible(child) && (id == 1001 || id == 1148 || GetDlgCtrlID(GetParent(child)) == 1148)) edit = child;
      return true;
    }, IntPtr.Zero);
    if (edit == IntPtr.Zero || button == IntPtr.Zero) return false;
    SendMessage(edit, 0x000C, IntPtr.Zero, path); // WM_SETTEXT
    System.Threading.Thread.Sleep(400);
    PostMessage(button, 0x00F5, IntPtr.Zero, IntPtr.Zero); // BM_CLICK
    // A dialog that is still filling itself can ignore the click. Then the caller tries again.
    for (int i = 0; i < 25 && IsWindow(dialog); i++) System.Threading.Thread.Sleep(200);
    return !IsWindow(dialog);
  }
}
'@
$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
while ((Get-Date) -lt $deadline) {
  # The dialog fills itself for a moment after it appears.
  Start-Sleep -Milliseconds 1500
  if ([FileDialog]::Fill($ProcessId, $Path)) { exit 0 }
}
Write-Error 'No file dialog appeared.'
exit 1
