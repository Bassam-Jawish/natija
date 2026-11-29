# License keys: who makes them, where, and why

Answers to: *Who generates the license keys, and where? How do they benefit from them?* For the
technical details, see [licensing](../licensing.md).

## Who makes the keys, and where

- **Only you, the seller of Natija**, make keys.
- **Only on your own PC**: the one that holds the secret signing file
  `C:\Users\Bassam\.natija\license-signing-key.pem` (created by `pnpm license:keygen`).
- **Never at the lab.** A lab's server holds only the public half of the key pair: it can
  **check** a key, but it can never **make** one.

## How to make a key

In the Natija folder on your PC:

```powershell
pnpm license:issue --lab alshifa --years 1
```

Other periods:

| You sell | Command |
| --- | --- |
| 1 year | `pnpm license:issue --lab alshifa --years 1` |
| 6 months | `pnpm license:issue --lab alshifa --months 6` |
| Until a date | `pnpm license:issue --lab alshifa --until 2027-12-31` |
| Starting later (renewal) | `pnpm license:issue --lab alshifa --years 1 --starts 2027-12-01` |
| Bought forever | `pnpm license:issue --lab alshifa --perpetual` |

- `--lab` is the **lab code**: the code chosen when Natija was set up at that lab (the code staff
  type when signing in). The key works only for that code.
- It prints one line starting with `NTJ1.`: that is the key.
- Every key you make is also written to `C:\Users\Bassam\.natija\issued-licenses.csv`: your
  record of who bought what, and until when.
- To see what is inside any key: `pnpm license:inspect NTJ1.xxxx.yyyy`.

## How a lab gets and uses a key

1. The lab pays you (cash or transfer). Payment stays outside the app.
2. You run the command with their lab code and the period they paid for.
3. You send the key by WhatsApp or e-mail.
4. The owner opens **Settings → License**, pastes the key and presses **Activate**. Natija shows
   what the key covers before activating. No internet is needed.

What the lab sees afterwards:

| Situation | What staff see |
| --- | --- |
| New installation, no key yet | 14-day free trial, with a banner |
| Key active | Normal work; the sidebar shows the days left (or "Perpetual license") |
| Last 14 days | A yellow banner on every page; managers get an **Enter key** button |
| Period ended | A lock screen until the owner pastes a new key; data is kept; patients can still open their reports |
| Computer date set back | Locked until the date is corrected |

A renewal can be entered before the current period ends: it starts the day after.

## What each side gets from it

**You (the seller):**

- You are paid for each period, and a lab cannot keep working past it without paying.
- A key cannot be shared with another lab: it only works for its own lab code.
- It works offline, so it suits labs with no reliable internet.
- You can sell different plans: monthly, yearly, or "bought forever" (perpetual) at a higher price.

**The lab:**

- No hosting fees and no internet needed.
- The data stays on the lab's own PC.
- The subscription status and end date are always visible, with a warning before the end.

## Protect the signing file

Copy `C:\Users\Bassam\.natija\license-signing-key.pem` to **two USB sticks** kept in safe places.

- **If it is lost**: keys already issued keep working, but you cannot make new ones.
- **If someone copies it**: they can make free keys for any lab. You would then have to make a new
  pair (`pnpm license:keygen --force`) and update Natija at every lab.
- Never put it in the repository, and never send it to anyone.

## What the protection does not do

It stops normal use past the paid period and sharing keys between labs. It is not unbreakable:
the lab runs Natija on its own PC, so a programmer could change the code to skip the check. Keep
a written contract with each lab as well.
