# Fills in a Windows file dialog of one process by accessibility calls, without taking the keyboard or the mouse.
param([Parameter(Mandatory)][int]$ProcessId, [Parameter(Mandatory)][string]$Path, [int]$TimeoutSeconds = 60)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$ui = [System.Windows.Automation.AutomationElement]
$tree = [System.Windows.Automation.TreeScope]
function New-Condition($property, $value) { New-Object System.Windows.Automation.PropertyCondition($property, $value) }
$ofProcess = New-Condition $ui::ProcessIdProperty $ProcessId
$isDialog = New-Condition $ui::ClassNameProperty '#32770'
$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
while ((Get-Date) -lt $deadline) {
  foreach ($window in $ui::RootElement.FindAll($tree::Children, $ofProcess)) {
    $dialog = if ($window.Current.ClassName -eq '#32770') { $window } else { $window.FindFirst($tree::Children, $isDialog) }
    if (-not $dialog) { continue }
    # 1148 is the name box when opening a file, 1001 when saving one. Button 1 confirms.
    $edit = $null
    foreach ($id in '1148', '1001') {
      foreach ($found in $dialog.FindAll($tree::Descendants, (New-Condition $ui::AutomationIdProperty $id))) {
        if ($found.Current.ControlType -eq [System.Windows.Automation.ControlType]::Edit) { $edit = $found }
        elseif (-not $edit) { $edit = $found.FindFirst($tree::Descendants, (New-Condition $ui::ControlTypeProperty ([System.Windows.Automation.ControlType]::Edit))) }
      }
      if ($edit) { break }
    }
    $button = $dialog.FindFirst($tree::Children, (New-Condition $ui::AutomationIdProperty '1'))
    if (-not $edit -or -not $button) { continue }
    $edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($Path)
    Start-Sleep -Milliseconds 400
    $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Write-Output 'done'
    exit 0
  }
  Start-Sleep -Milliseconds 400
}
Write-Error 'No file dialog appeared.'
exit 1
