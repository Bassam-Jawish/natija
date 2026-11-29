# A laptop as the server

Answer to: *What if the laptop is the server?*

It works. A laptop has one real advantage in Syria: **its battery is a built-in UPS**. But it
brings risks a desktop does not:

| | Laptop | Desktop |
| --- | --- | --- |
| Power cut | The battery keeps Natija running ✅ | Needs a UPS |
| It leaves the lab | **The whole lab stops**, and all patient data leaves with it | Stays in place |
| Network | Often Wi-Fi only: add a USB-to-Ethernet adapter (about $10) and use cable | Has a cable port |
| Lid closed | It sleeps, and **Natija stops for everyone** (unless set as below) | No lid |
| Long cut, battery empty | Usually cannot switch itself back on: someone presses the button | The BIOS "Power On" setting does it ([BIOS](bios.md)) |
| Plugged in 24/7 | The battery wears and can swell: turn on the maker's battery-care mode | No battery |
| Theft | Easy to steal: Windows password, BitLocker, backups kept elsewhere | Harder to steal |

## If you use a laptop

1. **Keep it for Natija only.** It stays on the lab desk, never goes home, and is not used for
   browsing, games or USB sticks.
2. **Keep it plugged in**, on a hard surface with free air around it, so it does not overheat.
3. **Connect it by cable** through a USB-to-Ethernet adapter. Reserve the address of **that
   adapter's** MAC in the router (see [network](network.md)), and turn off the laptop's Wi-Fi.
   If it switches between Wi-Fi and cable, its address changes and every bookmark in the lab
   breaks.
4. **Closing the lid must not sleep it.** The installer
   (`infra/lab-server/install-windows.ps1`) sets this: on mains power, closing the lid does
   nothing. To set it by hand:

   ```powershell
   powercfg /setacvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION 0
   ```

   ```powershell
   powercfg /setactive SCHEME_CURRENT
   ```

5. **Limit the battery charge** to about 60–80% so it lasts. Names vary by brand:

   | Brand | Where |
   | --- | --- |
   | Lenovo | Lenovo Vantage → Battery → Conservation Mode |
   | ASUS | MyASUS → Battery Health Charging |
   | Dell | Dell Power Manager → Battery Settings → Primarily AC Use |
   | HP (business models) | BIOS → Adaptive Battery Optimizer |

6. **Copy a backup to a USB stick every day.** A laptop is easier to lose, drop or steal than a
   desktop (see [lab server, backups](../lab-server.md#backups)).

## Bottom line

A laptop is fine to start with, or for a small lab. For the long term, a cheap desktop (even a
used one with 8 GB RAM and an SSD) plus a small UPS is more reliable. The laptop can then stay
as the spare: if the desktop fails, restore the latest backup onto the laptop and the lab keeps
working.
