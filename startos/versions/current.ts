import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'
import { storeJson } from '../fileModels/store.json'
import { sdk } from '../sdk'
import {
  DB_NAME,
  DB_USER,
  MYSQL_ARGS,
  MYSQL_DATADIR,
  MYSQL_PING,
  MYSQL_SOCKET,
} from '../utils'

export const current = VersionInfo.of({
  version: '2.70.1:3',
  releaseNotes: {
    en_US: `Kimai no longer fails to start with "docker-entrypoint.sh exited with code 1", or hangs at "Starting the database...", after its first start was interrupted. The database's unused X Protocol listener is now disabled. The database account repair that ran on every start has been removed; accounts restored from older backups are repaired once during this update. A new Invoice Export Folder action copies the invoices Kimai generates to a StartOS shared volume. This release requires StartOS 0.4.3 or later.`,
    es_ES: `Kimai ya no deja de arrancar con el error "docker-entrypoint.sh exited with code 1", ni se queda detenido en "Iniciando la base de datos...", cuando se interrumpió su primer inicio. Se ha desactivado el puerto X Protocol de la base de datos, que no se utilizaba. Se ha eliminado la reparación de la cuenta de la base de datos que se ejecutaba en cada inicio; las cuentas restauradas desde copias de seguridad antiguas se reparan una sola vez durante esta actualización. Una nueva acción, Carpeta de exportación de facturas, copia las facturas que genera Kimai a un volumen compartido de StartOS. Esta versión requiere StartOS 0.4.3 o posterior.`,
    de_DE: `Kimai schlägt nicht mehr mit dem Fehler "docker-entrypoint.sh exited with code 1" fehl und bleibt nicht mehr bei „Datenbank wird gestartet...“ hängen, wenn der erste Start unterbrochen wurde. Der ungenutzte X-Protocol-Port der Datenbank ist jetzt deaktiviert. Die Reparatur des Datenbankkontos bei jedem Start entfällt; aus älteren Backups wiederhergestellte Konten werden bei diesem Update einmalig repariert. Eine neue Aktion „Rechnungs-Exportordner“ kopiert die von Kimai erzeugten Rechnungen auf ein geteiltes StartOS-Volume. Diese Version erfordert StartOS 0.4.3 oder neuer.`,
    pl_PL: `Kimai nie kończy już uruchamiania błędem "docker-entrypoint.sh exited with code 1" ani nie zawiesza się na „Uruchamianie bazy danych...”, gdy pierwsze uruchomienie zostało przerwane. Nieużywany port X Protocol bazy danych jest teraz wyłączony. Usunięto naprawę konta bazy danych wykonywaną przy każdym uruchomieniu; konta przywrócone ze starszych kopii zapasowych są naprawiane jednorazowo podczas tej aktualizacji. Nowa akcja „Folder eksportu faktur” kopiuje faktury generowane przez Kimai na wolumin współdzielony StartOS. Ta wersja wymaga StartOS 0.4.3 lub nowszego.`,
    fr_FR: `Kimai ne refuse plus de démarrer avec l'erreur « docker-entrypoint.sh exited with code 1 » et ne reste plus bloqué sur « Démarrage de la base de données... » lorsque son premier démarrage a été interrompu. Le port X Protocol inutilisé de la base de données est désormais désactivé. La réparation du compte de la base de données exécutée à chaque démarrage a été supprimée ; les comptes restaurés depuis d'anciennes sauvegardes sont réparés une seule fois lors de cette mise à jour. Une nouvelle action, « Dossier d'export des factures », copie les factures générées par Kimai vers un volume partagé StartOS. Cette version nécessite StartOS 0.4.3 ou ultérieur.`,
  },
  migrations: {
    // Every release before this one pinned an SDK older than 5.0.0, whose
    // restore creates only root@localhost; Kimai connects over TCP. A datadir
    // restored by one and updated before its first start, or from 2.66.0:0,
    // never got root@'%' from the old per-start repair.
    up: async ({ effects }) => {
      const dbPassword = await storeJson.read((s) => s.dbPassword).once()
      if (!dbPassword) return

      await sdk.SubContainer.withTemp(
        effects,
        { imageId: 'mysql' },
        sdk.Mounts.of().mountVolume({
          volume: sdk.volumes.mysql,
          subpath: null,
          mountpoint: MYSQL_DATADIR,
          readonly: false,
        }),
        'mysql-account-repair',
        async (mysqlSub) => {
          // A datadir without both is a first start that never finished
          // setup; main's clear-partial-init re-initializes it.
          if (
            (
              await mysqlSub.exec([
                'sh',
                '-c',
                `[ -d "${MYSQL_DATADIR}/mysql" ] && [ -d "${MYSQL_DATADIR}/${DB_NAME}" ]`,
              ])
            ).exitCode !== 0
          )
            return

          await sdk.Daemons.of(effects)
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
                display: null,
                fn: async () =>
                  (
                    await mysqlSub.exec(MYSQL_PING, {
                      env: { MYSQL_PWD: dbPassword },
                    })
                  ).exitCode === 0
                    ? { result: 'success' }
                    : { result: 'starting' },
              },
              requires: [],
            })
            .addOneshot('repair-root-account', {
              subcontainer: mysqlSub,
              exec: {
                command: [
                  'sh',
                  '-ec',
                  // printf is a shell builtin, so the password reaches mysql on
                  // stdin and never appears in any process's argv.
                  `printf "CREATE USER IF NOT EXISTS '${DB_USER}'@'%%' IDENTIFIED BY '%s'; GRANT ALL PRIVILEGES ON *.* TO '${DB_USER}'@'%%' WITH GRANT OPTION; FLUSH PRIVILEGES;" "$MYSQL_PWD" | mysql --socket=${MYSQL_SOCKET} -u ${DB_USER}`,
                ],
                env: { MYSQL_PWD: dbPassword },
              },
              requires: ['mysql'],
            })
            .runUntilSuccess(600_000)
        },
      )
    },
    down: IMPOSSIBLE,
  },
})
