import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '2.70.1:3',
  releaseNotes: {
    en_US: `If the first start is interrupted before MySQL creates the Kimai database directory, restarting Kimai now retries database setup. The database's unused X Protocol listener is now disabled.`,
    es_ES: `Si el primer inicio se interrumpe antes de que MySQL cree el directorio de la base de datos de Kimai, el siguiente inicio reintenta la configuración de la base de datos. Se ha desactivado el puerto X Protocol de la base de datos, que no se utilizaba.`,
    de_DE: `Wird der erste Start unterbrochen, bevor MySQL das Kimai-Datenbankverzeichnis anlegt, wiederholt Kimai die Datenbankeinrichtung beim nächsten Start. Der ungenutzte X-Protocol-Port der Datenbank ist jetzt deaktiviert.`,
    pl_PL: `Jeśli pierwsze uruchomienie zostanie przerwane, zanim MySQL utworzy katalog bazy danych Kimai, przy następnym uruchomieniu konfiguracja bazy danych zostanie ponowiona. Nieużywany port X Protocol bazy danych jest teraz wyłączony.`,
    fr_FR: `Si le premier démarrage est interrompu avant que MySQL ne crée le répertoire de la base de données de Kimai, la configuration de la base de données est relancée au démarrage suivant. Le port X Protocol inutilisé de la base de données est désormais désactivé.`,
  },
  migrations: {
    up: async () => {},
    down: IMPOSSIBLE,
  },
})
