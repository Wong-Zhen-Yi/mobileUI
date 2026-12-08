"use strict";

/**
 * Sign-in entry for the no-GUI Mobile Access server. Enabling Mobile Access
 * writes the entry; disabling removes it. Linux uses XDG autostart; Windows
 * uses the per-user Run / login item API. macOS source builds have no entry.
 */

const path = require("node:path");
const { BACKGROUND_FLAG } = require("./background-mode.cjs");
const { autostartEnabled, autostartFile, setAutostart } = require("./linux-autostart.cjs");

const ENTRY_NAME = "LearnHarness";

/** Command the sign-in entry runs: Electron binary + app folder (source) + --background. */
function backgroundCommand(app, icon) {
	const args = app.isPackaged
		? [BACKGROUND_FLAG]
		: [app.getAppPath(), BACKGROUND_FLAG];
	return { path: process.execPath, args, ...(icon ? { icon } : {}) };
}

function launchOnStartupStatus(app, { platform = process.platform, icon } = {}) {
	if (platform === "darwin") return { supported: false, enabled: false };
	const command = backgroundCommand(app, icon);
	if (platform === "linux") {
		const file = autostartFile();
		return { supported: true, enabled: autostartEnabled(file, command) };
	}
	if (platform === "win32") {
		const settings = app.getLoginItemSettings?.({ path: command.path, args: command.args }) ?? { openAtLogin: false };
		return { supported: true, enabled: settings.openAtLogin === true };
	}
	return { supported: false, enabled: false };
}

/**
 * Keep the sign-in entry aligned with Mobile Access. Called after a successful
 * enable/disable persist so a fresh login starts (or stops) the phone server.
 */
function syncLaunchOnStartup(app, enabled, { platform = process.platform, icon, log = () => {} } = {}) {
	if (platform === "darwin") return launchOnStartupStatus(app, { platform, icon });
	const command = backgroundCommand(app, icon);
	try {
		if (platform === "linux") {
			setAutostart(autostartFile(), enabled === true, ENTRY_NAME, command);
		} else if (platform === "win32") {
			app.setLoginItemSettings({
				openAtLogin: enabled === true,
				path: command.path,
				args: command.args,
				name: ENTRY_NAME,
			});
		}
	} catch (error) {
		log(`launch-on-startup: could not ${enabled ? "enable" : "disable"} sign-in start: ${error?.message ?? error}`);
	}
	return launchOnStartupStatus(app, { platform, icon });
}

/** Icon path for the Linux desktop entry (checkout or packaged resource). */
function launchIcon(app, dirname) {
	if (process.platform !== "linux") return undefined;
	return app.isPackaged
		? path.join(process.resourcesPath, "icon.png")
		: path.join(dirname, "..", "build", "icon.png");
}

module.exports = {
	ENTRY_NAME,
	backgroundCommand,
	launchOnStartupStatus,
	syncLaunchOnStartup,
	launchIcon,
};
