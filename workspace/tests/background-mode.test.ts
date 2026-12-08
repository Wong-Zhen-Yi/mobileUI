/** Background Mobile Access decisions (electron/background-mode.cjs). Offline, no Electron. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, it } from "node:test";

const require = createRequire(import.meta.url);
const {
	BACKGROUND_FLAG,
	isBackgroundLaunch,
	relaunchArgs,
	secondInstanceAction,
	shouldReturnToBackground,
} = require("../electron/background-mode.cjs");

const electron = "/opt/electron";
const app = "/home/me/learnharness/workspace";

describe("background mode", () => {
	it("detects the sign-in --background flag anywhere after the executable", () => {
		assert.equal(isBackgroundLaunch([electron, app, BACKGROUND_FLAG]), true);
		assert.equal(isBackgroundLaunch([electron, BACKGROUND_FLAG, app]), true);
		assert.equal(isBackgroundLaunch([electron, app]), false);
		assert.equal(isBackgroundLaunch([BACKGROUND_FLAG]), false);
	});

	it("relaunch args swap mode and keep Chromium switches", () => {
		assert.deepEqual(
			relaunchArgs([electron, app, BACKGROUND_FLAG, "--remote-debugging-port=9333"], "desktop"),
			[app, "--remote-debugging-port=9333"],
		);
		assert.deepEqual(
			relaunchArgs([electron, app], "background"),
			[app, BACKGROUND_FLAG],
		);
	});

	it("answers a second launch with ignore, hand-off, or show-desktop", () => {
		assert.equal(secondInstanceAction(true, { background: true }), "ignore");
		assert.equal(secondInstanceAction(false, { background: true }), "ignore");
		assert.equal(secondInstanceAction(true, {}), "hand-off");
		assert.equal(secondInstanceAction(true, undefined), "hand-off");
		assert.equal(secondInstanceAction(false, {}), "show-desktop");
	});

	it("returns to background only on Linux/Windows with the sign-in entry and Mobile Access on", () => {
		const on = { platform: "linux" as NodeJS.Platform, signInEntry: true, mobileAccess: true };
		assert.equal(shouldReturnToBackground(on), true);
		assert.equal(shouldReturnToBackground({ ...on, platform: "win32" }), true);
		assert.equal(shouldReturnToBackground({ ...on, platform: "darwin" }), false);
		assert.equal(shouldReturnToBackground({ ...on, signInEntry: false }), false);
		assert.equal(shouldReturnToBackground({ ...on, mobileAccess: false }), false);
	});
});
