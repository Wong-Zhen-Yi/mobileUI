/**
 * smoke-mobile-background.mjs — boot Electron with --background against a
 * scratch profile and prove the Mobile Access gateway listens with no window.
 *
 * Uses a stub upstream (LH_DEV_URL), free Mobile Access ports, and a temporary
 * XDG/userData tree so a running LearnHarness install is never touched.
 *
 *   node scripts/smoke-mobile-background.mjs
 *
 * Override the Electron binary with ELECTRON_OVERRIDE_DIST_PATH (directory
 * containing `electron`) or by having node_modules/electron installed.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { connect } from "node:net";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { autostartFile, setAutostart } from "../electron/linux-autostart.cjs";
import { BACKGROUND_FLAG } from "../electron/background-mode.cjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

function resolveElectron() {
	const override = process.env.ELECTRON_OVERRIDE_DIST_PATH;
	if (override) {
		const candidate = path.join(override, "electron");
		if (existsSync(candidate)) return candidate;
	}
	try {
		return require("electron");
	} catch {
		throw new Error("Electron is not available. Install workspace deps or set ELECTRON_OVERRIDE_DIST_PATH.");
	}
}

function freePort() {
	return new Promise((resolve, reject) => {
		const server = createServer();
		server.listen(0, "127.0.0.1", () => {
			const { port } = server.address();
			server.close(error => error ? reject(error) : resolve(port));
		});
		server.on("error", reject);
	});
}

const listening = (port) => new Promise(done => {
	const socket = connect(port, "127.0.0.1", () => { socket.destroy(); done(true); });
	socket.once("error", () => done(false));
});

const sleep = (ms) => new Promise(done => setTimeout(done, ms));

async function until(read, what, timeout = 60_000) {
	const deadline = Date.now() + timeout;
	for (;;) {
		const value = await read();
		if (value) return value;
		if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
		await sleep(250);
	}
}

const electron = resolveElectron();
const scratch = mkdtempSync(path.join(tmpdir(), "lh-mobile-background-"));
const dataDir = path.join(scratch, "data");
const configHome = path.join(scratch, "config");
const userData = path.join(configHome, "LearnHarness-dev");
mkdirSync(dataDir, { recursive: true });
mkdirSync(userData, { recursive: true });
writeFileSync(path.join(dataDir, "mobile-access.json"), JSON.stringify({ enabled: true }));

const gatewayPort = await freePort();
const directPort = await freePort();
const upstreamPort = await freePort();

const upstream = createServer((_request, response) => {
	response.writeHead(200, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
	response.end("ok");
});
await new Promise(resolve => upstream.listen(upstreamPort, "127.0.0.1", resolve));

setAutostart(autostartFile({ XDG_CONFIG_HOME: configHome }), true, "LearnHarness", {
	path: electron,
	args: [ROOT, BACKGROUND_FLAG],
});

const env = {
	...process.env,
	LH_DEV_URL: `http://127.0.0.1:${upstreamPort}`,
	LH_DATA_DIR: dataDir,
	LH_AUTH_FILE: path.join(scratch, "auth.json"),
	LH_MOBILE_PORT: String(gatewayPort),
	LH_MOBILE_DIRECT_PORT: String(directPort),
	XDG_CONFIG_HOME: configHome,
	ELECTRON_USER_DATA_DIR: userData,
};
delete env.ELECTRON_RUN_AS_NODE;
writeFileSync(env.LH_AUTH_FILE, "{}");

const child = spawn(electron, [ROOT, BACKGROUND_FLAG], {
	env,
	cwd: ROOT,
	stdio: ["ignore", "pipe", "pipe"],
});
let output = "";
child.stdout.on("data", chunk => { output += chunk; process.stdout.write(chunk); });
child.stderr.on("data", chunk => { output += chunk; process.stderr.write(chunk); });

let failed = false;
try {
	await until(() => listening(directPort), `direct Mobile Access port ${directPort}`);
	await until(() => listening(gatewayPort), `gateway Mobile Access port ${gatewayPort}`);
	assert.match(output, /background: Mobile Access listening/, "background mode must log readiness");

	const refused = await fetch(`http://127.0.0.1:${gatewayPort}/`);
	assert.equal(refused.status, 403, "requests without Tailscale identity must be refused");

	const listing = spawnSync("ps", ["-axww", "-o", "pid=,ppid=,args="], { encoding: "utf8" }).stdout;
	const rows = listing.split("\n").map(line => line.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/)).filter(Boolean);
	const parent = new Map(rows.map(([, pid, ppid]) => [Number(pid), Number(ppid)]));
	const ours = (pid) => {
		for (let at = pid, depth = 0; at && depth < 8; at = parent.get(at), depth++) {
			if (at === child.pid) return true;
		}
		return false;
	};
	const hasRenderer = rows.some(([, pid, , args]) => args.includes("--type=renderer") && ours(Number(pid)));
	assert.equal(hasRenderer, false, "background mode must start no renderer");

	console.log("smoke-mobile-background: headless Mobile Access is ready");
} catch (error) {
	failed = true;
	console.error("smoke-mobile-background failed:", error);
} finally {
	if (child.exitCode === null && child.signalCode === null) {
		child.kill("SIGTERM");
		await Promise.race([
			new Promise(resolve => child.once("exit", resolve)),
			sleep(8000).then(() => child.kill("SIGKILL")),
		]);
	}
	upstream.close();
	rmSync(scratch, { recursive: true, force: true });
}

process.exit(failed ? 1 : 0);
