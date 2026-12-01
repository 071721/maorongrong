<#!
  毛茸茸 · 任务完成提醒（置顶卡片）
  为什么不用系统 toast / 托盘气泡：本机系统通知链路不稳（豆包自己的通知也不响），
  自绘一个 TopMost 小卡片最可靠：不依赖 AUMID 注册、不进通知中心、不受专注助手影响。
  用法：
    powershell -NoProfile -STA -ExecutionPolicy Bypass -File tools\notify.ps1 -Title "毛茸茸 · 任务完成" -Text "v0.4.4 已发版"
  注意：文件必须以 UTF-8 BOM 保存，Windows PowerShell 5.1 才会正确解析中文。
#>
param(
  [string]$Title  = '毛茸茸 · 任务完成',
  [string]$Text   = '这一轮跑完了。',
  [string]$TextFile = '',
  [int]$Seconds   = 9,
  [string]$Accent = '#E8892B'
)

if ($TextFile -and (Test-Path -LiteralPath $TextFile)) {
  $raw  = [System.IO.File]::ReadAllText($TextFile, [System.Text.Encoding]::UTF8)
  $parts = $raw -split "`r?`n", 2
  if ($parts.Count -ge 2 -and $parts[0].Trim()) { $Title = $parts[0].Trim() }
  if ($parts.Count -ge 2 -and $parts[1].Trim()) { $Text  = $parts[1].Trim() }
}
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$W = 380
$H = 128

$form = New-Object System.Windows.Forms.Form
$form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None
$form.StartPosition   = [System.Windows.Forms.FormStartPosition]::Manual
$form.ShowInTaskbar   = $false
$form.TopMost         = $true
$form.BackColor       = [System.Drawing.Color]::FromArgb(250, 250, 250)
$form.ClientSize      = New-Object System.Drawing.Size($W, $H)

$wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$form.Left = $wa.Right - $W - 22
$form.Top  = $wa.Bottom - $H - 22

$bar = New-Object System.Windows.Forms.Panel
$bar.BackColor = [System.Drawing.ColorTranslator]::FromHtml($Accent)
$bar.Location  = New-Object System.Drawing.Point(0, 0)
$bar.Size      = New-Object System.Drawing.Size(5, $H)
$form.Controls.Add($bar)

$lblTitle = New-Object System.Windows.Forms.Label
$lblTitle.Text      = $Title
$lblTitle.Font      = New-Object System.Drawing.Font('Microsoft YaHei UI', 11, [System.Drawing.FontStyle]::Bold)
$lblTitle.ForeColor = [System.Drawing.Color]::FromArgb(27, 27, 31)
$lblTitle.AutoSize  = $false
$lblTitle.Location  = New-Object System.Drawing.Point(20, 16)
$lblTitle.Size      = New-Object System.Drawing.Size(($W - 36), 26)
$form.Controls.Add($lblTitle)

$lblText = New-Object System.Windows.Forms.Label
$lblText.Text      = $Text
$lblText.Font      = New-Object System.Drawing.Font('Microsoft YaHei UI', 10)
$lblText.ForeColor = [System.Drawing.Color]::FromArgb(80, 80, 88)
$lblText.AutoSize  = $false
$lblText.Location  = New-Object System.Drawing.Point(20, 46)
$lblText.Size      = New-Object System.Drawing.Size(($W - 36), ($H - 58))
$form.Controls.Add($lblText)

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = [Math]::Max(1, $Seconds) * 1000
$timer.add_Tick({ $timer.Stop(); $form.Close() })

$form.add_Shown({
  $form.Activate()
  [System.Media.SystemSounds]::Asterisk.Play()
  $form.TopMost = $true
  $timer.Start()
})

[System.Windows.Forms.Application]::Run($form)
Write-Output "shown: $Title"
