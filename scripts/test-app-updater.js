"use strict";
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { AppUpdateManager } = require("../src/main/app-updater");

class FakeUpdater extends EventEmitter {
    constructor() { super(); this.checks = 0; this.installs = []; this.failCheck = false; }
    checkForUpdates() { this.checks++; return this.failCheck ? Promise.reject(Error("offline")) : Promise.resolve(null); }
    install(isSilent, isForceRunAfter) { this.installs.push([isSilent, isForceRunAfter]); return true; }
}
const tick = () => new Promise(resolve => setImmediate(resolve));

(async () => {
    const updater = new FakeUpdater(), statuses = [];
    const manager = new AppUpdateManager({ updater, onStatus: status => statuses.push(status), intervalMs: 60000 });
    assert.equal(updater.autoDownload, true);
    assert.equal(updater.autoInstallOnAppQuit, true);
    assert.equal(updater.allowPrerelease, false);
    assert.equal(updater.allowDowngrade, false);

    // Nothing is installed before a download has finished.
    assert.equal(manager.install(), false);
    assert.deepEqual(updater.installs, []);

    manager.start(); manager.start();
    assert.equal(updater.checks, 1, "start must be idempotent");
    updater.emit("checking-for-update");
    updater.emit("update-available", { version: "0.3.7" });
    updater.emit("download-progress", { percent: 41.6 });
    assert.deepEqual(manager.status(), { state: "downloading", version: "0.3.7", percent: 42, error: null });

    // Periodic checks never restart a running or finished download.
    manager.timer._onTimeout();
    assert.equal(updater.checks, 1);
    updater.emit("update-downloaded", { version: "0.3.7" });
    assert.equal(manager.status().state, "ready");
    manager.timer._onTimeout();
    assert.equal(updater.checks, 1);

    // A later error does not hide an update that is already downloaded.
    updater.emit("error", Error("feed unavailable"));
    assert.equal(manager.status().state, "ready");
    assert.equal(manager.status().error, "feed unavailable");

    assert.equal(manager.install(), true);
    assert.deepEqual(updater.installs, [[true, true]], "silent install that relaunches Santtos");
    assert(statuses.some(status => status.state === "downloading" && status.percent === 42));

    manager.keepCurrentVersionOnQuit();
    assert.equal(updater.autoInstallOnAppQuit, false);
    manager.stop();
    assert.equal(manager.timer, null);

    // An offline station reports an error and keeps playing; the next check retries.
    const offline = new FakeUpdater(); offline.failCheck = true;
    const quiet = new AppUpdateManager({ updater: offline, intervalMs: 60000 });
    quiet.start(); await tick();
    assert.equal(quiet.status().state, "error");
    assert.equal(quiet.status().error, "offline");
    offline.failCheck = false; quiet.timer._onTimeout();
    assert.equal(offline.checks, 2);
    quiet.stop();
    console.log("APP UPDATER: background download, ready notice, silent install only on request, recovery relaunch keeps version, offline retry passed");
})().catch(error => { console.error(error); process.exitCode = 1; });
