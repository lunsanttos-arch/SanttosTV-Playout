import { useEffect, useState } from "react";
import "./app-update-notice.css";

export interface AppUpdateStatus {
    state: "disabled" | "idle" | "checking" | "downloading" | "ready" | "error";
    version: string | null;
    percent: number | null;
    error: string | null;
}

// Corner notice for background updates. Only an operator click installs;
// downloading never interrupts PROGRAM.
export default function AppUpdateNotice() {
    const [status, setStatus] = useState<AppUpdateStatus | null>(null);
    const [installing, setInstalling] = useState(false);
    useEffect(() => {
        const unsubscribe = window.santtosAPI.onAppUpdateStatus(setStatus);
        window.santtosAPI.getAppUpdateStatus().then(setStatus).catch(() => setStatus(null));
        return unsubscribe;
    }, []);
    async function install() {
        setInstalling(true);
        try {
            const result = await window.santtosAPI.installAppUpdate();
            if (!result.ok) setInstalling(false);
        } catch { setInstalling(false); }
    }
    if (status?.state === "downloading") {
        return <aside className="app-update-notice" role="status">
            <strong>Baixando atualização {status.version}</strong>
            <progress max={100} value={status.percent ?? 0} aria-label="Download da atualização" />
            <span>{status.percent ?? 0}% · o PROGRAM continua no ar</span>
        </aside>;
    }
    if (status?.state === "ready") {
        return <aside className="app-update-notice ready" role="status">
            <strong>Atualização {status.version} pronta</strong>
            <span>Instale agora ou ela entra sozinha quando você fechar o SanTTos.</span>
            <button type="button" disabled={installing} onClick={() => void install()}>
                {installing ? "Encerrando o PROGRAM…" : "Instalar e reiniciar"}
            </button>
        </aside>;
    }
    return null;
}
