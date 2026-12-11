import { storeJson } from '../fileModels/store.json'
import { i18n } from '../i18n'
import { sdk } from '../sdk'
import { INVOICE_EXPORT_FOLDER } from '../utils'

const { InputSpec, Value } = sdk

const NONE = 'none'

const inputSpec = InputSpec.of({
  volume: Value.dynamicSelect(async ({ effects }) => {
    const grants = await sdk.getSharedVolumes(effects).once()
    return {
      name: i18n('Shared volume'),
      description: i18n(
        'Invoices are copied into a "${folder}" folder on the volume you choose. Volumes Kimai can only read cannot be chosen.',
        { folder: INVOICE_EXPORT_FOLDER },
      ),
      default: NONE,
      values: Object.fromEntries([
        [NONE, i18n('None')],
        ...grants.map(({ id, name, readonly }) => [
          id,
          readonly ? i18n('${name} (read-only)', { name }) : name,
        ]),
      ]),
      disabled: grants.filter((v) => v.readonly).map((v) => v.id),
    }
  }),
})

export const invoiceExportFolder = sdk.Action.withInput(
  'invoice-export-folder',

  async ({ effects }) => {
    const granted = (await sdk.getSharedVolumes(effects).const()).length > 0
    const selected = await storeJson
      .read((s) => s.invoiceVolumeId)
      .const(effects)
    return {
      name: i18n('Invoice Export Folder'),
      description: i18n(
        'Copy the invoices Kimai generates into a folder on a shared volume, where other services and devices can open them. Kimai keeps its own copy, and nothing is ever deleted from the shared volume.',
      ),
      warning: null,
      allowedStatuses: 'any',
      group: null,
      // A stored selection stays clearable after its grant is revoked.
      visibility:
        granted || selected
          ? 'enabled'
          : {
              disabled: i18n(
                'Give Kimai read/write access to a shared volume first, using the Shared Volumes controls on its page in StartOS.',
              ),
            },
    }
  },

  inputSpec,

  async ({ effects }) => {
    const selected = await storeJson.read((s) => s.invoiceVolumeId).once()
    const grants = await sdk.getSharedVolumes(effects).once()
    return {
      volume: grants.some((v) => v.id === selected && !v.readonly)
        ? selected!
        : NONE,
    }
  },

  async ({ effects, input }) => {
    if (input.volume === NONE) {
      await storeJson.merge(effects, { invoiceVolumeId: null })
      return {
        version: '1',
        title: i18n('Invoice Export Folder'),
        message: i18n(
          'Invoices are no longer copied to a shared volume. Copies already there are left in place.',
        ),
        result: null,
      }
    }

    const grant = (await sdk.getSharedVolumes(effects).once()).find(
      (v) => v.id === input.volume,
    )
    if (!grant)
      throw new Error(
        i18n('That shared volume is no longer shared with Kimai.'),
      )
    if (grant.readonly)
      throw new Error(
        i18n(
          'Kimai has read-only access to ${name}. Give it read/write access in StartOS, or choose another folder.',
          { name: grant.name },
        ),
      )

    await storeJson.merge(effects, { invoiceVolumeId: grant.id })
    return {
      version: '1',
      title: i18n('Invoice Export Folder'),
      message: i18n(
        'While Kimai is running, its invoices are copied to ${folder} within a minute, then every minute.',
        { folder: `${grant.name}/${INVOICE_EXPORT_FOLDER}` },
      ),
      result: null,
    }
  },
)
