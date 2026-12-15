"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function filterPath(value) {
    return String(value).replaceAll("\\", "/").replaceAll(":", "\\:").replaceAll("'", "\\\\\\'");
}
class LiveGraphics {
    constructor({ hashtag = "", logoPath = "", logoPng = null, blankPng }) {
        this.folder = fs.mkdtempSync(path.join(os.tmpdir(), "santtos-gc-"));
        this.logoFile = path.join(this.folder, "logo.png");
        this.hashtag = hashtag;
        fs.writeFileSync(this.logoFile, logoPng || (logoPath ? fs.readFileSync(logoPath) : blankPng));
        this.inFlight = false; this.ackTimer = null;
        this.errors = 0; this.commands = 0; this.reply = "";
        this.child = null; this.closed = false; this.timer = null; this.pending = new Map(); this.attempts = new Map(); this.inFlightKey = null;
    }
    attach(child) { this.child = child; child.stdin.on("error", () => {}); this.text(this.hashtag);
        this.onReply = chunk => {
            this.reply = (this.reply + chunk.toString()).slice(-2000);
            const lines = this.reply.split(/\r?\n/); this.reply = lines.pop();
            // FFmpeg also replies ret:-38 for audio graphs without the video target.
            // Only the PROGRAM video graph (stream 0) acknowledges our command.
            for (const line of lines) {
                if (/Command reply for stream 0: ret:-|Parse error/.test(line)) this.fail(line.trim().slice(0, 160));
                if (/Command reply for stream 0:|Parse error/.test(line)) {
                    if (this.inFlightKey) this.attempts.delete(this.inFlightKey);
                    this.inFlight = false; this.inFlightKey = null; clearTimeout(this.ackTimer); this.flush();
                }
            }
        };
        child.stderr.on("data", this.onReply); return this; }
    command(target, command, argument) {
        if (this.closed || !this.child || this.child.stdin.destroyed) return;
        if (!/^[a-zA-Z0-9_@]+$/.test(target) || !/^[a-zA-Z0-9_]+$/.test(command) || /[\r\n\0]/.test(argument) || Buffer.byteLength(argument) > 250)
            throw new Error("Comando gráfico inválido.");
        this.pending.set(`${target}:${command}:${command === "reinit" ? argument.split("=")[0] : ""}`, `c${target} -1 ${command} ${argument}\n`);
        if (!this.timer) this.timer = setTimeout(() => this.flush(), 30);
    }
    flush() {
        this.timer = null;
        if (this.closed || !this.child || this.child.stdin.destroyed || this.inFlight) return;
        const entry = this.pending.entries().next().value;
        if (!entry) return;
        const [key, line] = entry;
        this.pending.delete(key); this.inFlight = true; this.inFlightKey = key; this.commands++;
        const attempt = (this.attempts.get(key) || 0) + 1; this.attempts.set(key, attempt);
        this.child.stdin.write(line);
        this.ackTimer = setTimeout(() => {
            if (this.closed) return;
            this.inFlight = false; this.inFlightKey = null;
            // A command written before FFmpeg's filter graph is configured (e.g. the
            // initial hashtag at attach) is dropped without a reply: resend it, unless
            // a newer value for the same target is already queued (that one wins).
            if (this.pending.has(key)) this.attempts.delete(key);
            else if (attempt < 3) this.pending.set(key, line);
            else { this.attempts.delete(key); this.fail(`no reply within 3 s: ${line.trim().slice(0, 120)}`); }
            this.flush();
        }, 3000);
    }
    text(value) {
        if (this.closed) return;
        let safe = String(value || " ").replace(/[\r\n\0]/g, " ");
        while (Buffer.byteLength(safe) > 240) safe = Array.from(safe).slice(0, -1).join("");
        this.command("drawtext@program_hashtag", "text", safe);
    }
    image(buffer) {
        if (this.closed) return;
        fs.writeFileSync(this.logoFile + ".next", buffer);
        this.imageAttempts = 0;
        this.replaceImage();
    }
    // FFmpeg (-loop 1) reopens logo.png for every frame. On Windows a file that
    // is open cannot be replaced by rename (EPERM/EACCES/EBUSY), but it can be
    // rewritten in place. Try the atomic rename for ~200 ms, then fall back to an
    // in-place copy; keep retrying without blocking the caller. Newest image wins.
    replaceImage() {
        clearTimeout(this.imageTimer); this.imageTimer = null;
        if (this.closed) return;
        const next = this.logoFile + ".next";
        try {
            if (this.imageAttempts < 20) fs.renameSync(next, this.logoFile);
            else { fs.copyFileSync(next, this.logoFile); fs.rmSync(next, { force: true }); }
        } catch (error) {
            if (error.code === "ENOENT") return;
            if (!["EPERM", "EACCES", "EBUSY"].includes(error.code) || ++this.imageAttempts > 200) {
                this.fail(`logo: ${error.code || error.message}`); return;
            }
            this.imageTimer = setTimeout(() => this.replaceImage(), 10);
        }
    }
    fail(reason) { this.errors++; this.errorReasons = [...(this.errorReasons || []), reason].slice(-10); }
    snapshot() { return { commands: this.commands, errors: this.errors, pending: this.pending.size, errorReasons: [...(this.errorReasons || [])] }; }
    logo(enabled) { this.command("overlay@program_logo", "enable", enabled ? "1" : "0"); }
    style(options, target = "drawtext@program_hashtag") {
        let group = "";
        for (const [key, value] of Object.entries(options)) {
            const option = `${key}=${value}`;
            if (group && Buffer.byteLength(`${group}:${option}`) > 240) {
                this.command(target, "reinit", group);
                group = "";
            }
            group = group ? `${group}:${option}` : option;
        }
        if (group) this.command(target, "reinit", group);
    }
    stop() {
        if (this.closed) return;
        this.closed = true; clearTimeout(this.ackTimer); clearTimeout(this.timer); clearTimeout(this.imageTimer); this.pending.clear();
        if (this.onReply) this.child?.stderr.off("data", this.onReply);
        const cleanup = () => fs.rm(this.folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }, () => {});
        if (this.child && this.child.exitCode === null && this.child.signalCode === null) this.child.once("close", cleanup);
        else cleanup();
    }
}
module.exports = { LiveGraphics, filterPath };
