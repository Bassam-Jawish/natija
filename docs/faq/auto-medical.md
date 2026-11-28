# Natija next to Auto Medical

Answers to: *How do I find all the devices connected to the Auto Medical server? Can I run my
server on another device, and will the Auto Medical network be affected?*

In the pilot lab, the Auto Medical server is the PC at **`192.168.1.100`** (Auto Medical opens at
`http://192.168.1.100/AutoMedical`, served by IIS).

## 1. Finding the devices connected to Auto Medical

Everything below only **reads** information: it changes nothing. Run the first three in
PowerShell on the Auto Medical server itself.

**A. Who is connected to the server right now**

```powershell
Get-NetTCPConnection -State Established | Select-Object LocalPort, RemoteAddress, RemotePort, @{n='Program';e={(Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).ProcessName}} | Sort-Object LocalPort | Format-Table -AutoSize
```

Each line is one device talking to the server:

- **Port 80** connections are reception PCs and laptops using Auto Medical in a browser (IIS).
- **Other ports** are network analyzers (cobas pure, Mindray, Medonic…). The **Program** column
  shows which part of Auto Medical receives each one.

**B. Which ports the server listens on** (usually one per network analyzer)

```powershell
Get-NetTCPConnection -State Listen | Select-Object LocalPort, @{n='Program';e={(Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).ProcessName}} | Sort-Object LocalPort -Unique | Format-Table -AutoSize
```

**C. Serial (cable) analyzers** such as the cobas e 411, Sysmex CA-660 and Medica

```powershell
Get-PnpDevice -Class Ports -PresentOnly | Select-Object FriendlyName, Status
```

Each "COM" port in the list is one serial analyzer (often through a USB-to-serial adapter).
Follow the cable to see which analyzer is on which port.

**D. Every device on the network** (from any PC; takes about a minute)

```powershell
1..254 | ForEach-Object { ping.exe -n 1 -w 150 "192.168.1.$_" | Out-Null }; Get-NetNeighbor -AddressFamily IPv4 | Where-Object { $_.IPAddress -like '192.168.1.*' -and $_.State -ne 'Unreachable' } | Sort-Object { [version]$_.IPAddress } | Format-Table IPAddress, LinkLayerAddress, State -AutoSize
```

The first 6 characters of each MAC address (**LinkLayerAddress**) identify the manufacturer
(Roche, Sysmex, Mindray…). Any online "MAC address lookup" site will name it.

**Two easier checks:**

- **The router's page** (`http://192.168.1.1`): its "DHCP Clients" or "Attached Devices" list
  shows every device with its name and address.
- **Each analyzer's LIS / Host screen** shows exactly where it sends its results: an IP address
  and port, or a serial link. For example, cobas pure: Utility → Host Settings → Communication.

**Write it down** in one table. It becomes the connection plan for Natija:

| Analyzer | Network or serial | Its IP address | Sends to (IP : port) or COM port | Auto Medical program |
| --- | --- | --- | --- | --- |
| cobas pure | | | | |
| cobas e 411 | | | | |
| Sysmex XN-350 | | | | |
| Sysmex CA-660 | | | | |
| ichroma III | | | | |
| Medonic M32 | | | | |
| Mindray CL-2600i | | | | |
| Mindray BS-430 | | | | |
| Medica EasyBloodGas | | | | |

## 2. Running Natija on another PC

**Yes, Natija can run on any Windows desktop PC on the same network** (8 GB RAM, SSD). To the
network it is just one more computer:

- It does not change the router and does not hand out addresses.
- It uses almost no network traffic.
- Staff keep two bookmarks and use both systems side by side: Auto Medical at
  `http://192.168.1.100/AutoMedical`, Natija at its own address (for example
  `http://192.168.1.110`).

## 3. The three things that can disturb Auto Medical, and how to avoid them

1. **The same address.** Auto Medical's server uses `192.168.1.100`. Give Natija's PC a
   different address with a DHCP reservation (see [network](network.md)), for example
   `192.168.1.110`. Two computers on one address break both.
2. **The analyzers.** Each analyzer sends its results to **one** place. If you point an analyzer
   at Natija, Auto Medical stops receiving that analyzer's results. So:
   - move analyzers to Natija **one at a time**, and only after the bench test;
   - or, after closing time, point one analyzer at Natija, re-send that day's results, compare
     them, and point it back to Auto Medical the next morning.
3. **The same PC.** Do not install Natija on the Auto Medical server. Its port 80 is already
   taken (Natija would fall back to port 4310), and the two systems would share the PC's memory,
   so a problem in one could slow the other.

**Never install anything on an analyzer's own built-in PC** (for example the Sysmex XN-350's
computer or the cobas pure control unit). That breaks the vendor's warranty and validation.

### A possible future option (not built yet)

A "pass-through" mode in Natija's Lab Agent: the agent would sit between an analyzer and Auto
Medical, pass everything through to Auto Medical unchanged, and copy each result into Natija at
the same time. Both systems would get real results in parallel, and Auto Medical would see no
difference.

## See also

- [Analyzer integration](../analyzers.md): connecting, testing and going live, device by device.
- [Lab server](../lab-server.md): installing Natija's server.
