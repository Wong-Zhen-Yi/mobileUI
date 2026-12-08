"use strict";

/**
 * Background Mobile Access: the same Electron main process started with
 * `--background` runs the learning server and phone gateway with no window.
 * It holds the single-instance lock, so the desktop app and the background
 * server never both write the data dir or both bind the Mobile Access ports.
 *
 * Opening LearnHarness while the background server runs hands off: the
 * background process relaunches as the desktop app. Closing the desktop
 * window relaunches the background server when the sign-in entry is on and
 * Mobile Access is enabled. Kept free of Electron imports for unit tests.
 */

const BACKGROUND_FLAG = "--background";
const MODE_FLAGS = new Set([BACKGROUND_FLAG]);

/** True when this process was started as the sign-in / no-GUI phone server. */
function isBackgroundLaunch(argv) {
	return argv.slice(1).includes(BACKGROUND_FLAG);
}

/**
 * Arguments for `app.relaunch`, without the executable. Keeps the app path
 * and any Chromium switches, and replaces the mode flags with the requested mode.
 */
function relaunchArgs(argv, mode) {
	const rest = argv.slice(1).filter(argument => !MODE_FLAGS.has(argument));
	return mode === "background" ? [...rest, BACKGROUND_FLAG] : rest;
}

/** How the running process answers a new launch via the single-instance lock. */
function secondInstanceAction(runningInBackground, request) {
	// A sign-in start while LearnHarness already runs, in either mode, has nothing to add.
	if (request?.background === true) return "ignore";
	return runningInBackground ? "hand-off" : "show-desktop";
}

/**
 * Closing the desktop window returns to the background server only when there
 * is something to serve and a sign-in entry will keep it alive.
 */
function shouldReturnToBackground({ platform, signInEntry, mobileAccess }) {
	return (platform === "win32" || platform === "linux") && signInEntry === true && mobileAccess === true;
}

module.exports = {
	BACKGROUND_FLAG,
	isBackgroundLaunch,
	relaunchArgs,
	secondInstanceAction,
	shouldReturnToBackground,
};
