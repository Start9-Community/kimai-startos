import { smtpShape, T, z } from '@start9labs/start-sdk'
import { stat } from 'node:fs/promises'
import { storeJson } from './fileModels/store.json'
import { i18n } from './i18n'
import { sdk } from './sdk'
import {
  ADMIN_EMAIL,
  ADMIN_USERNAME,
  DB_NAME,
  DB_SERVER_VERSION,
  DB_USER,
  INVOICE_EXPORT_FOLDER,
  KIMAI_APP_DIR,
  KIMAI_VAR_DIR,
  MIRROR_INTERVAL_SECONDS,
  MIRROR_MARKER,
  MIRROR_SHARE_DIR,
  MIRROR_SOURCE,
  MIRROR_STALE_MINUTES,
  MIRROR_VAR_DIR,
  MYSQL_ARGS,
  MYSQL_DATADIR,
  MYSQL_PING,
  TRUSTED_PROXIES,
  uiInterfaceId,
  uiMultiHostId,
  uiPort,
} from './utils'

export const main = sdk.setupMain(async ({ effects }) => {
  console.info(i18n('Starting Kimai!'))

  // Mapped so that choosing an invoice folder does not restart Kimai.
  const store = await storeJson
    .read(({ dbPassword, appSecret, adminPassword, smtp }) => ({
      dbPassword,
      appSecret,
      adminPassword,
      smtp,
    }))
    .const(effects)
  if (!store) throw new Error('store.json not found')
  const { dbPassword, appSecret, adminPassword, smtp } = store

  const smtpCredentials = await resolveSmtp(effects, smtp)

  // Re-runs setupMain (and so restarts Kimai) when an address is added or
  // removed. Kimai 2.70 refuses password reset while this list is empty, and
  // rejects any Host header that is not on it.
  const ui = await sdk.host
    .getOwn(
      effects,
      uiMultiHostId,
      (host) => host?.bindings[uiPort]?.interfaces[uiInterfaceId],
    )
    .const()
  const trustedHosts = trustedHostsEnv(ui?.addressInfo.hostnames ?? [])

  const kimaiEnv = {
    APP_ENV: 'prod',
    DATABASE_URL: `mysql://${DB_USER}:${dbPassword}@127.0.0.1:3306/${DB_NAME}?charset=utf8mb4&serverVersion=${DB_SERVER_VERSION}`,
    APP_SECRET: appSecret,
    TRUSTED_PROXIES,
    TRUSTED_HOSTS: trustedHosts,
    MAILER_URL: buildMailerDsn(smtpCredentials),
    // Kimai requires an address-shaped value even when nothing is ever sent.
    MAILER_FROM: smtpCredentials?.from ?? 'kimai@kimai.local',
  }

  const mysqlMounts = sdk.Mounts.of().mountVolume({
    volume: sdk.volumes.mysql,
    subpath: null,
    mountpoint: MYSQL_DATADIR,
    readonly: false,
  })

  // A temporary container: the daemons' own are created inside the builder.
  const freshInstall = await sdk.SubContainer.withTemp(
    effects,
    { imageId: 'mysql' },
    mysqlMounts,
    'mysql-probe',
    async (sub) =>
      (
        await sub.exec([
          'sh',
          '-c',
          `[ -e "${MYSQL_DATADIR}/${DB_NAME}" ] || [ -L "${MYSQL_DATADIR}/${DB_NAME}" ]`,
        ])
      ).exitCode !== 0,
  )

  // Outlives builder runs, so the status check started by the first one keeps
  // reporting whichever state the latest one found.
  const mirrorIdle: { status: T.NamedHealthCheckResultKindInput } = {
    status: { result: 'disabled' },
  }

  // Grant changes and the Invoice Export Folder action re-run this builder;
  // only the invoice mirror restarts, Kimai and MySQL keep running.
  return sdk.Daemons.dynamic(effects, async ({ effects }) => {
    const mysqlSub = sdk.SubContainer.of(
      effects,
      { imageId: 'mysql' },
      mysqlMounts,
      'mysql-sub',
    )

    const kimaiSub = sdk.SubContainer.of(
      effects,
      { imageId: 'kimai' },
      sdk.Mounts.of().mountVolume({
        volume: sdk.volumes.main,
        subpath: null,
        mountpoint: KIMAI_VAR_DIR,
        readonly: false,
      }),
      'kimai-sub',
    )

    const daemons = sdk.Daemons.of(effects)
      // A first start interrupted mid --initialize leaves files but no mysql/,
      // and the entrypoint's retry aborts on a non-empty dir. One interrupted
      // after mysql/ but before the entrypoint set the root password and
      // created the database leaves no kimai/, and the retry skips setup and
      // never accepts the password. Neither holds data.
      .addOneshot('clear-partial-init', {
        subcontainer: mysqlSub,
        exec: {
          command: [
            'sh',
            '-ec',
            [
              `D=${MYSQL_DATADIR}`,
              // Any kimai entry means data may be on disk: never wipe it.
              `if [ -e "$D/${DB_NAME}" ] || [ -L "$D/${DB_NAME}" ]; then exit 0; fi`,
              'if [ -n "$(ls -A "$D")" ]; then echo "Clearing a partially initialized MySQL data directory"; fi',
              'find "$D" -mindepth 1 -delete',
            ].join('\n'),
          ],
        },
        requires: [],
      })
      .addDaemon('mysql', {
        subcontainer: mysqlSub,
        exec: {
          command: sdk.useEntrypoint(MYSQL_ARGS),
          env: {
            MYSQL_ROOT_PASSWORD: dbPassword,
            MYSQL_DATABASE: DB_NAME,
          },
        },
        ready: {
          display: i18n('Database'),
          fn: async () => {
            const { exitCode } = await mysqlSub.exec(MYSQL_PING, {
              env: { MYSQL_PWD: dbPassword },
            })
            return exitCode === 0
              ? { result: 'success', message: i18n('The database is ready') }
              : {
                  result: 'loading',
                  message: freshInstall
                    ? i18n(
                        'Initializing a new database. This can take a while...',
                      )
                    : i18n('Starting the database...'),
                }
          },
        },
        requires: ['clear-partial-init'],
      })
      .addDaemon('kimai', {
        subcontainer: kimaiSub,
        // The image's vhost PassEnvs a fixed list that does not include
        // TRUSTED_HOSTS, and the entrypoint never rewrites it. Apache includes
        // conf-enabled/*.conf, so a drop-in written here reaches PHP. The
        // wrapper runs as root (no daemon user is set) and then hands off to
        // the image entrypoint, which drops to www-data.
        exec: {
          command: [
            'sh',
            '-c',
            "printf '%s\\n' 'PassEnv TRUSTED_HOSTS' > /etc/apache2/conf-enabled/trusted-hosts.conf && exec /entrypoint.sh",
          ],
          env: kimaiEnv,
        },
        ready: {
          display: i18n('Web Interface'),
          // Apache binds only after the entrypoint's kimai:install migrations.
          gracePeriod: 300_000,
          fn: () =>
            sdk.healthCheck.checkPortListening(effects, uiPort, {
              successMessage: i18n('Kimai is ready'),
              errorMessage: i18n(
                'Kimai is starting — the first start applies database migrations and can take several minutes',
              ),
            }),
        },
        requires: ['mysql'],
      })
      // Needs the schema kimai:install creates inside the daemon's entrypoint.
      .addOneshot('apply-admin-credentials', {
        subcontainer: kimaiSub,
        exec: {
          command: [
            'sh',
            '-ec',
            [
              'bin/console -n kimai:user:create --ignore-existing "$KIMAI_ADMIN_USER" "$KIMAI_ADMIN_EMAIL" ROLE_SUPER_ADMIN "$KIMAI_ADMIN_PASSWORD"',
              'bin/console -n kimai:user:password "$KIMAI_ADMIN_USER" "$KIMAI_ADMIN_PASSWORD"',
            ].join('\n'),
          ],
          cwd: KIMAI_APP_DIR,
          user: 'www-data',
          env: {
            ...kimaiEnv,
            KIMAI_ADMIN_USER: ADMIN_USERNAME,
            KIMAI_ADMIN_EMAIL: ADMIN_EMAIL,
            KIMAI_ADMIN_PASSWORD: adminPassword,
          },
        },
        requires: ['kimai'],
      })
      .addHealthCheck('email', {
        ready: {
          display: i18n('Email'),
          fn: async () =>
            smtpCredentials
              ? { result: 'success', message: i18n('Kimai can send email') }
              : {
                  result: 'disabled',
                  message: i18n(
                    'No SMTP server configured. Kimai cannot send password-reset emails, invoices, or reports. Use the "Configure SMTP" action to enable it.',
                  ),
                },
        },
        requires: ['kimai'],
      })

    const volumeId = await storeJson
      .read((s) => s.invoiceVolumeId)
      .const(effects)
    // A catalog read that rejects must not keep Kimai and MySQL from starting.
    const volumes = volumeId
      ? await sdk
          .getSharedVolumes(effects)
          .const()
          .catch((e: unknown) => {
            console.error('Reading the shared volume catalog failed:', e)
            return null
          })
      : []
    const grant = volumes?.find((v) => v.id === volumeId)

    if (!grant || grant.readonly) {
      mirrorIdle.status = !volumeId
        ? {
            result: 'disabled',
            message: i18n(
              'No folder selected. Use the "Invoice Export Folder" action to copy invoices to a shared volume.',
            ),
          }
        : !volumes
          ? {
              result: 'failure',
              message: i18n(
                'Kimai could not read its shared volumes from StartOS. Restart Kimai to try again.',
              ),
            }
          : !grant
            ? {
                result: 'failure',
                message: i18n(
                  'The selected shared volume is no longer shared with Kimai. Grant it again in StartOS, or choose another folder with the "Invoice Export Folder" action.',
                ),
              }
            : {
                result: 'failure',
                message: i18n(
                  'Kimai has read-only access to ${name}. Give it read/write access in StartOS, or choose another folder.',
                  { name: grant.name },
                ),
              }
      return daemons.addHealthCheck('invoice-mirror', {
        ready: {
          display: i18n('Invoice Export Folder'),
          fn: () => mirrorIdle.status,
        },
        requires: [],
      })
    }

    const folder = `${grant.name}/${INVOICE_EXPORT_FOLDER}`
    const mirrorSub = sdk.SubContainer.of(
      effects,
      { imageId: 'kimai' },
      sdk.Mounts.of().mountVolume({
        volume: sdk.volumes.main,
        subpath: null,
        mountpoint: MIRROR_VAR_DIR,
        readonly: true,
      }),
      'invoice-mirror-sub',
    )
    let unavailable = false
    let startedAt: number | null = null

    return daemons.addDaemon('invoice-mirror', {
      subcontainer: mirrorSub,
      exec: {
        // Optional: an offline volume fails only this daemon, which the
        // daemon loop retries; a grant or availability change re-runs the
        // builder, which restarts it.
        fn: async (sub) => {
          const outcome = await sub.tryMountSharedVolume({
            id: grant.id,
            mountpoint: MIRROR_SHARE_DIR,
            readonly: false,
          })
          unavailable = outcome.kind === 'unavailable'
          if (outcome.kind === 'unavailable')
            throw new Error(
              `Shared volume ${grant.id} is unavailable (${outcome.reason})`,
            )
          startedAt = Date.now()
          // One-way and additive: a copy that differs from Kimai's file is
          // rewritten, nothing is deleted. Other grantees can write to the
          // share, so it runs unprivileged, refuses a destination folder that
          // is not a real directory, and unlinks rather than writes through
          // whatever sits at a copy's name. No -e: a failed pass must leave
          // the loop running and the marker stale, which the check reports.
          return {
            user: 'www-data',
            command: [
              'sh',
              '-c',
              [
                `rm -f ${MIRROR_MARKER}`,
                "trap 'exit 0' TERM INT",
                'umask 022',
                `src=${MIRROR_SOURCE}`,
                `dest=${MIRROR_SHARE_DIR}/${INVOICE_EXPORT_FOLDER}`,
                `log() { printf 'invoice-mirror: %s\\n' "$*" >&2; }`,
                'pass() {',
                '  [ -d "$src" ] || return 0',
                '  if [ -L "$dest" ] || { [ -e "$dest" ] && [ ! -d "$dest" ]; }; then',
                '    log "$dest is not a folder (a file or link is in the way); nothing copied"',
                '    return 1',
                '  fi',
                '  if [ ! -e "$dest" ] && ! mkdir "$dest"; then',
                '    log "cannot create $dest: Kimai needs write permission on the shared volume"',
                '    return 1',
                '  fi',
                '  cd -P "$dest" || return 1',
                '  if [ "$(pwd -P)" != "$dest" ]; then',
                '    log "$dest was replaced while being opened; nothing copied"',
                '    return 1',
                '  fi',
                '  if [ ! -w . ]; then',
                '    log "cannot write to $dest: Kimai needs write permission on it"',
                '    return 1',
                '  fi',
                '  rc=0',
                '  for f in "$src"/*; do',
                '    [ -f "$f" ] && [ ! -L "$f" ] || continue',
                '    n=${f##*/}',
                '    if [ -L "$n" ]; then',
                '      rm -f "./$n" || { log "cannot remove the link $n"; rc=1; continue; }',
                '    elif [ -e "$n" ] && [ ! -f "$n" ]; then',
                '      log "$n is in the way and is not a file; not copied"',
                '      rc=1',
                '      continue',
                '    fi',
                '    [ -f "$n" ] && cmp -s "$f" "./$n" && continue',
                '    cp --remove-destination --no-preserve=mode "$f" "./$n" || { log "cannot copy $n"; rc=1; }',
                '  done',
                '  return $rc',
                '}',
                'while :; do',
                `  if pass; then touch ${MIRROR_MARKER}; fi`,
                '  cd /',
                `  sleep ${MIRROR_INTERVAL_SECONDS} & wait $!`,
                'done',
              ].join('\n'),
            ],
          }
        },
      },
      uses: { id: grant.id, name: grant.name },
      ready: {
        display: i18n('Invoice Export Folder'),
        fn: async () => {
          if (unavailable)
            return {
              result: 'failure',
              message: i18n(
                '${name} is unavailable. Invoices stay in Kimai and are copied when it returns.',
                { name: grant.name },
              ),
            }
          const copied = await stat(`${await mirrorSub.rootfs}${MIRROR_MARKER}`)
            .then((s) => s.mtimeMs)
            .catch(() => null)
          const since = copied ?? startedAt
          if (
            since !== null &&
            Date.now() - since > MIRROR_STALE_MINUTES * 60_000
          )
            return {
              result: 'failure',
              message: i18n(
                'No copy to ${folder} has completed in the last ${minutes} minutes. Check that Kimai has write permission on the shared volume and that ${folder} is a folder, not a file or link. The invoice-mirror log has details.',
                { folder, minutes: MIRROR_STALE_MINUTES },
              ),
            }
          if (copied === null)
            return {
              result: 'starting',
              message: i18n('Copying invoices to ${folder}', { folder }),
            }
          return {
            result: 'success',
            message: i18n('Invoices are copied to ${folder}', { folder }),
          }
        },
      },
      requires: [],
    })
  })
})

