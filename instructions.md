# Kimai

## Documentation

- [Kimai documentation](https://www.kimai.org/documentation/) — the upstream user and administration guide, including getting started, invoices and the REST API.

## What you get on StartOS

Kimai and its database run together as one service. The Web Interface serves both Kimai's UI and its REST API, the `admin` account is created for you, and Kimai's outgoing email can be routed through your StartOS SMTP settings or a provider of your own. Timesheets, invoices and custom templates are all included in StartOS backups, and Kimai can also copy its invoices to a StartOS shared volume.

## Getting set up

1. Run the **Set Admin Password** action. Kimai starts with no accounts, so StartOS asks you to do this first. Copy the username and password it returns — the password is shown only once.
2. Start Kimai. The first start builds the database and can take several minutes; the Web Interface check reads as starting until it finishes.
3. Open the **Web Interface** and sign in as `admin` with the password from step 1. Kimai offers a short setup wizard; you can step through it or skip it.
4. In Kimai, open your user profile and set a real email address. The account is created with a placeholder address.
5. Create a customer, then a project under it, then an activity. Kimai needs all three before you can record time.

## Using Kimai

### Web interface

The dashboard timer records time against a project and activity. Timesheets, customers, projects, invoices, exports, reporting and user administration are in the sidebar. The same address serves the REST API under `/api`; create an API token from your user profile.

### Actions

- **Set Admin Password** — generates a fresh password for `admin` and shows it once. Use it if you lose the password or want to rotate it. Kimai restarts to apply the change. The password of `admin` is managed here, not inside Kimai: a change made in Kimai's own profile page reverts the next time the service starts. Other users' passwords are managed inside Kimai.
- **Configure SMTP** — lets Kimai send invoices and scheduled reports through your StartOS system SMTP settings or a custom provider. Until you do, the Email health check reads as disabled and those features do nothing. With SMTP configured, the password-reset link on the sign-in page emails a reset link for any user other than `admin`.
- **Invoice Export Folder** — copies the invoices Kimai generates into a folder on a shared volume, where your other services and devices can open them. See below.

### Copying invoices to a shared volume

1. In StartOS, open Kimai's **Shared Volumes** controls and give it **read/write** access to a shared volume. Read-only access is not enough.
2. Run the **Invoice Export Folder** action and choose that volume.
3. While Kimai is running, every invoice it generates is copied into a `kimai-invoices` folder on that volume within a minute. The **Invoice Export Folder** health check shows whether copying is working.

Only invoices are copied. Timesheet exports and reports are downloaded by your browser and never stored on the server. Copying is one-way and only adds files: Kimai keeps its own copy of every invoice, deleting an invoice in Kimai does not remove its copy, and a copy you delete from the folder comes back on the next pass while the invoice still exists in Kimai. To stop copying, run the action again and choose **None**; copies already there are left in place.

Every service and device with access to that shared volume can read the invoices, which hold your customers' billing details, so share it only with what should see them. The copies are not authoritative: the invoices in Kimai are, and a copy that no longer matches Kimai's is rewritten on the next pass. If the health check reports that copying has stopped, make sure Kimai still has write access to the volume and that nothing other than a folder is named `kimai-invoices` there.

If the volume is offline, the health check says so and Kimai keeps working; copying resumes when the volume returns. Kimai's backups contain the invoices but not the shared volume. A shared volume restored from a backup is a new volume, so grant it to Kimai and choose it in the action again.
