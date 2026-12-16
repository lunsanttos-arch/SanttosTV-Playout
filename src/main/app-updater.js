"use strict";
// Background updates from GitHub Releases. Downloading never touches PROGRAM;
// installation only runs after the app has shut PROGRAM down cleanly.
const CHECK_INTERVAL_MS = 30 * 60 * 1000;

class AppUpdateManager {
    constructor({ updater, onStatus = () => {}, intervalMs = CHECK_INTERVAL_MS }) {
        Object.assign(this, { updater, onStatus, intervalMs });
        this.state = { state: "idle", version: null, percent: null, error: null };
        this.timer = null;
        updater.autoDownload = true;
        updater.autoInstallOnAppQuit = true;
        updater.allowPrerelease = false;
        updater.allowDowngrade = false;
        updater.on("checking-for-update", () => this.set({ state: "checking", error: null }));
        updater.on("update-not-available", () => this.set({ state: "idle", version: null, percent: null }));
        updater.on("update-available", info => this.set({ state: "downloading", version: info.version, percent: 0 }));
        updater.on("download-progress", progress => this.set({ state: "downloading", percent: Math.round(progress.percent) }));
        updater.on("update-downloaded", info => this.set({ state: "ready", version: info.version, percent: 100 }));
        updater.on("error", error => this.set({ state: this.state.state === "ready" ? "ready" : "error", error: String(error?.message || error) }));
    }
    set(patch) {
        this.state = { ...this.state, ...patch };
        this.onStatus(this.status());
    }
    status() { return { ...this.state }; }
    start() {
        if (this.timer) return;
        const check = () => {
            // A finished download stays valid; checking again would only re-announce it.
            if (this.state.state === "ready" || this.state.state === "downloading") return;
            this.updater.checkForUpdates().catch(error => this.set({ state: "error", error: String(error?.message || error) }));
        };
        check();
        this.timer = setInterval(check, this.intervalMs);
    }
    stop() { clearInterval(this.timer); this.timer = null; }
    // A restart for recovery must not race an installer against the new instance.
    keepCurrentVersionOnQuit() { this.updater.autoInstallOnAppQuit = false; }
    // Called only after PROGRAM has been closed. Starts the silent installer,
    // which relaunches Santtos when it finishes.
    install() {
        if (this.state.state !== "ready") return false;
        return this.updater.install(true, true);
    }
}

module.exports = { AppUpdateManager, CHECK_INTERVAL_MS };
