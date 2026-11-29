<#
.SYNOPSIS
  Sets up this Windows PC as the Natija lab server: starts Natija automatically, opens the
  firewall for the lab network, stops the PC from sleeping, and puts a shortcut on the desktop.

.DESCRIPTION
  Run once, from an administrator PowerShell, in the Natija folder:
      powershell -ExecutionPolicy Bypass -File infra\lab-server\install-windows.ps1
  Then run "pnpm lab-server" once by hand to create the lab (it asks a few questions).

  Natija is started for the Windows user named below, not as administrator (PostgreSQL refuses
  to run with administrator rights). Default: at that user's sign-in. With -AtStartup it starts
  when the PC boots, before anyone signs in (Windows asks for that user's password once).

.PARAMETER User
  Windows account that runs Natija (default: the current user). Use a normal (non-admin) account.
.PARAMETER AtStartup
  Start at boot instead of at sign-in (recommended for a dedicated server PC).
.PARAMETER AgentPorts
  Extra inbound TCP ports for analyzers that connect to a Lab Agent on this PC, e.g. "5100-5110".
#>
param(
  [string]$User = $env:USERNAME,
  [switch]$AtStartup,
  [string]$AgentPorts = ''
)

$ErrorActionPreference = 'Stop'
$Repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$TaskName = 'Natija Lab Server'

function Say($text) { Write-Host "  $text" }

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
  Write-Host 'Please run this from an administrator PowerShell (right-click PowerShell, Run as administrator).' -ForegroundColor Yellow
  exit 1
}

Write-Host "`nNatija lab server setup ($Repo)`n" -ForegroundColor Cyan

# 1. Firewall: let the lab's PCs, laptops and tablets reach Natija (private/domain networks only).
$ports = @('80', '4310')
if ($AgentPorts) { $ports += $AgentPorts }
Get-NetFirewallRule -DisplayName $TaskName -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName $TaskName -Direction Inbound -Action Allow -Protocol TCP -LocalPort $ports -Profile Private, Domain | Out-Null
Say "Firewall: inbound TCP $($ports -join ', ') allowed on private networks."

# 2. The lab network must be "Private", or Windows blocks the devices.
$public = Get-NetConnectionProfile | Where-Object NetworkCategory -eq 'Public'
foreach ($p in $public) {
  Set-NetConnectionProfile -InterfaceIndex $p.InterfaceIndex -NetworkCategory Private
  Say "Network '$($p.Name)' set to Private."
}

# 3. Never sleep or hibernate on mains power (the screen may still turn off). On a laptop,
#    closing the lid on mains power does nothing, so the server keeps running.
powercfg /change standby-timeout-ac 0 | Out-Null
powercfg /change hibernate-timeout-ac 0 | Out-Null
powercfg /setacvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION 0 | Out-Null
powercfg /setactive SCHEME_CURRENT | Out-Null
Say 'Power: no sleep or hibernate on mains power; closing a laptop lid keeps it running.'

# 4. Start Natija automatically, restarted if it ever stops.
$log = Join-Path $Repo '.data\lab-server.log'
New-Item -ItemType Directory -Force (Join-Path $Repo '.data') | Out-Null
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c pnpm lab-server >> `"$log`" 2>&1" -WorkingDirectory $Repo
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)
Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
if ($AtStartup) {
  $trigger = New-ScheduledTaskTrigger -AtStartup
  $cred = Get-Credential -UserName $User -Message "Windows password of '$User' (Natija runs as this user at boot)"
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -User $cred.UserName -Password $cred.GetNetworkCredential().Password -RunLevel Limited | Out-Null
  Say "Auto-start: when the PC boots, as '$User'."
} else {
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User $User
  $principal = New-ScheduledTaskPrincipal -UserId $User -LogonType Interactive -RunLevel Limited
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal | Out-Null
  Say "Auto-start: when '$User' signs in to Windows (turn on automatic sign-in for that user on a dedicated PC)."
}

# 5. Desktop shortcut for everyone on this PC.
$shortcut = Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'Natija.url'
Set-Content -Path $shortcut -Value "[InternetShortcut]`r`nURL=http://localhost/`r`n" -Encoding ASCII
Say "Shortcut: $shortcut"

# 6. Where the other devices connect.
$ips = Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -match '^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)' }
Write-Host "`nDone. Next:" -ForegroundColor Green
Say '1. Run "pnpm lab-server" once in this folder to create the lab (it asks a few questions).'
Say '2. In the router, reserve a fixed address for this PC (DHCP reservation), e.g. 192.168.1.100.'
Say '3. In the BIOS, set "Restore on AC power loss" to "Power On", so the server starts after a power cut.'
Say '4. On every other device, open one of these addresses and bookmark it:'
foreach ($ip in $ips) { Say "     http://$($ip.IPAddress)   ($($ip.InterfaceAlias))" }
Write-Host ''
