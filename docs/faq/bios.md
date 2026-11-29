# The BIOS and the "power on after a power cut" setting

Answer to: *What is the server BIOS?*

## What it is

The **BIOS** (on newer PCs called **UEFI**) is a small setup program built into the PC's
motherboard. It runs before Windows starts and controls hardware settings: which disk to start
from, the PC's clock, and how the PC behaves with power.

## The one setting the lab server needs

**"Restore on AC Power Loss" → Power On.**

Normally, when the electricity is cut and comes back, a PC stays off until someone presses the
power button. With this setting, the PC **switches itself on** as soon as the power returns.
Together with Natija's auto-start (`infra/lab-server/install-windows.ps1`), the lab server comes
back by itself after every power cut, with nobody touching it.

With a UPS, short cuts never reach the PC. The setting matters during long cuts, when the UPS
battery runs out.

## How to change it

1. Restart the PC and, as soon as it switches on, press the BIOS key several times:

   | Brand | Key |
   | --- | --- |
   | Most desktops, ASUS, MSI, Gigabyte | **Delete** (sometimes F2) |
   | Dell | **F2** |
   | HP | **F10** (or Esc, then F10) |
   | Lenovo | **F1** or F2 |

2. Find the setting. The name and place depend on the maker:
   - "Restore on AC Power Loss" (Power, or Advanced → APM Configuration on ASUS)
   - "AC Power Recovery" (Dell)
   - "After Power Failure" / "AC Back" / "Power On after Power Fail"
3. Set it to **Power On** (or "Last State" if Power On does not exist).
4. Save and exit, usually with **F10**.

If you cannot find it, ask the shop or search for the motherboard's model with "restore on AC
power loss".

## Laptops

Most laptops do not have this setting: after their battery runs empty, someone must press the
power button. That is one reason a desktop makes a better server
(see [laptop as the server](laptop-server.md)).

## The clock battery

The BIOS also keeps the date and time, powered by a small coin battery (CR2032) on the
motherboard. If the PC's **date resets** (for example to 2010) after a power cut, that battery
is dead: replace it. This matters for Natija: when the computer's date goes backwards, the
license check stops work with "This computer's date is wrong" until the date is corrected.
