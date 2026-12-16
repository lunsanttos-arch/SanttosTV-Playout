"use strict";
// Deterministic coverage of the durable IPC wrapper: a disk fault must always
// come back as { ok:false }, whether it is seen before or after the listener.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { createTrustedHandler } = require("../src/main/durable-ipc");
const { openJsonStore, flushPersistence, persistenceStatus, closePersistence } = require("../src/core/persistence/json-store");

const diskError = () => Object.assign(Error("EEXIST: file already exists, mkdir '/qa/database'"), { code: "EEXIST" });
const failedStatus = () => [{ file: "santtos-tv.json", error: "EEXIST" }];

(async () => {
    // 1. Pre-flush failure (background write already failed): listener never runs.
    for (const channel of ["settings:set-hashtag-style", "operation:save", "timeline:save"]) {
        let ran = false;
        const handler = createTrustedHandler(channel, () => { ran = true; return { ok: true }; },
            { durable: true, status: failedStatus, flush: async () => { throw diskError(); } });
        const result = await handler({});
        assert.equal(ran, false, channel + ": nothing may change while the stores are failed");
        assert.equal(result.ok, false); assert.match(result.error, /^Não foi possível confirmar a gravação: EEXIST/);
    }
    {
        let ran = false;
        const handler = createTrustedHandler("playout:apply-rundown", () => { ran = true; return { ok: true, applied: true, persisted: true }; },
            { durable: true, status: failedStatus, flush: async () => { throw diskError(); } });
        const result = await handler({}, []);
        assert.equal(ran, false);
        assert.deepEqual({ ok: result.ok, applied: result.applied, persisted: result.persisted }, { ok: false, applied: false, persisted: false });
        assert.match(result.error, /^Não foi possível confirmar a gravação: EEXIST/);
    }

    // 2. Pre-flush recovers: listener runs and the post-flush confirms.
    {
        const calls = [];
        const handler = createTrustedHandler("settings:set-hashtag-style", () => ({ ok: true }),
            { durable: true, status: failedStatus, flush: async options => { calls.push(options?.retry === true); } });
        assert.deepEqual(await handler({}), { ok: true }); assert.deepEqual(calls, [true, false]);
    }

    // 3. Post-flush failure after the listener (the timing that already worked).
    {
        const flush = async options => { if (!options?.retry) throw diskError(); };
        const saved = await createTrustedHandler("settings:set-hashtag-style", () => ({ ok: true }), { durable: true, status: () => [], flush })({});
        assert.equal(saved.ok, false); assert.match(saved.error, /^Não foi possível confirmar a gravação:/);
        const applied = await createTrustedHandler("playout:apply-rundown", () => ({ ok: true, applied: true }), { durable: true, status: () => [], flush })({});
        assert.deepEqual({ ok: applied.ok, applied: applied.applied, persisted: applied.persisted }, { ok: false, applied: true, persisted: false });
        assert.match(applied.error, /atualizada em memória/);
        // Listener values without an ok contract keep rejecting, as before.
        await assert.rejects(createTrustedHandler("media:import", () => [], { durable: true, status: () => [], flush })({}), /EEXIST/);
    }

    // 4. Listener errors (validation, rejected publication) still reject; apply confirmed durable skips the flush.
    await assert.rejects(createTrustedHandler("playout:apply-rundown", () => { throw Error("Programação inválida."); },
        { durable: true, status: () => [], flush: async () => {} })({}), /Programação inválida/);
    {
        let flushed = false;
        const result = await createTrustedHandler("playout:apply-rundown", () => ({ ok: true, applied: true, persisted: true }),
            { durable: true, status: () => [], flush: async () => { flushed = true; } })({});
        assert.equal(flushed, false); assert.equal(result.persisted, true);
    }
    await assert.rejects(createTrustedHandler("operation:save", () => ({ ok: true }),
        { durable: true, status: () => [], flush: async () => {}, isShuttingDown: () => true })({}), /concluindo/);
    {
        let flushed = false;
        const result = await createTrustedHandler("operation:get", () => ({ ok: true }),
            { durable: false, status: failedStatus, flush: async () => { flushed = true; throw diskError(); } })({});
        assert.deepEqual(result, { ok: true }); assert.equal(flushed, false, "Read-only channels never touch the disk barrier");
    }

    // 5. Real store: the database folder is a file, the background write fails
    //    first, and the next durable IPC must answer { ok:false } deterministically.
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "santtos-durable-ipc-"));
    const folder = path.join(root, "database");
    try {
        let model = { value: 1 };
        const store = openJsonStore(path.join(folder, "state.json"), () => model, { onError: () => {} });
        store.set(["value"], 1); await flushPersistence();
        fs.renameSync(folder, folder + ".held"); fs.writeFileSync(folder, "unavailable");
        model = { value: 2 }; store.set(["value"], 2);
        await assert.rejects(store.flush());
        assert.equal(persistenceStatus().length, 1, "The background write must have failed before the IPC");
        let ran = false;
        const handler = createTrustedHandler("settings:set-hashtag-style",
            () => { ran = true; model = { value: 3 }; store.set(["value"], 3); return { ok: true }; },
            { durable: true, status: persistenceStatus, flush: flushPersistence });
        const refused = await handler({});
        assert.equal(ran, false); assert.equal(refused.ok, false);
        assert.match(refused.error, /^Não foi possível confirmar a gravação: /);
        // Disk back: the same call rebuilds the store and confirms the write.
        fs.unlinkSync(folder); fs.renameSync(folder + ".held", folder);
        assert.deepEqual(await handler({}), { ok: true }); assert.equal(ran, true);
        assert.equal(persistenceStatus().length, 0);
        assert.equal(JSON.parse(fs.readFileSync(path.join(folder, "state.json"), "utf8")).value, 3);
    } finally {
        await closePersistence().catch(() => {});
        fs.rmSync(root, { recursive: true, force: true });
    }
    console.log("DURABLE IPC: pre-flush and post-flush disk faults answer ok:false; apply-rundown keeps applied/persisted");
})().catch(error => { console.error(error); process.exitCode = 1; });
