# Lab server: Natija on the lab's own PC

Each lab runs Natija on one PC of its own, the **lab server**. The data stays in the lab, nothing
needs the internet, and nobody pays for hosting. Every other device in the lab (reception PCs,
laptops, tablets, phones) opens Natija in an ordinary browser at the server's address, for
example `http://192.168.1.100`, the same way the lab already opens Auto Medical today.

```
                 ┌──────────────── lab network (router / switch) ────────────────┐
                 │                                                               │
 Lab server PC ──┤ cable   http://192.168.1.100                                  │
 (Natija +       │                                                               │
  database)      ├── cable ── reception PC            (browser)                  │
                 ├── Wi-Fi ── manager's laptop         (browser)                  │
                 ├── Wi-Fi ── tablet at collection     (browser)                  │
                 ├── cable ── cobas pure, Mindray CL-2600i, BS-430, Medonic M32   │
                 └── RS-232 → Lab Agent PC ── cobas e 411, Sysmex, CA-660, Medica │
                                                                                  │
                 └───────────────────────────────────────────────────────────────┘
```

## What the lab needs

| Item | Recommendation | Why |
| --- | --- | --- |
| Server PC | Any desktop from the last 8 years: 8 GB RAM, SSD, Windows 10/11 | Natija and its database are light. An SSD makes the database safe and fast. |
| Network | The lab's existing router plus a small gigabit switch if ports run out | Every device must be on the **same** network. |
| Server connection | **Cable** (Ethernet) to the router or switch | Wi-Fi drops; the server must never drop. |
| Other devices | Cable or Wi-Fi, both work | A browser is all they need. |
| UPS | 600–1000 VA for the server PC, router and switch | Syrian power cuts: the UPS covers the switch to the generator and lets the server shut down cleanly. |
| Backup drive | A USB stick or second disk | A copy of the data outside the server PC. |

**Wired or wireless?** Both, chosen per device. The **server** and the **analyzers** go on cable
(they must always be reachable). PCs at fixed desks are better on cable. Laptops, tablets and
phones use Wi-Fi. Use the lab's main Wi-Fi: "guest" Wi-Fi networks are isolated on purpose and
cannot see the server.

## Installing the server (once, about 30 minutes)

1. Install **Node 24** and **pnpm** on the server PC, then copy the Natija folder to it (for example `C:\Natija`).
2. In that folder: `pnpm install`.
3. Open PowerShell **as administrator** in the folder and run
   `powershell -ExecutionPolicy Bypass -File infra\lab-server\install-windows.ps1 -AtStartup`.
   It opens the firewall for the lab network, makes the network "Private", stops the PC from
   sleeping, makes Natija start when the PC boots, and puts a **Natija** shortcut on the desktop.
4. Run `pnpm lab-server` once by hand. The first start asks for the lab code (what staff type
   when signing in), the lab's names, and the owner's account, then creates the lab with the
   starter catalog (the 551 tariff tests with the reference guide's normal values for men, women
   and pregnancy, antibiotics, bacteria, specimens) and the general public's price of 1000 SYP per
   unit, the tariff's approved unit price. From then on the
   PC starts Natija by itself.
5. In the **router**, reserve a fixed address for the server (DHCP reservation, by its MAC
   address), for example `192.168.1.110`. Pick an address no other device uses: in the pilot
   lab, `192.168.1.100` is the Auto Medical server. Without a reservation the address can change
   after a power cut and every bookmark breaks. Step by step: [network basics](faq/network.md).
6. In the server's **BIOS**, set "Restore on AC power loss" (or "AC back") to **Power On**, so
   the server switches itself back on when the power returns.
7. On every other device open `http://192.168.1.100` (or the address `pnpm lab-server` printed)
   and bookmark it. **Settings → Connect devices** shows the address and a QR code for phones.

Port: Natija uses port 80, so the address needs no `:port`. If another program already uses
port 80 (for example IIS running Auto Medical on the same PC during the changeover), Natija
uses port 4310 instead: `http://192.168.1.100:4310`. Settings live in `.data\lab-server.json`.

## When the server is off

The server is the lab's only copy of Natija. While it is off:

- **Nobody can open Natija** on any device. The browser shows "This site can't be reached".
  Patient data stays safely on the server's disk.
- **Analyzers keep working.** They store their results and resend them, or a Lab Agent on
  another PC queues them on disk and uploads them when the server is back. Nothing is lost.
- **Work typed but not saved yet is lost** (for example a half-filled reception form). Anything
  that showed "saved" is safe: the database writes every change to disk before it says so.

When the power or the server comes back, Natija starts by itself (BIOS setting plus auto-start)
in about a minute. People reload the page and carry on; analyzers resend what they kept.

### What the owner does each day

With the setup above: **nothing**. Natija starts when the PC starts, and the PC starts when the
power comes. In practice:

| When | What | Who |
| --- | --- | --- |
| Morning | Switch the server PC on, if it was off. Wait one minute. | First person in |
| During the day | Nothing. Keep the server PC on and plugged into the UPS. | |
| Before a planned power cut | Shut the server down from the Windows Start menu, never by the switch. | Anyone |
| Evening | Leave the server on (recommended; the nightly backup runs at 23:00). If you must turn it off, use Windows Shut down. | Last person out |
| Once a week | Check **Settings → License** and that a backup file from last night exists. Copy the newest backup to the USB stick. | Owner |

**Never** turn the server off by pulling the plug or the power strip while staff are working.
The database survives it, but anything being saved at that second can be lost.

## Backups

Natija backs up every night at 23:00 (and at start-up when the last backup is older than a day)
into `.data\backups`, keeping the last 30. To also copy each backup to a second disk or a USB
stick, set `"backupCopyDir": "E:\\NatijaBackup"` in `.data\lab-server.json`.

- Back up now: `pnpm lab-server --backup`, or `node scripts/backup.mjs --to E:\NatijaBackup`.
- Restore (stop Natija first): `node scripts/backup.mjs --restore .data\backups\natija-20261128-230000.json.gz`.
- Test a restore every few months on a spare PC. A backup that was never restored is a hope, not a backup.

A backup is a gzip file of every table's rows; the restore loads them back exactly, including
the audit log's hash chain.

## Updating Natija

Copy the new version over the folder (keep `.data`), then `pnpm install` and
`pnpm lab-server --build` once. Database changes apply themselves at start-up.

## Reaching Natija from outside the lab

Not needed for daily work. Patients' report links, the receipt's tracking QR and the QR "verify"
page point to the server's local address, so they open only inside the lab's network: a patient
waiting in the lab can scan the receipt on the lab's Wi-Fi and follow the tests. To let patients
follow their tests and open their reports from home, publish the server through a tunnel (for
example Cloudflare Tunnel) and set `"publicUrl": "https://…"` in `.data\lab-server.json`. Get a
security review first.

More answers (router and switch, BIOS, laptop as the server, running next to Auto Medical):
[questions and answers](faq/README.md).

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Other devices can't open Natija, the server can | Same network? Network profile "Private"? Firewall rule "Natija Lab Server" present? Guest Wi-Fi? |
| Worked yesterday, not today | The server's address changed: add the DHCP reservation in the router. |
| "This computer's date is wrong" | Fix the server's date and time (Windows Settings → Time & language); the license check refuses a clock set back. |
| Natija closed with "license ended" | Settings → License: paste the new key (owner or manager). |
| Slow | The server is on Wi-Fi, or the disk is full. Put it on cable; free space. |
