# The demo version and the real version

Answer to: *Do you make a demo version and a real version?*

Yes. Both come from **the same code**, so every feature added to Natija appears in both. What
differs is how it runs:

| | Demo version | Real version (lab server) |
| --- | --- | --- |
| Start it with | `pnpm dev` on your PC, or `pnpm build:offline` → one file `natija-demo.html` you can send or copy to a USB stick | `pnpm lab-server` on the lab's PC |
| Where the data lives | Inside the browser of whoever opens it | In a real database (PostgreSQL) on the lab's PC |
| Data | Three fictional labs with a month of fictional work | Starts empty: the starter list of tests, normal ranges (the reference guide's values), antibiotics, bacteria and specimens, plus the owner's account |
| Signing in | Any name and any password | Real accounts with real passwords |
| Shared between devices | No: each browser has its own copy | Yes: every device in the lab sees the same data |
| License | Shows every state (perpetual, ending soon, ended) and has buttons that make demo keys | Accepts only keys made by your `pnpm license:issue` |
| Analyzers | Simulated traffic only | Real analyzers through the Lab Agent |
| Use it for | Showing Natija to labs, training, trying new features | Daily work in a lab |

## The three demo labs

| Lab code | Shows |
| --- | --- |
| `yasmin` | The full workflow, all eight simulated analyzers, a **perpetual** license |
| `orontes` | A subscription that **ends in 9 days** (warning banner) |
| `citadel` | A subscription that **ended** (lock screen: make a demo key and activate it) |

**Reset demo data** in the user menu starts the demo over.

## A third way, for development only

`pnpm dev:full` runs the real server and database on your own PC, filled with the three demo
labs. Use it to test changes against the real server before taking them to a lab. Labs never
use it.

## Why the demo cannot unlock a real lab

The demo trusts an extra, public "demo key" so it can make keys on the spot. A real lab server
never trusts that demo key: it accepts only keys signed with your private signing file.
