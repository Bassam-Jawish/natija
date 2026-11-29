# Analyzer integration

> **Honesty statement.** Every analyzer integration in Natija is at readiness level **L0 (simulated)**: none has been tested against a real analyzer yet. The protocol code follows the research below, labelled **V** (vendor manual seen), **L** (credible secondary source: an LIS integrator's driver, real traces) or **U** (unknown). Natija must never present an analyzer as "integrated" until it reaches **L3** in that lab.

## Readiness levels

| Level | Name | Meaning | How an analyzer gets there |
| --- | --- | --- | --- |
| L0 | Simulated | Demo traffic only, from Natija's simulators | The default for every instrument |
| L1 | Built to spec | Implemented from the vendor's host-interface manual for that model and software version | Get the manual, check every field position used below, fix the dialect, add tests from the manual's examples |
| L2 | Bench-tested | Tested against a real analyzer, outside patient work | Run each message type (results, QC, query, download) and each fault (cable pulled, analyzer off, bad barcode) on site |
| L3 | In service | Validated by the lab and used for patient results | Parallel run against the current system, documented comparison, sign-off by the lab director |

The level is stored per instrument (`instruments.integration_level`), shown in the UI, and changing it is audited.

## The lab's analyzers (Damascus pilot, photographed 24/11/2026)

| Analyzer | Natija model | Protocol | Connection | Direction | Confidence |
| --- | --- | --- | --- | --- | --- |
| Roche **cobas pure** (c 303 / e 402 / ISE) | `cobas_pure` | HL7 **v2.5.1**, IHE LAW, MLLP, UTF-8 | Ethernet, analyzer is client or server (setting), default port 54000 | Bidirectional: query (QBP^Q11) + download (OML^O33) | **V** |
| Roche **cobas e 411** (disk) | `cobas_e411` | ASTM E1381 / E1394 ("Elecsys" protocol type) | **RS-232 only**, DB-9, 9600 8N1, max 15 m | Bidirectional: real-time query + batch | **V** |
| Sysmex **XN-350** (XN-L) | `sysmex_xn` | "XN-L series ASTM" (E1381-02 / E1394-97) | LAN, analyzer is **TCP client**; or RS-232C 9600 8N1 null modem | Bidirectional: host query | **L** (ports **V**) |
| Sysmex **CA-660** (CA-600 coagulation) | not built yet | Sysmex fixed-length text (CA1000/CA500 format) or ASTM | **RS-232 only**, needs CTS/DSR handshake wired | Results; order inquiry in Class B | **V** (ASTM layout **L**) |
| Boditech **ichroma III** | `ichroma3` | **No public specification.** One ichroma II trace suggests HL7 v2.6 OUL^R24 over MLLP | Unknown | Unknown | **U** |
| Boule **Medonic M32** | `boule_m32` | HL7 over LAN (manual); HL7 or XML over USB / USB-RS232 | LAN, port set by Boule service at install | **Results only** (export, "Send with Ack") | **V** (segments **U**) |
| Mindray **CL-2600i** | `mindray_cl2600i` | HL7 v2.3.1 over MLLP (or ASTM E1394-97) | LAN, analyzer is **TCP client** (connects to LIS IP:port) | Bidirectional: QRY^Q02 → QCK + DSR^Q03 | **L** |
| Mindray **BS-430** | `mindray_bs430` | HL7 v2.3.1 over MLLP (or ASTM) | LAN; integrators disagree on client vs server: check its LIS screen | Bidirectional | **L** |
| Medica **EasyBloodGas** | `medica_easystat` | Printout text (older units); H/P/O/R/L records (2015 LIS option) | RS-232 2400 8N1, Medica cable P/N 6537 | Results only | **V** (printout) / **L** |

"Natija model" is what you choose under **Analyzers → New instrument**. The Sysmex CA-660 is not
built yet: it needs its own text dialect (see below) and is the next one to add.

## Connecting, testing and going live

The same seven steps for every analyzer. Do them one analyzer at a time, starting with the
simplest (Medica or Medonic, results only), and keep Auto Medical running in parallel until L3.

### 1. Ask the distributor (before touching anything)

1. The **host / LIS interface manual for that model and software version** (Roche: "Host Interface Manual"; Sysmex: "XN-L series ASTM host interface specification"; Mindray: "Host Interface Manual"; Boule: HL7 export description; Boditech: "ichroma III LIS interface specification").
2. Is the LIS option licensed and switched on? Who configures the analyzer side (usually the vendor engineer)?
3. The test codes the analyzer sends (cobas: **host codes**, as on the Host Settings → Host Code screen; Mindray: channel numbers and test names; Sysmex: parameter names).

### 2. Cable

| Analyzer | Cable to |
| --- | --- |
| cobas pure, Mindray CL-2600i, Mindray BS-430, Medonic M32, Sysmex XN-350 (LAN) | Network cable into the lab switch. Give each a **fixed IP** (on the analyzer or by DHCP reservation). |
| cobas e 411, Sysmex CA-660, Medica | RS-232 cable into the **Lab Agent PC** (USB-to-serial adapter if the PC has no COM port), or into a serial device server (e.g. Moxa NPort) on the network. e 411: confirm null-modem vs straight in its manual. CA-660: the cable must carry CTS/DSR. Medica: its own cable P/N 6537. |
| ichroma III | Ask Boditech first: LAN or serial, and which format. |

### 3. Set up the analyzer side (with the vendor engineer)

- **cobas pure**: Utility → Host Settings (Administrator, Standby, host communication Off) → *Communication*: CU role **Client**, LIS IP = the Lab Agent PC (or lab server), port e.g. 54000; *Host Code*: one host code per test (already set on your unit: GLUC3 = 31, UREAL = 3, TRIGL = 10 …); *Test Selection Inquiry*: on (real-time query), timeout 18 s.
- **cobas e 411**: Utility → System → Host Communication Setting: 9600, 8N1, protocol **Elecsys**, real-time query on; Utility → Host Test Code: a code per test.
- **Sysmex XN-350**: Setting → Output Setting → Host Computer → TCP/IP: format **XN-L series ASTM**, host IP = Lab Agent PC, port e.g. 9101; Analysis Ordering → Realtime Host Order (needs a barcode scanner or typed sample numbers).
- **Sysmex CA-660**: Settings → I/O Setting → Host Computer: **Class B**, format **ASTM** (or CA1000), 9600, inquiry Auto.
- **Mindray CL-2600i / BS-430**: Setup → LIS (communication): TCP/IP, LIS IP and port, protocol HL7, Bidirectional, "Auto connect to LIS"; note each test's channel number.
- **Medonic M32**: Setup → Advanced Setup → Communication Setup → Export Target **HL7** (LAN) with "Send with Ack" (Boule service sets the port).
- **Medica EasyBloodGas**: nothing to set; it prints to the serial port.

### 4. Set up Natija

1. **Analyzers → New instrument**: model, code, connection (TCP server/client or serial), port.
2. **Analyzers → Lab Agents → New agent**, then on the Lab Agent PC: `pnpm agent enroll --server http://192.168.1.100 --code XXXX-XXXX` and `pnpm agent run` (see `apps/agent/README.md`). Analyzers that connect to the host (cobas pure as client, XN-L, Mindray) connect to the agent's port.
3. **Code mappings** on the instrument page: each analyzer code → the Natija test (and unit). Use exactly the codes from step 1 (cobas host codes, Mindray names or channel numbers).

### 5. First traffic (L1 → L2), outside patient work

1. Run a **control** or an old sample. On the instrument page, **Messages** shows the raw message, the parsed records and what happened to every value.
2. Fix every red line: unknown code → add a mapping; unknown sample → check the barcode; unit mismatch → set the mapping's unit and factor.
3. Test the **host query**: register a test order in Natija, put its tube on the analyzer, and check the analyzer receives the tests.
4. Test the faults: pull the cable mid-run, switch the analyzer off, scan a wrong barcode. Nothing may be lost or applied to the wrong patient.
5. Set the instrument's level to **L2**.

### 6. Parallel run (L2 → L3)

For one to two weeks, results flow into both Auto Medical and Natija. Each day, compare 20–30
samples per analyzer value by value (export from both). Record every difference and its cause.
When there are none left, the lab director signs off and the instrument goes to **L3**.

### 7. Go live

Stop sending that analyzer to the old system. Keep the old system read-only for history.
Watch the **Review queue** daily for the first week.

## How a result travels

```
Analyzer ──RS-232 / TCP──► Lab Agent (lab PC) ──HTTP on the lab network──► /api/v1/agent/messages ──► ingest ──► results engine
            link layer        journal on disk                                 (SHA-256 dedup)          │
            ACK/NAK           outbox + retries                                                          ├─► review queue (anything not applied)
            host queries ◄──  worklist cache ◄── GET /api/v1/agent/worklist                             └─► QC runs (control specimens)
```

1. **Link layer** (`packages/protocols`): ASTM E1381 frames with checksums and ENQ/ACK/NAK/EOT, HL7 over MLLP with acknowledgements, or raw text for printout analyzers.
2. **Journal before acknowledgement** (Lab Agent): every frame or message is written to SQLite before its ACK. If the write fails the frame is NAKed and the analyzer keeps the data.
3. **Upload** with the SHA-256 of the raw text as idempotency key; retries with backoff; everything stays queued while the server is off.
4. **Ingest**: duplicate check, parse with the model's dialect, find the tube by barcode, map codes, convert units, write through the results engine (flags, ranges, delta check, criticals, audit). Anything that can't be applied safely goes to the **review queue** (`unknown_sample`, `unknown_code`, `unit_mismatch`, `no_order_item`, `sample_rejected`, `result_locked`). Nothing is dropped silently.
5. **QC**: control specimens (ASTM action code `Q`, LAW `SPM-11 = Q`, Mindray `MSH-16 = 2`) become QC runs judged with the Westgard rules.

## Per-analyzer notes

Field references: ASTM `R.4` = field 4 of the R record; HL7 `OBX-5` = field 5 of OBX. Code: `packages/protocols/src/normalize.ts` (reading), `simulate.ts` (writing).

### Roche cobas pure — HL7 v2.5.1, IHE LAW (V)

Roche Host Interface Manual v2.1 (software 01-03 and later). `MSH-12` = 2.5.1, `MSH-18` = UNICODE UTF-8, MLLP framing. Results `OUL^R22` answered with `ACK^R22`; query `QBP^Q11` (`QPD-1` INIBAR first run / RRRBAR rerun, `QPD-3` sample ID, 22 asterisks on a read error) answered with `RSP^K11` then `OML^O33` (no work: `ORC-1` = DC, `SPM-11` = U). `SPM-2` = `<barcode>&BARCODE` (up to 22 characters); controls: `SPM-2` = `<control>&CONTROL`, `SPM-11` = Q. **The Host Code set per test replaces the ACN in `OBR-4`, `OBX-3` and in the orders**, so Natija maps the host codes. `OBX-8` H/L/N plus 99ROC alarms; `OBX-18` the module. Supplemental rows with `OBX-3.4` = `S_OTHER` (calibration ID, QC state…) are kept as comments, not results. A host trace can be printed on the analyzer (last 20 days).

### Roche cobas e 411 — ASTM (V)

Roche Host Interface Manual v2.2. RS-232C only (D-SUB9, left side), 9600 8N1 recommended, half duplex, 15 m maximum. Protocol type Elecsys (recommended) or cobas. `H.11` = `TSREQ^REAL` (query; never for controls), `TSDWN^REPLY` (our answer), `RSUPL^REAL` (results). `O.3` sample ID (QC: control name^lot; barcode error: `@<seq>`), `O.4` = seq^carrier^position^^sample type^container, `O.12` = Q for controls. `R.3` = `^^^code^dilution^…`; `R.4` value with `<`/`>`; qualitative results as `1|0|-1^COI`. Host test codes are mandatory for results to upload.

### Sysmex XN-350 (XN-L) — ASTM (L)

XN-L General Information (Sysmex) confirms RS-232C and LAN host ports. Field layout from integrators' drivers built on the Sysmex XN-L ASTM specification and real XN-350 traces: `H.5` like `XN-350^00-27^15735^^^^AW618382`; **`O.4` = rack^position^sample no^attribute** (sample number right-justified with spaces; attribute B = barcode); `O.12` = Q for QC; **`R.3` = `^^^^WBC^1`** (parameter, dilution); `R.4` may have leading spaces, `----` = error; IP messages (e.g. `Blasts/Abn_Lympho?`) arrive as extra R records (they reach review until mapped or ignored); histograms and scattergrams come as PNG file references. The XN-350 has no internal barcode reader: use a hand scanner for host queries.

### Sysmex CA-660 — not built yet (V, ASTM layout L)

CA-600 series instructions for use: RS-232C only; Settings → I/O Setting → Host Computer: 600–9600 baud, 7/8 bits, parity, Class A (one-way, factory) or **Class B** (ACK/NAK, needed for inquiry), format **CA1000 / CA500 / ASTM**. The analyzer only sends when CTS and DSR are asserted. CA1000 text: STX…ETX frames up to 255 bytes, record "D" result / "R" inquiry / "S" order, sample class U routine, E STAT, C QC; rack(4) position(2) sample ID(15) source; each result a 9-character block (3-digit code + 5-digit value without decimal point + flag), the code's last digit giving the kind (1 seconds, 2 % or concentration, 3 ratio, 4 INR: 041 PT seconds, 044 PT INR). To build: a CA1000 parser (preferred, fully described) or ASTM once its host specification is in hand.

### Boditech ichroma III — no specification (U)

Boditech publishes no LIS interface specification for the ichroma III (nor the ichroma II). The only public hint is an ichroma II trace in an integrator's simulator: HL7 v2.6 `OUL^R24` over MLLP. The demo uses an **invented** line format (`ICHROMA-DEMO|…`) so it can show the analyzer; it is not Boditech's format. Before going live: ask Boditech for the interface document, then capture real traffic (the Lab Agent journals every byte) and build the dialect. Results must keep the value, unit, qualitative text and COI (e.g. "Positive (+) 3.03 COI").

### Boule Medonic M32 — HL7 export (V; segments U)

Boule M32 user manual (software 2.3.7, covers M32B/M/C/S): 1 LAN port, USB ports. "The analyzer only communicates via a network using HL7 protocol, using a port that you specify"; Setup → Advanced Setup → Communication Setup → Export Target (HL7 over LAN, set up by Boule service; HL7 or XML over USB; USB-to-RS232 with Serial Setup), Auto Export with or without histograms, "Send with Ack" (1–5 tries, 1–30 s). Results only. Natija reads it as a generic HL7 `ORU^R01` (sample ID `OBR-3`, code `OBX-3.1`); the exact segments must be confirmed from captured traffic. 3-part parameters MID and GRA have no analytes in the starter catalog: add them if the lab reports them.

### Mindray CL-2600i — HL7 v2.3.1 (L)

Mindray "Chemiluminescence Immunoassay Analyzer Host Interface Manual" V1.0 (whole CL family; confirm for the CL-2600i, launched 2024). TCP/IP, HL7 v2.3.1 or ASTM E1394-97, MLLP, ASCII. The analyzer is the **client**: it connects to the LIS IP and port. `ORU^R01` → `ACK^R01` (resent up to 3 times without ACK); `QRY^Q02` → `QCK^Q02` + `DSR^Q03` (DSP lines) → `ACK^Q03`. `MSH-16` 0 patient, 2 QC; `OBR-2` barcode, `OBR-3` sample number; **`OBX-3` channel number** (set per test), `OBX-4` test name, `OBX-5` value (if −0x0fffffff use `OBX-9`, qualitative); `OBX-17` = 1 rerun.

### Mindray BS-430 — HL7 v2.3.1 (L)

BS-430 is Mindray's only "430" (BS-410/450/460/470 family). Same HL7 v2.3.1 message set as the CL family. Integrators disagree on its TCP role (one driver listens and the BS-430 connects; another describes the BS-430 as server): read it on the analyzer's LIS screen and pick the Lab Agent transport to match. `OBR-2` barcode, `OBX-4` test name, `OBX-5` value.

### Medica EasyBloodGas — printout (V) / LIS records (L)

Medica technical report 1.3.004 (2007): output is the printout as plain ASCII over RS-232, "not ASTM or LIS enabled", 2400 8N1, Medica cable P/N 6537 (9-pin) or 6518 (25-pin), one-way. Newer units with Medica's LIS interface (manual 009883-901R1, 2015) send H/P/O/R/L records at 2400 8N1 on a standard DB9 cable. Connect a terminal at 2400 8N1 first to see which this unit sends.

## The Lab Agent

A Node.js service on a Windows PC in the lab (`apps/agent`, install notes in `apps/agent/README.md`): TCP server or client, or a COM port; journal before ACK; uploads to the lab server; answers host queries from a local worklist cache refreshed every 5 s; status page on `http://127.0.0.1:7300/status`. With a lab server, the agent can run on the server PC itself (analyzers on the network) or on a PC near the serial analyzers.

## Simulators

`POST /api/v1/instruments/:id/simulate` (the **Simulator** tab on an instrument) and `apps/simulator` produce realistic traffic for every model through the real link layer, with faults (`duplicate`, `bad_checksum`, `unknown_code`, `unknown_sample`, and in the CLI `drop-mid-message`, `late-ack`). Everything simulated is labelled as such.

## Sources

- cobas pure Host Interface Manual v2.1; cobas e 411 Host Interface Manual v2.2 (Roche).
- Sysmex XN-L General Information; senaite.astm Sysmex XN driver; OpenELIS Sysmex XN field mapping; LabXpert XN setup guide.
- Sysmex CA-600 series instructions for use.
- Boule Medonic M32 user manual (35771-10).
- Mindray CL host interface manual text (integrator repository hmislk/MindrayCL1000i); HISMalawi BS-430 driver; Aakvatech HL7 listener notes.
- Medica technical report 1.3.004; Medica LIS interface manual 009883-901R1.

## Where the code is

| Area | Files |
| --- | --- |
| Link layers and dialects | `packages/protocols/src/`: `astm.ts`, `astm-link.ts`, `hl7.ts`, `medica.ts`, `ichroma.ts`, `normalize.ts`, `session.ts`, `exchange.ts`, `profiles.ts` |
| Simulated traffic | `packages/protocols/src/simulate.ts`, `apps/api/src/modules/instruments/simulate.ts`, `apps/simulator/` |
| Ingest | `apps/api/src/services/ingest.ts` |
| API | `apps/api/src/modules/{instruments,agents,agent-api,integration,qc}/` |
| Lab Agent | `apps/agent/` |
| Tests | `packages/protocols/src/*.test.ts`, `apps/api/test/instruments.test.ts` |
