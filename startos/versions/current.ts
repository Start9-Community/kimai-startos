import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '2.70.1:2',
  releaseNotes: {
    en_US: `Built with StartOS SDK 5.0.0, which fixes health checks growing in memory while the service runs and lets the service stop without waiting on a running health check. This version requires StartOS 0.4.3 or later.`,
    es_ES: `Compilado con el SDK 5.0.0 de StartOS, que corrige el aumento de memoria de las comprobaciones de estado mientras el servicio está en marcha y permite detener el servicio sin esperar a una comprobación en curso. Esta versión requiere StartOS 0.4.3 o posterior.`,
    de_DE: `Mit dem StartOS SDK 5.0.0 gebaut, das den wachsenden Speicherverbrauch von Statusprüfungen während des Betriebs behebt und den Dienst anhalten lässt, ohne auf eine laufende Statusprüfung zu warten. Diese Version erfordert StartOS 0.4.3 oder neuer.`,
    pl_PL: `Zbudowano z StartOS SDK 5.0.0, który naprawia rosnące zużycie pamięci przez kontrole stanu podczas działania usługi i pozwala zatrzymać usługę bez czekania na trwającą kontrolę. Ta wersja wymaga StartOS 0.4.3 lub nowszego.`,
    fr_FR: `Construit avec le SDK StartOS 5.0.0, qui corrige la hausse de mémoire des vérifications d'état pendant l'exécution du service et permet d'arrêter le service sans attendre une vérification en cours. Cette version nécessite StartOS 0.4.3 ou une version ultérieure.`,
  },
  migrations: {
    up: async () => {},
    down: IMPOSSIBLE,
  },
})
