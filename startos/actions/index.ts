import { sdk } from '../sdk'
import { invoiceExportFolder } from './invoiceExportFolder'
import { manageSmtp } from './manageSmtp'
import { setAdminPassword } from './setAdminPassword'

export const actions = sdk.Actions.of()
  .addAction(setAdminPassword)
  .addAction(manageSmtp)
  .addAction(invoiceExportFolder)
