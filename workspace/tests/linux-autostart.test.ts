/** XDG autostart helpers for the Mobile Access sign-in entry. Offline, no Electron. */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { describe, it } from "node:test";

const require = createRequire(import.meta.url);
const {
	AUTOSTART_FILE_NAME,
	autostartEnabled,
	autostartEntry,
	autostartFile,
	execLine,
	setAutostart,
} = require("../electron/linux-autostart.cjs");

describe("linux autostart", () => {
	it("writes and recognizes the LearnHarness Mobile Access sign-in entry", () => {
		const home = mkdtempSync(join(tmpdir(), "lh-autostart-"));
		const config = join(home, "config");
		try {
			const file = autostartFile({ XDG_CONFIG_HOME: config }, home);
			assert.equal(file, join(config, "autostart", AUTOSTART_FILE_NAME));
			const command = {
				path: "/opt/electron",
				args: ["/home/me/learnharness/workspace", "--background"],
				icon: "/home/me/learnharness/workspace/build/icon.png",
			};
			assert.equal(autostartEnabled(file, command), false);
			setAutostart(file, true, "LearnHarness", command);
			const text = readFileSync(file, "utf8");
			assert.match(text, /^\[Desktop Entry\]/m);
			assert.match(text, /Name=LearnHarness/);
			assert.equal(text.includes(execLine(command)), true);
			assert.equal(autostartEnabled(file, command), true);
			assert.equal(autostartEnabled(file, { ...command, args: ["--background"] }), false);
			setAutostart(file, false, "LearnHarness", command);
			assert.equal(autostartEnabled(file, command), false);
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	});

	it("quotes paths with spaces for the Exec line", () => {
		const command = { path: "/opt/My Electron/electron", args: ["/home/me/Learn Harness/workspace", "--background"] };
		const entry = autostartEntry("LearnHarness", command);
		assert.match(entry, /Exec="\/opt\/My Electron\/electron" "\/home\/me\/Learn Harness\/workspace" "--background"/);
	});
});