async function resolveSmtp(
  effects: T.Effects,
  smtp: z.infer<typeof smtpShape>,
): Promise<T.SmtpValue | null> {
  if (smtp.selection === 'system') {
    const credentials = await sdk.getSystemSmtp(effects).const()
    if (credentials && smtp.value.customFrom)
      credentials.from = smtp.value.customFrom
    return credentials
  }

  if (smtp.selection === 'custom') {
    const { host, from, username, password, security } =
      smtp.value.provider.value
    return {
      host,
      from,
      username,
      password: password ?? null,
      port: Number(security.value.port),
      security: security.selection,
    }
  }

  return null
}

// Kimai's trusted_hosts processor splits on '|' and, when every entry is an
// anchored hostname or bracketed IP, escapes and anchors it itself. A value
// that fails that shape is used as a raw regex, so only entries it accepts
// are emitted. An empty list stays empty: '.*' would trust every Host header.
function trustedHostsEnv(hostnames: readonly T.HostnameInfo[]): string {
  const names = new Set<string>()
  for (const { hostname, metadata } of hostnames) {
    const host = hostname.trim()
    if (!host) continue
    // Symfony compares the port-stripped Host header. IPv6 arrives unbracketed.
    const entry = metadata.kind === 'ipv6' ? `[${host}]` : host
    if (/^[a-z0-9_.-]+$/i.test(entry) || /^\[[0-9a-f:.]+\]$/i.test(entry)) {
      names.add(`^${entry}$`)
    }
  }
  return [...names].join('|')
}

// `smtps://` is implicit TLS, `smtp://` negotiates STARTTLS.
function buildMailerDsn(smtp: T.SmtpValue | null): string {
  if (!smtp) return 'null://null'
  const scheme = smtp.security === 'tls' ? 'smtps' : 'smtp'
  const auth = smtp.username
    ? `${encodeURIComponent(smtp.username)}:${encodeURIComponent(smtp.password ?? '')}@`
    : ''
  return `${scheme}://${auth}${smtp.host}:${smtp.port}`
}
