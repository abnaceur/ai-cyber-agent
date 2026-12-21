# Linux host configuration snapshots

Use one workspace for the machine and two **Assets** records with the same machine label. Choose **Linux system** for the operating system and **Linux network** for the host's IPv4 settings. Each record has its own revision history, ownership verification and authorization window.

## View or refresh a record

1. Open [Assets](https://localhost:8743/#assets). Select the workspace name above the sidebar, choose the host workspace and click **Switch workspace**. On mobile, open navigation first.
2. Open the system or network row. The displayed flags describe the saved revision. **Recorded JSON** shows its source. A grant applies only to the exact revision it names.
3. For a fresh capture, run the matching command from the project directory on the target Linux host. Run it under your ordinary account. A container or remote terminal can report settings from a different environment.

   | Record | Capture command |
   |---|---|
   | Linux system | `python3 scripts/host-snapshot.py system` |
   | Linux network | `python3 scripts/host-snapshot.py network` |

4. Select **Add snapshot revision**, paste the complete JSON output for this record and click **Save revision**. When creating a record for the first time, use **Register asset** and select the matching category. AEGIS keeps these records restricted to local review.

The [helper](../../scripts/host-snapshot.py) reads four named kernel settings per command. It accepts no host address, file path or command arguments beyond the scope name. It prints only boolean flags and makes no network requests. If a setting is missing, inaccessible or has an unsupported value, it stops without emitting JSON. Resolve the capture error before submitting a revision. Keep the previous record intact.

## Authorize an offline review

Registration leaves review inactive. In the asset detail, select **Ownership documents**, provide genuine evidence for the current revision and select **Request verification**. Keep credentials out of the document. A different authorized member must review it.

A **Customer administrator** can use the portal to review the ownership request and authorize the specific revision for a limited period. If this workspace has no customer administrator, an organization administrator can add the designated person under **Settings → Add member**. Use a distinct account for the person responsible for authorization.

Once a grant exists, select **Missions → New mission**, choose that grant, choose a local snapshot reviewer and submit for approval. Execution requires approval and a policy decision. Repeat for the second record if both scopes are authorized. Revoke an outstanding grant in **Engagements** when work on that revision should stop. Saving a revision does not cancel prior grants.

## What the flags mean

The [Linux kernel settings](https://docs.kernel.org/admin-guide/sysctl/kernel.html) and [filesystem settings](https://docs.kernel.org/admin-guide/sysctl/fs.html) define the four system values.

| System field | True when |
|---|---|
| `fullAddressRandomization` | `kernel.randomize_va_space` is 2, including heap randomization |
| `restrictedKernelLog` | `kernel.dmesg_restrict` is 1 |
| `protectedHardlinks` | `fs.protected_hardlinks` is 1 |
| `protectedSymlinks` | `fs.protected_symlinks` is 1 |

The network fields follow the [Linux IPv4 settings](https://docs.kernel.org/networking/ip-sysctl.html). The two defaults describe the template for interfaces. Effective behavior on an existing interface can also depend on other settings.

| Network field | True when |
|---|---|
| `ignoreBroadcastEcho` | `net.ipv4.icmp_echo_ignore_broadcasts` is 1 |
| `synCookiesOnOverflowOnly` | `net.ipv4.tcp_syncookies` is 1. Modes 0 and 2 both produce false |
| `defaultAcceptRedirects` | `net.ipv4.conf.default.accept_redirects` is 1 |
| `defaultAcceptSourceRoute` | `net.ipv4.conf.default.accept_source_route` is 1 |

These snapshots exclude addresses, port lists, firewall rules, packet contents, connected devices and credentials. They provide a point-in-time record. The workspace has no ongoing connection to the machine.
