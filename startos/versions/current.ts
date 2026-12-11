import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '2.70.1:3',
  releaseNotes: {
    en_US: `Kimai no longer fails to start with "docker-entrypoint.sh exited with code 1", or hangs at "Starting the database...", after its first start was interrupted. The database's unused X Protocol listener is now disabled.`,
    es_ES: `Kimai ya no deja de arrancar con el error "docker-entrypoint.sh exited with code 1", ni se queda detenido en "Iniciando la base de datos...", cuando se interrumpió su primer inicio. Se ha desactivado el puerto X Protocol de la base de datos, que no se utilizaba.`,
    de_DE: `Kimai schlägt nicht mehr mit dem Fehler "docker-entrypoint.sh exited with code 1" fehl und bleibt nicht mehr bei „Datenbank wird gestartet...“ hängen, wenn der erste Start unterbrochen wurde. Der ungenutzte X-Protocol-Port der Datenbank ist jetzt deaktiviert.`,
    pl_PL: `Kimai nie kończy już uruchamiania błędem "docker-entrypoint.sh exited with code 1" ani nie zawiesza się na „Uruchamianie bazy danych...”, gdy pierwsze uruchomienie zostało przerwane. Nieużywany port X Protocol bazy danych jest teraz wyłączony.`,
    fr_FR: `Kimai ne refuse plus de démarrer avec l'erreur « docker-entrypoint.sh exited with code 1 » et ne reste plus bloqué sur « Démarrage de la base de données... » lorsque son premier démarrage a été interrompu. Le port X Protocol inutilisé de la base de données est désormais désactivé.`,
  },
  migrations: {
    up: async () => {},
    down: IMPOSSIBLE,
  },
})
