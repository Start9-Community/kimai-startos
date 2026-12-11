<p align="center">
  <img src="icon.png" alt="Kimai Logo" width="21%">
</p>

# Kimai on StartOS

> Everything not listed in this document should behave the same as upstream
> Kimai. If a feature, setting, or behavior is not mentioned here, the
> upstream documentation is accurate and fully applicable — see the
> Documentation section of `instructions.md` for links.

[Kimai](https://github.com/kimai/kimai) is a self-hosted time-tracking application for freelancers, agencies, and companies. This package runs the official Apache image alongside a MySQL sidecar, provisions the `admin` super-admin from a StartOS action, wires Kimai's mailer into StartOS's SMTP settings, and can copy generated invoices to a StartOS shared volume.

---

## Table of Contents

- [Image and Container Runtime](#image-and-container-runtime)
- [Volume and Data Layout](#volume-and-data-layout)
- [File Models](#file-models)
- [Dependencies](#dependencies)
- [Network Access and Interfaces](#network-access-and-interfaces)
- [Installation and First-Run Flow](#installation-and-first-run-flow)
- [Actions](#actions)
- [Tasks](#tasks)
- [Health Checks](#health-checks)
- [Backups and Restore](#backups-and-restore)
- [Limitations and Differences](#limitations-and-differences)
- [Quick Reference for AI Consumers](#quick-reference-for-ai-consumers)

---

## Image and Container Runtime

Two upstream images, both unmodified, sharing one network namespace so Kimai reaches MySQL over `127.0.0.1`.

| Subcontainer         | Image          | Purpose                                                                                                                          |
| -------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `kimai-sub`          | `kimai/kimai2` | Kimai's entrypoint: waits for the database, runs `kimai:install` (schema creation and migrations), then Apache in the foreground |
| `mysql-sub`          | `mysql`        | MySQL, bound to loopback only                                                                                                    |
| `invoice-mirror-sub` | `kimai/kimai2` | Only while an invoice export folder is selected: a `sh` loop that copies invoices to the shared volume (see below)               |

Both run for `x86_64` and `aarch64` with their default entrypoints. The Kimai image is pinned to its **Apache** build (the bare version tag); the `latest`/`fpm` tags are PHP-FPM only and would need a web-server sidecar.

## Volume and Data Layout

Three volumes, one of which is never mounted into a container.

| Volume    | Mount point      | Contents                                                    |
| --------- | ---------------- | ----------------------------------------------------------- |
| `main`    | `/opt/kimai/var` | Invoices, invoice/export templates, plugins, sessions, logs |
| `mysql`   | `/var/lib/mysql` | MySQL data directory                                        |
| `startos` | —                | `store.json`, read by the package on the host side          |

The upstream Docker Compose example mounts only `var/data` and `var/plugins`; this package mounts all of `/opt/kimai/var` — the directory the image declares as its `VOLUME` — because custom templates and other state live in its other subdirectories and would otherwise vanish on restart.

### Invoice export to a shared volume

The package declares StartOS shared-volume support, so it installs only on a StartOS release that has it. Kimai archives every invoice it generates as a file in `var/data/invoices` on the `main` volume; nothing else Kimai produces is written on the server — timesheet exports and reports are browser downloads — so invoices are the only files there are to copy.

When the Invoice Export Folder action has selected a shared volume, the `invoice-mirror` daemon runs in `invoice-mirror-sub`, which mounts `main` **read-only** at `/mnt/kimai-var` and the shared volume read/write at `/mnt/shared-volume`, on the subcontainer's own filesystem. Every 60 seconds a `sh` loop, running as the image's `www-data` user, copies each regular file in `/mnt/kimai-var/data/invoices` (Kimai writes them there flat, with no subfolders) into `kimai-invoices/` at the volume's root, creating the folder when needed:

- **One-way, additive.** A file is copied when it has no copy yet or its copy's content differs (`cmp`), whatever the copy's timestamp, so a copy altered on the share is rewritten on the next pass. Nothing is ever deleted or renamed on the share, and nothing is read back into Kimai. A copy deleted from the share is copied again on the next pass while the invoice still exists in Kimai; an invoice deleted in Kimai keeps its copy.
- **Other grantees are untrusted.** Every service or device granted the same volume can write to it, so the loop runs unprivileged and never writes through a link. A pass is refused, with nothing copied, when `kimai-invoices` is a symbolic link or anything other than a directory, or cannot be created or written. Inside it, a symbolic link at a copy's name is removed (never followed) and `cp --remove-destination` unlinks an existing copy before writing; a directory or other non-file at a copy's name is left alone and that invoice is skipped. Links and subfolders in the source are not followed or copied.
- **Ownership and mode.** Files are created `0644` and the folder `0755` (umask `022`), owned by Kimai's `www-data`: other services can read the copies but processes of theirs running as a different user cannot alter them. StartOS creates a volume root writable by every container user; an attached drive keeps its own permissions, and if `www-data` cannot create `kimai-invoices` there, every pass fails. A network share presents every file as `nobody` with modes `0666`/`0777` regardless.
- **Errors.** The loop never exits on a failed copy: a failure is logged to the `invoice-mirror-sub` log and the pass counts as failed. Only a pass with no failure refreshes the marker file the health check reads, so a persistent problem turns the check to failure after 10 minutes.
- **Kimai never depends on it.** Invoices are always written to `main` first, which stays the source of truth and is what backups contain. The mirror requires no other daemon and no other daemon requires it.
- **Offline or revoked volume.** The daemon mounts the volume with `tryMountSharedVolume` when it starts. An unavailable source fails only this daemon, which the daemon loop retries with backoff; the health check says the volume is unavailable and Kimai, MySQL and the other checks keep running. A revoked grant or one changed to read-only stops the mirror and the check says so; the stored selection is kept, so granting the volume read/write again resumes copying without re-running the action.
- **No restart of Kimai.** `main` returns a `Daemons.dynamic` reconciler. The selection and the grant catalog are read inside its builder, so choosing a folder, a grant change, a rename, or the volume going offline or returning restarts only `invoice-mirror`.

The volume is stored by its stable ID; a rename changes only the folder shown in messages.

## File Models

One, on the `startos` volume.

| Model       | File         | Contents                                                                                                                                                                                                |
| ----------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storeJson` | `store.json` | `dbPassword`, `appSecret` (generated at install), `adminPassword` (set by an action), `smtp` (set by an action), `invoiceVolumeId` (set by an action; `null` when no invoice export folder is selected) |

Kimai itself is configured entirely through environment variables that the package derives from `store.json` and from the Web Interface's own hostnames on every start: `DATABASE_URL`, `APP_SECRET`, `APP_ENV`, `TRUSTED_PROXIES`, `TRUSTED_HOSTS`, `MAILER_URL` and `MAILER_FROM`. Nothing is written into Kimai's own config tree, and everything inside Kimai's admin UI — users, teams, customers, projects, rates, templates, plugins — belongs to the user and is never touched by the package.

`TRUSTED_PROXIES` is set to the private address ranges so Symfony honours the `X-Forwarded-Proto: https` header the StartOS reverse proxy adds; without it Kimai emits absolute `http://` URLs that the browser blocks as mixed content. `TRUSTED_HOSTS` is every hostname currently enabled on the Web Interface — LAN addresses, `.local`, Tor and custom domains — each anchored and joined with `|`. Kimai's processor escapes that shape itself and rejects a `Host` header that is not on the list. Since Kimai 2.70 an empty list also disables self-service password reset, so the value is rebuilt, and the service restarted, whenever an address is added or removed. The image's Apache vhost does not pass the variable through to PHP, so the `kimai` daemon writes a `PassEnv TRUSTED_HOSTS` drop-in before handing off to the image entrypoint.

## Dependencies

None.

## Network Access and Interfaces

One HTTP interface serving both the web UI and Kimai's REST API.

| Interface     | Id   | Type | Internal port | Serves                                        |
| ------------- | ---- | ---- | ------------- | --------------------------------------------- |
| Web Interface | `ui` | ui   | 8001          | Kimai's web UI, and its REST API under `/api` |

The port is bound on the `ui-multi` host with `protocol: 'http'`, so StartOS terminates TLS and adds the `X-Forwarded-*` headers.

## Installation and First-Run Flow

Install generates the MySQL root password and Symfony `APP_SECRET` into `store.json`, then holds the service on a critical task until an admin password exists — Kimai ships with no accounts, and its own first-run path (`ADMINPASS`/`ADMINMAIL`) can create an account but never rotate one, so it is not used.

On every start:

1. The `clear-partial-init` oneshot empties the MySQL data directory unless it has a `kimai` database entry, which is created only after setup has set the root password, so a datadir that could hold Kimai data is never touched. A first start stopped mid-initialization leaves files without `mysql/`, which makes the `mysql` entrypoint exit 1 on every start; one stopped after `mysql/` exists but before the entrypoint sets the root password and creates `kimai` leaves no `kimai/`, which makes the next start skip setup and hang at "Starting the database...". Neither holds data; it logs one line when it clears one.
2. MySQL comes up (on the first start it initializes its data directory — several minutes is normal).
3. Kimai's entrypoint runs `kimai:install`, applying any pending schema migrations, then starts Apache.
4. The `apply-admin-credentials` oneshot runs `kimai:user:create --ignore-existing` followed by `kimai:user:password`, so the `admin` super-admin exists and carries the password in `store.json`. **The package owns this account's password**: a change made inside Kimai reverts on the next start, and rotation goes through the Set Admin Password action.

The account is created with the placeholder address `admin@kimai.local`; nothing is ever sent to it, and the user is told to change it inside Kimai.

## Actions

Three, all user-facing. Each rewrites `store.json`; the first two restart the service if it is running.

| Action                  | When to run it                                                  | Cost / repeat safety                                                                              | State changed                                                                    |
| ----------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `set-admin-password`    | First setup (raised as a task), a lost password, or rotation    | Restarts the service (about a minute); each run invalidates the previous password; safe to repeat | `adminPassword` in `store.json`, then the `admin` row in MySQL on the next start |
| `configure-smtp`        | Kimai should send invoices or reports                           | Restarts the service (about a minute); safe to repeat                                             | `smtp` in `store.json`, rendered into `MAILER_URL`/`MAILER_FROM`                 |
| `invoice-export-folder` | Invoices should also be copied to a shared volume, or no longer | Restarts only the `invoice-mirror` daemon; Kimai keeps running; safe to repeat                    | `invoiceVolumeId` in `store.json`                                                |

`set-admin-password` returns the username and the new password once; it is not readable afterwards. `configure-smtp` renders the stored selection into a Symfony Mailer DSN — `smtps://` for implicit TLS, `smtp://` for STARTTLS, `null://null` when disabled — with credentials percent-encoded.

`invoice-export-folder` lists the shared volumes granted to Kimai, plus None. Read-only grants are listed but cannot be chosen, and the handler rejects a read-only or no-longer-granted volume. With no grant and nothing selected the action is disabled with a pointer to the Shared Volumes controls; with a selection it stays available so None can clear it. Choosing None stops the copying and leaves existing copies in place.

## Tasks

One.

| Task                 | Severity   | Raised when                                                                                                 | Cleared by                                                       |
| -------------------- | ---------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `set-admin-password` | `critical` | `store.json` holds no `adminPassword` — on install, or after a restore of a backup taken before one was set | Running the action; it does not return once a password is stored |

While it is raised the service cannot be started and its ordinary controls are hidden.

## Health Checks

Four.

| Check            | Displayed as          | Probes                                                                       | A failure means                                                                                                                                                                                                                                                                      |
| ---------------- | --------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `mysql`          | Database              | `SELECT 1` over the unix socket                                              | `loading` while the data directory initializes (first start) or the server starts; a persistent failure is in the `mysql-sub` logs                                                                                                                                                   |
| `kimai`          | Web Interface         | Port 8001 listening, with a 5-minute grace period                            | Apache only binds after `kimai:install` finishes, so "starting" during the first minutes is migrations running; past the grace period, read the `kimai-sub` log for the migration or database error                                                                                  |
| `email`          | Email                 | Whether an SMTP configuration is stored                                      | `disabled` is informational: no mailer is configured and Kimai's email features silently do nothing until Configure SMTP is run                                                                                                                                                      |
| `invoice-mirror` | Invoice Export Folder | The selection, the grant, and the age of the last fully successful copy pass | `disabled`: no folder selected. Failure: the volume is unavailable, no longer granted, read-only, the grant catalog could not be read, or no pass has fully succeeded in 10 minutes (`kimai-invoices` is not a writable folder, or a copy failed; read the `invoice-mirror-sub` log) |

## Backups and Restore

The database is **dumped, not copied**: `sdk.Backups.withMysqlDump` writes a logical dump before the backup and replays it into a freshly initialized data directory on restore, so the `mysql` volume's files are never captured and a restore survives a MySQL upgrade. The `main` volume (invoices, exports, templates, plugins) and the `startos` volume (`store.json`, whose `dbPassword` the restore uses to load the dump) are copied wholesale.

Kimai connects over TCP to `127.0.0.1`, which only a `root@%` account matches. Since start-sdk 5.0.0 the SDK's restore creates `root@%` itself; SDKs before it created only `root@localhost`, reachable over the socket, and the `mysql` readiness check probes the socket so it passes either way. Every earlier release pinned such an SDK, so its restore produced only `root@localhost`; from 2.66.0:1 a per-start oneshot recreated `root@%`. A datadir restored by an earlier release and updated before its first start — or one from 2.66.0:0, which lacked that oneshot — therefore has no `root@%`. The update to 2.70.1:3 repairs that once: its migration starts MySQL temporarily (skipped unless the data directory holds both `mysql/` and `kimai/`) and runs `CREATE USER IF NOT EXISTS 'root'@'%'` with the stored password and full grants. The restored instance needs nothing else: the admin password and SMTP settings come back with `store.json`.

Shared volumes are backed up by StartOS on their own, never as part of Kimai's backup, and the backup runs with shared mounts disabled. The `main` volume already holds every invoice, so nothing is lost. `store.json` keeps `invoiceVolumeId`: if Kimai still holds a read/write grant to that volume after the restore, copying resumes. Otherwise — and always for a shared volume that was itself restored, which comes back as a new volume with a new ID and no grants — the health check reports the selection as no longer shared until the volume is granted to Kimai and selected again with the action.

## Limitations and Differences

1. **The `admin` password is owned by StartOS.** It is re-applied on every start; change it with the Set Admin Password action, not inside Kimai. Other users' passwords are Kimai's own.
2. **The `admin` account's email is the placeholder `admin@kimai.local`** until changed inside Kimai.
3. **`DEFAULT_URI` cannot be set.** The image's Apache vhost passes a fixed list of variables through to PHP and this is not on it; only absolute URLs built outside a web request (some CLI-generated links) are affected.
4. **The database password is alphanumeric by construction**, because the image's entrypoint splits `DATABASE_URL` on `/`, `:` and `@`.
5. **LDAP and SAML are not configured** by the package, though the image ships support for them.
6. **Only invoices are copied to a shared volume.** Kimai's data directory cannot be moved there, and timesheet exports and reports are browser downloads that never exist on the server.

---

## Quick Reference for AI Consumers

```yaml
package_id: kimai
image: kimai/kimai2, mysql
architectures: [x86_64, aarch64]
subcontainers: [kimai-sub, mysql-sub, invoice-mirror-sub]
volumes:
  main: /opt/kimai/var
  mysql: /var/lib/mysql
  startos: not mounted (store.json)
shared_volumes: optional, one read/write grant selected by invoice-export-folder; invoices copied to <volume>/kimai-invoices
file_models:
  - store.json
startos_managed_env_vars:
  - APP_ENV
  - APP_SECRET
  - DATABASE_URL
  - TRUSTED_PROXIES
  - TRUSTED_HOSTS
  - MAILER_URL
  - MAILER_FROM
  - MYSQL_ROOT_PASSWORD
  - MYSQL_DATABASE
dependencies: none
interfaces:
  ui: { type: ui, port: 8001 }
actions:
  - set-admin-password
  - configure-smtp
  - invoice-export-folder
tasks:
  - { action: set-admin-password, severity: critical }
health_checks:
  - mysql
  - kimai
  - email
  - invoice-mirror
```
