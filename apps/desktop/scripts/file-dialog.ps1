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
  public static string Seen = "no file dialog appeared";
  public static bool Fill(uint process, string path) {
    var dialogs = new List<IntPtr>();
    EnumWindows((window, data) => {
      uint owner; GetWindowThreadProcessId(window, out owner);
      if (owner == process && IsWindowVisible(window) && ClassOf(window) == "#32770") dialogs.Add(window);
      return true;
    }, IntPtr.Zero);
    // The name box is inside control 1148 when opening a file and is control 1001 when saving one. Button 1 confirms.
    IntPtr dialog = IntPtr.Zero, edit = IntPtr.Zero, button = IntPtr.Zero;
    var messages = new List<IntPtr>();
    foreach (var candidate in dialogs) {
      IntPtr foundEdit = IntPtr.Zero, foundButton = IntPtr.Zero;
      EnumChildWindows(candidate, (child, data) => {
        string kind = ClassOf(child); int id = GetDlgCtrlID(child);
        if (kind == "Button" && id == 1 && GetParent(child) == candidate) foundButton = child;
        if (kind == "Edit" && IsWindowVisible(child) && (id == 1001 || id == 1148 || GetDlgCtrlID(GetParent(child)) == 1148)) foundEdit = child;
        return true;
      }, IntPtr.Zero);
      if (foundEdit != IntPtr.Zero && foundButton != IntPtr.Zero) { dialog = candidate; edit = foundEdit; button = foundButton; }
      else messages.Add(candidate);
    }
    if (dialogs.Count > 0) Seen = dialogs.Count + " dialog(s), " + messages.Count + " without a name box";
    if (dialog == IntPtr.Zero) return false;
    // A click that came too early can leave a message such as "file not found" on top of the dialog. It blocks every later try.
    if (messages.Count > 0) { foreach (var message in messages) PostMessage(message, 0x0010, IntPtr.Zero, IntPtr.Zero); return false; } // WM_CLOSE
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
Write-Error "The file dialog could not be filled in: $([FileDialog]::Seen)."
exit 1
