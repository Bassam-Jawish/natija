# Licensing: subscription and perpetual keys

Natija runs on each lab's own server, with no internet. The subscription is enforced with
**offline license keys**: a key says which lab it is for and which days it covers, and carries a
digital signature (Ed25519) that only you, the vendor, can make. Every Natija server holds the
matching public key and checks keys by itself.

## How a lab experiences it

| Situation | What staff see |
| --- | --- |
| New installation, no key yet | **14-day free trial**. A banner shows the days left. |
| Key active | Normal work. The sidebar shows "N days left" (or "Perpetual license"). **Settings → License** shows the plan, period, license number and history. |
| Last 14 days of a subscription | A yellow banner on every page: "The subscription ends in N days". Managers get an **Enter key** button. |
| Subscription ended (or trial over) | Work stops: a lock screen replaces the workspace. The owner or manager pastes a new key and work continues at once. Other staff are told to call the owner. Patients can still open their released reports. Nothing is deleted. |
| Server clock set back before a date Natija already saw | Locked with "This computer's date is wrong" until the clock is fixed (stops stretching a subscription by changing the date). |
| **Perpetual** license (system bought once) | Never ends, never warns. |

A renewal can be entered before the current period ends: it starts the day after and the
warning disappears. Keys can't be moved between labs: each is bound to the lab code.

## Issuing keys (vendor, on your PC only)

One time: `pnpm license:keygen`. It creates your **signing key** in
`%USERPROFILE%\.natija\license-signing-key.pem` and writes the public half into
`packages/domain/src/license-key.ts`. Back the signing key up on a USB stick kept somewhere safe:
whoever holds it can make keys for any lab; without it you can't make new keys. Never put it in
the repository or send it to anyone. Making a new one (`--force`) invalidates every key already
issued.

Each sale or renewal:

```bash
pnpm license:issue --lab alshifa --years 1 --name "Al-Shifa Medical Lab"
pnpm license:issue --lab alshifa --months 6 --starts 2027-01-01
pnpm license:issue --lab alshifa --until 2027-12-31
pnpm license:issue --lab alshifa --perpetual
pnpm license:inspect NTJ1.xxxx.yyyy        # what a key contains, and is it ours
```

`--lab` is the lab code the lab signs in with. Periods include both the first and last day.
The tool prints the key (one line starting with `NTJ1.`) and records it in
`%USERPROFILE%\.natija\issued-licenses.csv`, your sales ledger. Send the key by WhatsApp or
e-mail; the lab pastes it in **Settings → License** (spaces and line breaks added by WhatsApp
are ignored).

Payment stays outside the app (cash, transfer): you issue the key once paid.

## What the protection does and doesn't do

It stops ordinary use past the paid period and casual sharing of keys between labs. It is not
DRM: the lab runs the code on its own computer, so a determined programmer could patch the check
out. Keep the contract terms in writing as well.

## The demo

The in-browser demo trusts a second, public demo key so it can show every state: Yasmin has a
perpetual license, Orontes ends in 9 days, Citadel ended 4 days ago (locked). The license page
has buttons that make demo keys. A real lab server never trusts the demo key.

## Where the code is

| Part | Files |
| --- | --- |
| Key format, dates, status rules | `packages/domain/src/license.ts` (tests in `license.test.ts`) |
| Public key | `packages/domain/src/license-key.ts` (written by `pnpm license:keygen`) |
| Vendor tool | `scripts/license.ts` |
| Server: status, activation, request gate (402) | `apps/api/src/modules/license/`, `apps/api/src/server.ts` |
| Stored keys | table `lab_licenses`; latest day seen in `labs.license_seen_on` |
| Screens | `apps/web/src/features/license/` (page, banner, lock screen, sidebar chip) |
