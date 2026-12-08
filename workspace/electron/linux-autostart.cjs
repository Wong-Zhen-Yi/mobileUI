"use strict";

/**
 * Electron's login item API is Windows and macOS only. Linux desktops (GNOME,
 * KDE, XFCE and others) follow the XDG Autostart spec instead: a desktop entry
 * in ~/.config/autostart runs at sign-in. Kept free of Electron imports so
 * tests can exercise it in a temporary profile.
 */

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const AUTOSTART_FILE_NAME = "learnharness-mobile.desktop";

function autostartFile(environment = process.env, home = os.homedir()) {
	const config = environment.XDG_CONFIG_HOME && path.isAbsolute(environment.XDG_CONFIG_HOME)
		? environment.XDG_CONFIG_HOME
		: path.join(home, ".config");
	return path.join(config, "autostart", AUTOSTART_FILE_NAME);
}

// Desktop Entry Exec quoting: each argument in double quotes with " ` $ \ backslash-escaped and
// % doubled, then the value's own string escaping doubles every backslash.
function execArgument(value) {
	if (/[\0\n\r]/.test(value)) throw new Error("The LearnHarness path cannot be used in a Linux autostart entry.");
	return `"${value.replace(/[\\"`$]/g, "\\$&").replace(/%/g, "%%")}"`;
}

function execLine(command) {
	return [command.path, ...command.args].map(execArgument).join(" ").replace(/\\/g, "\\\\");
}

function autostartEntry(name, command) {
	return [
		"[Desktop Entry]",
		"Type=Application",
		`Name=${name}`,
		"Comment=Start the LearnHarness phone server when you sign in",
		`Exec=${execLine(command)}`,
		...(command.icon ? [`Icon=${command.icon.replace(/\\/g, "\\\\")}`] : []),
		"Terminal=false",
		"X-GNOME-Autostart-enabled=true",
		"",
	].join("\n");
}

function entryValues(text) {
	const values = new Map();
	let section = "";
	for (const line of text.split(/\r?\n/)) {
		const header = /^\[(.+)\]\s*$/.exec(line);
		if (header) { section = header[1]; continue; }
		if (section !== "Desktop Entry") continue;
		const pair = /^([A-Za-z0-9-]+)\s*=\s*(.*)$/.exec(line);
		if (pair && !values.has(pair[1])) values.set(pair[1], pair[2]);
	}
	return values;
}

/** Enabled when the entry runs this build and no desktop has switched it off. */
function autostartEnabled(file, command) {
	let text;
	try { text = fs.readFileSync(file, "utf8"); } catch { return false; }
	const values = entryValues(text);
	if (values.get("Hidden")?.toLowerCase() === "true") return false;
	if (values.get("X-GNOME-Autostart-enabled")?.toLowerCase() === "false") return false;
	return values.get("Exec") === execLine(command);
}

function setAutostart(file, enabled, name, command) {
	if (!enabled) {
		if (fs.existsSync(file)) fs.rmSync(file, { force: true });
		return;
	}
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, autostartEntry(name, command), { mode: 0o644 });
}

module.exports = {
	AUTOSTART_FILE_NAME,
	autostartFile,
	execArgument,
	execLine,
	autostartEntry,
	autostartEnabled,
	setAutostart,
};
