"use strict";

const APPLY_RUNDOWN = "playout:apply-rundown";

function persistenceFailure(channel, error, applied) {
    const message = error?.message || String(error);
    if (channel !== APPLY_RUNDOWN) return { ok: false, error: "Não foi possível confirmar a gravação: " + message };
    if (applied) return { ok: false, applied: true, persisted: false,
        error: "A fila foi atualizada em memória, mas não foi possível confirmar a gravação. Verifique o disco: " + message };
    return { ok: false, applied: false, persisted: false, error: "Não foi possível confirmar a gravação: " + message };
}

/**
 * Wraps an IPC listener so durable channels never report success without a
 * confirmed write and never surface a raw disk error as a thrown IPC failure.
 * Listener errors (validation, rejected publication) still reject as before.
 */
function createTrustedHandler(channel, listener, { durable, flush, status, isShuttingDown = () => false,
    onResult = () => {} }) {
    return async (event, ...args) => {
        if (durable && isShuttingDown()) throw Error("O aplicativo está concluindo as gravações.");
        if (durable && status().length) {
            // A background write already failed: rebuild the stores before the
            // listener mutates anything. If the disk is still unavailable,
            // nothing ran, so answer the refusal instead of throwing.
            try { await flush({ retry: true }); }
            catch (error) { return persistenceFailure(channel, error, false); }
        }
        const result = await listener(event, ...args);
        onResult(result);
        if (!durable) return result;
        const confirmable = result && typeof result === "object" && !Array.isArray(result) && Object.hasOwn(result, "ok");
        if (result?.ok !== false && !(channel === APPLY_RUNDOWN && result?.persisted === true)) {
            try { await flush(); }
            catch (error) {
                if (!confirmable) throw error;
                return persistenceFailure(channel, error, channel === APPLY_RUNDOWN && result.applied);
            }
        }
        if (channel === APPLY_RUNDOWN && result?.ok === true) result.persisted = true;
        return result;
    };
}

module.exports = { createTrustedHandler, persistenceFailure };
