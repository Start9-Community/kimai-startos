export const DEFAULT_LANG = 'en_US'

const dict = {
  // main.ts
  'Starting Kimai!': 0,
  Database: 1,
  'The database is ready': 2,
  'Initializing a new database. This can take a while...': 3,
  'Starting the database...': 4,
  'Web Interface': 5,
  'Kimai is ready': 6,
  'Kimai is starting — the first start applies database migrations and can take several minutes': 7,
  Email: 8,
  'Kimai can send email': 9,
  'No SMTP server configured. Kimai cannot send password-reset emails, invoices, or reports. Use the "Configure SMTP" action to enable it.': 10,

  // interfaces.ts
  'The Kimai web interface': 11,

  // init/watchCredentials.ts
  'Set the admin password before signing in to Kimai': 12,

  // actions/setAdminPassword.ts
  'Set Admin Password': 13,
  'Generate a new random password for the Kimai admin account. Replaces the existing password.': 14,
  'Login Credentials': 15,
  'Use these credentials to sign in to Kimai. If Kimai is running it will restart to apply them; this takes a few moments.': 16,
  'Replaces the current admin password. Kimai restarts to apply it.': 21,
  Username: 17,
  Password: 18,

  // actions/manageSmtp.ts
  'Configure SMTP': 19,
  'Add SMTP credentials so Kimai can send password-reset emails, invoices, and reports.': 20,

  // main.ts (invoice mirror)
  'Invoice Export Folder': 22,
  'No folder selected. Use the "Invoice Export Folder" action to copy invoices to a shared volume.': 23,
  'The selected shared volume is no longer shared with Kimai. Grant it again in StartOS, or choose another folder with the "Invoice Export Folder" action.': 24,
  'Kimai has read-only access to ${name}. Give it read/write access in StartOS, or choose another folder.': 25,
  '${name} is unavailable. Invoices stay in Kimai and are copied when it returns.': 26,
  'Copying invoices to ${folder}': 27,
  'No copy to ${folder} has completed in the last ${minutes} minutes. Check that Kimai has write permission on the shared volume and that ${folder} is a folder, not a file or link. The invoice-mirror log has details.': 28,
  'Invoices are copied to ${folder}': 29,
  'Kimai could not read its shared volumes from StartOS. Restart Kimai to try again.': 39,

  // actions/invoiceExportFolder.ts
  'Shared volume': 30,
  'Invoices are copied into a "${folder}" folder on the volume you choose. Volumes Kimai can only read cannot be chosen.': 31,
  None: 32,
  '${name} (read-only)': 33,
  'Copy the invoices Kimai generates into a folder on a shared volume, where other services and devices can open them. Kimai keeps its own copy, and nothing is ever deleted from the shared volume.': 34,
  'Give Kimai read/write access to a shared volume first, using the Shared Volumes controls on its page in StartOS.': 35,
  'Invoices are no longer copied to a shared volume. Copies already there are left in place.': 36,
  'That shared volume is no longer shared with Kimai.': 37,
  'While Kimai is running, its invoices are copied to ${folder} within a minute, then every minute.': 38,
} as const

/**
 * Plumbing. DO NOT EDIT.
 */
export type I18nKey = keyof typeof dict
export type LangDict = Record<(typeof dict)[I18nKey], string>
export default dict
