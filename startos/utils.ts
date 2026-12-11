// Fixed by the image's Apache vhost (`.docker/000-default.conf`).
export const uiPort = 8001

export const MYSQL_DATADIR = '/var/lib/mysql'
export const MYSQL_SOCKET = '/var/run/mysqld/mysqld.sock'
// --bind-address=127.0.0.1 is load-bearing: root@'%' (created by the SDK's
// restore and by 2.70.1:3's repair) is safe only because MySQL listens on
// loopback alone. The X Plugin (33060) listens on '::' regardless of
// bind-address, and Kimai never uses it.
export const MYSQL_ARGS = ['--bind-address=127.0.0.1', '--mysqlx=OFF']

// The image declares this as its VOLUME; invoices, exports and templates live
// here alongside the `data` and `plugins` dirs upstream's compose file mounts.
export const KIMAI_VAR_DIR = '/opt/kimai/var'
export const KIMAI_APP_DIR = '/opt/kimai'

// The invoice mirror's own paths. The shared volume is mounted on the
// subcontainer's rootfs, outside the `main` mount, which is read-only there.
export const MIRROR_VAR_DIR = '/mnt/kimai-var'
export const MIRROR_SHARE_DIR = '/mnt/shared-volume'
// Kimai archives every generated invoice here (its data_dir + 'invoices').
export const MIRROR_SOURCE = `${MIRROR_VAR_DIR}/data/invoices`
export const INVOICE_EXPORT_FOLDER = 'kimai-invoices'
export const MIRROR_MARKER = '/tmp/invoice-mirror.ok'
export const MIRROR_INTERVAL_SECONDS = 60
export const MIRROR_STALE_MINUTES = 10

export const DB_NAME = 'kimai'
export const DB_USER = 'root'
// Over the socket: the root account always exists at localhost, whatever
// accounts a restored datadir carries for TCP.
export const MYSQL_PING = [
  'mysql',
  `--socket=${MYSQL_SOCKET}`,
  '-u',
  DB_USER,
  '-e',
  'SELECT 1',
]
// Must match the `mysql` image tag in the manifest: Doctrine picks its SQL
// platform from it.
export const DB_SERVER_VERSION = '8.4.11'

export const ADMIN_USERNAME = 'admin'
// Kimai validates the address but never sends to it unless SMTP is configured.
export const ADMIN_EMAIL = 'admin@kimai.local'

// Symfony ignores the OS proxy's X-Forwarded-Proto unless the sender is
// trusted, and then builds http:// URLs the browser blocks as mixed content.
export const TRUSTED_PROXIES =
  '127.0.0.1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,169.254.0.0/16'

export const uiMultiHostId = 'ui-multi'
export const uiInterfaceId = 'ui'
