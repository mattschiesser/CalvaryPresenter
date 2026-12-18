# Moving a service between computers

Use CalvaryPresenter Update 21 or later at both ends. A .calvary file is a snapshot. Changes on one computer do not update other copies.

1. On the preparation computer, open the service and review any unfilled slots. Under **Run loop**, choose each section and use **Save timing only** to keep its date, start time and playback settings without enabling an output. An unsaved section uses the local defaults at export.
2. Choose **Transfer → Export service**. Fix any missing files and retry. If you previously exported to the same location, make sure the new export succeeded before copying it.
3. Copy the .calvary file to the church computer. Treat it like the original slides, private notes and media. Only import trusted files. The checksum detects corruption and does not authenticate the sender.
4. Outside a live service, choose **Transfer → Import as new project**. Save the imported project. Each import creates independent shows with unique names and stores media inside Online/Calvary Services under the local data folder. Keep this folder with your backups.
5. Disconnect the transfer device and network, restart the app, then review the order, arrangements, backgrounds, Scripture, announcements and countdown. Confirm local fonts, date, time, audio routing and both projectors. Arm each loop and the recorder separately when ready.
6. For rollback, reopen the previous project or import a known-good package again. Keep the prior project until the new service passes rehearsal.

The package includes local slides and linked media. It does not install the application or transfer accounts, system fonts, screen assignments or the recording library. Resolve unsupported external dependencies such as timelines, overlays, custom fonts and slide actions before exporting.

Run `node --no-warnings scripts/test-service-package.mjs` for a temporary offline round trip. Optionally append the data folder and exact project name to compare a saved service with a re-export. The test removes its temporary copies.
