# Network basics for the lab server

Answers to: *Should the server be on cable, Wi-Fi or both? Is a router necessary? What are a
router and a switch? How do I add DHCP?* For the full set-up, see [lab server](../lab-server.md).

## Cable, Wi-Fi, or both?

The server can technically use either, or both at once. **Use cable.**

- **Wi-Fi devices still reach a server on cable.** The router joins its Wi-Fi and its cable ports
  into one network, so a tablet on Wi-Fi talks to a server on cable without any problem.
- **Both connected = two addresses.** If the server is on cable *and* Wi-Fi, it gets two
  addresses (for example `192.168.1.110` on cable and `192.168.1.111` on Wi-Fi). Natija answers
  on both, but that only confuses staff. Turn Wi-Fi off on the server and give everyone the
  cable address.
- **Wi-Fi only if cable is impossible.** Wi-Fi drops more often, and when the server drops,
  nobody in the lab can work.
- **Watch out for a second router.** If the lab has a second router or Wi-Fi extender that
  makes its *own* network (for example `192.168.0.x` instead of `192.168.1.x`), devices on it
  cannot see the server. Extra Wi-Fi boxes must be set to **Access Point** mode so they join
  the main network.

| Device | Connect by |
| --- | --- |
| Lab server | Cable |
| Network analyzers (cobas pure, Mindray, Medonic…) | Cable |
| PCs at fixed desks | Cable if possible, Wi-Fi works |
| Laptops, tablets, phones | Wi-Fi (the lab's main Wi-Fi, not a guest network) |

## What is a router? What is a switch?

```
 Internet (not needed by Natija)
      │
  [ ROUTER ]  ← gives every device an address, makes the Wi-Fi, has about 4 cable ports
   │    │   ((Wi-Fi)) ── laptops, tablets, phones
   │    └── reception PC
   │
  [ SWITCH, 8 ports ]  ← only adds more cable ports, nothing else
   │      │        │        │
 server  cobas   Mindray  Sysmex
```

- **Router**: usually the box from the internet company. It does three jobs:
  1. hands out addresses to every device automatically (this is called **DHCP**);
  2. makes the Wi-Fi;
  3. connects the lab to the internet.
- **Switch**: a simple box of extra cable ports (8, 16 or 24; about $15–30). It does not give
  addresses, has no Wi-Fi and no internet. You need one when the router's 4 cable ports are not
  enough for the server, the analyzers and the PCs.
- **Address** (IP address): like a phone number inside the lab, for example `192.168.1.110`.

## Is a router necessary?

In practice, **yes**. Natija does not need the internet, but something must hand out addresses
and make the Wi-Fi, and the router does both. The lab almost certainly has one already (Auto
Medical at `192.168.1.100` is on a router-made network).

- Natija keeps working when the **internet** is down, as long as the router has **power**.
- Put the **router and the switch on the UPS** too. If only the server has power, nobody can
  reach it.

## How to "add DHCP" (a DHCP reservation)

You do not add DHCP: it is already on in every router. What you add is a **reservation**, so
the router always gives the server the same address. Without it, the address can change after
a power cut and every bookmark in the lab stops working.

**1. On the server, find its MAC address and current address.**

```powershell
ipconfig /all
```

Under "Ethernet adapter" (the cable one), note the **Physical Address** (the MAC, for example
`3C-52-82-1A-2B-3C`) and the **IPv4 Address** (for example `192.168.1.110`). The same in a
shorter list:

```powershell
Get-NetAdapter | Select-Object Name, InterfaceDescription, MacAddress, Status
```

**2. Open the router's page** in a browser: usually `http://192.168.1.1` (sometimes
`http://192.168.0.1`). The username and password are on a sticker under the router.

**3. Find the reservation page.** Its name depends on the brand:

| Router | Where |
| --- | --- |
| TP-Link (new menus) | Advanced → Network → DHCP Server → Address Reservation |
| TP-Link (old menus) | DHCP → Address Reservation |
| D-Link | Setup → Network Settings → DHCP Reservation |
| Huawei / ZTE (ISP routers) | LAN → DHCP Server → Static IP (or "IP & MAC Binding") |
| Others | Look for "Address Reservation", "Static Lease", "DHCP Binding" or "IP & MAC Binding" |

**4. Add the reservation**: the server's MAC and the address you want, then save. Restart the
server PC (or run `ipconfig /release` then `ipconfig /renew`).

**Which address?** Any address **no other device uses**. In the pilot lab, `192.168.1.100`
belongs to the Auto Medical server, so give Natija's server another one, for example
`192.168.1.110`. Two devices on one address break both.

**Do the same for every network analyzer**, so its address never changes either (or set a fixed
address on the analyzer itself, usually done by the vendor engineer).

**Alternative**: a fixed address set in Windows (Settings → Network → Ethernet → IP assignment
→ Manual). It works, but you must pick an address outside the range the router hands out, or two
devices can end up with the same address. The reservation in the router is safer.
