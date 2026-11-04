import { supabase } from "@/lib/supabaseClient";
import { mensagemErro } from "@/lib/erros";

// Notificações push no celular (PWA). Servidor: api/push.ts; banco: migration 029.

export type EstadoPush =
    | "indisponivel" // navegador sem suporte
    | "instalar-ios" // iPhone/iPad: só funciona com o site adicionado à Tela de Início
    | "bloqueado" // a pessoa negou a permissão; só dá para liberar nas configurações do navegador
    | "desativado"
    | "ativado";

export function ehIOS(): boolean {
    return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function rodandoComoApp(): boolean {
    return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function suportaPush(): boolean {
    return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export function registrarServiceWorker(): void {
    if (!("serviceWorker" in navigator)) return;
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("/sw.js").catch((erro) => console.warn("[push] service worker", erro));
    });
}

async function inscricaoAtual(): Promise<PushSubscription | null> {
    const reg = await navigator.serviceWorker.getRegistration();
    return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function estadoPush(): Promise<EstadoPush> {
    if (ehIOS() && !rodandoComoApp()) return "instalar-ios";
    if (!suportaPush()) return "indisponivel";
    if (Notification.permission === "denied") return "bloqueado";
    if (Notification.permission !== "granted") return "desativado";
    return (await inscricaoAtual()) ? "ativado" : "desativado";
}

function chaveParaBytes(base64Url: string): Uint8Array {
    const base64 = (base64Url + "=".repeat((4 - (base64Url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
    return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

/** Pede permissão, inscreve o aparelho e salva no Supabase. Precisa ser chamado num toque/clique. */
export async function ativarPush(): Promise<void> {
    if (!suportaPush()) throw new Error("Este navegador não recebe notificações.");

    const permissao = await Notification.requestPermission();
    if (permissao !== "granted") {
        throw new Error("Permissão negada. Para receber avisos, libere as notificações deste site nas configurações do navegador.");
    }

    const res = await fetch("/api/push");
    if (!res.ok) throw new Error("Notificações ainda não estão configuradas no servidor.");
    const { publicKey } = (await res.json()) as { publicKey: string };

    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    let inscricao = await reg.pushManager.getSubscription();
    // Inscrição feita com outra chave (troca de VAPID) não recebe mais nada: refaz.
    const chaveAtual = inscricao?.options.applicationServerKey;
    if (inscricao && chaveAtual && btoa(String.fromCharCode(...new Uint8Array(chaveAtual))) !== btoa(String.fromCharCode(...chaveParaBytes(publicKey)))) {
        await inscricao.unsubscribe();
        inscricao = null;
    }
    inscricao ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(publicKey) });

    const dados = inscricao.toJSON();
    const { error } = await supabase.rpc("push_registrar", {
        p_endpoint: dados.endpoint,
        p_p256dh: dados.keys?.p256dh,
        p_auth: dados.keys?.auth,
        p_user_agent: navigator.userAgent,
    });
    if (error) {
        // Sem registro no servidor nada chega: desfaz a inscrição para o cartão não mostrar "ativados".
        await inscricao.unsubscribe().catch(() => undefined);
        throw new Error(mensagemErro(error, "Não foi possível ativar as notificações. Tente novamente."));
    }
}

export async function desativarPush(): Promise<void> {
    const inscricao = await inscricaoAtual();
    if (!inscricao) return;
    await supabase.rpc("push_remover", { p_endpoint: inscricao.endpoint });
    await inscricao.unsubscribe();
}

/** Ao sair da conta: o aparelho para de receber avisos da pessoa que saiu. */
export async function esquecerAparelho(): Promise<void> {
    try {
        // Com limite: se o service worker ou a rede travarem, o "Sair" não pode ficar preso aqui.
        await Promise.race([desativarPush(), new Promise((resolve) => setTimeout(resolve, 3000))]);
    } catch {
        // sem push neste aparelho
    }
}

export async function enviarTestePush(): Promise<void> {
    const {
        data: { session },
    } = await supabase.auth.getSession();
    if (!session) throw new Error("Entre na sua conta para testar.");
    const res = await fetch("/api/push", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ teste: true }),
    });
    if (!res.ok) {
        const corpo = (await res.json().catch(() => ({}))) as { erro?: string };
        throw new Error(mensagemErro(corpo.erro, "Não foi possível enviar o teste."));
    }
}
