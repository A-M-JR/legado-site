// Link compartilhável de homenagem (/n/:id → /api/nota?id=:id via vercel.json).
// Robôs de preview (WhatsApp, Facebook, Telegram…) não executam JS, então
// devolvemos um HTML mínimo com as meta tags OG do homenageado e
// redirecionamos o visitante humano para a página React.

// Direto no www: o domínio sem www responde 308 para o www, e cada salto a mais é um ponto de falha
// no navegador interno do WhatsApp/Instagram no celular (e o robô do preview também segue o redirect).
const SITE_URL = "https://www.legadoeconforto.com.br";
const FALLBACK_IMAGE = `${SITE_URL}/logo-ilc.png`;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Homenageado = {
    nome: string;
    data_nascimento: string | null;
    data_falecimento: string | null;
    imagem_url: string | null;
    falecido: boolean | null;
};

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

// A base tem datas em ISO (yyyy-MM-dd) e em dd/MM/yyyy; datas inválidas são omitidas.
function formatBR(date: string | null): string {
    const iso = date?.match(/^(\d{4})-(\d{2})-(\d{2})/);
    const br = date?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    const [d, m, y] = iso ? [iso[3], iso[2], iso[1]] : br ? [br[1], br[2], br[3]] : [];
    if (!d || !m || !y || Number(m) < 1 || Number(m) > 12 || Number(d) < 1 || Number(d) > 31) return "";
    return `${d}/${m}/${y}`;
}

type Cerimonia = { tipo?: string; local?: string; data?: string; hora?: string };

async function selectFirst<T>(table: string, query: string): Promise<T | null> {
    const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
    const key = process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;
    if (!url || !key) {
        console.error("[nota] SUPABASE_URL/SUPABASE_ANON_KEY ausentes no ambiente da função");
        return null;
    }
    const res = await fetch(`${url}/rest/v1/${table}?${query}&limit=1`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as T[];
    return rows[0] ?? null;
}

async function fetchHomenageado(id: string): Promise<Homenageado | null> {
    const query = `id=eq.${id}&select=nome,data_nascimento,data_falecimento,imagem_url,falecido`;
    const pessoa =
        (await selectFirst<Homenageado>("dependentes", query)) ??
        (await selectFirst<Homenageado>("titulares", query));
    // Nomes com espaços sobrando ("Maria Antonia ") ficam feios no título do preview.
    return pessoa ? { ...pessoa, nome: (pessoa.nome ?? "").replace(/\s+/g, " ").trim() } : null;
}

type Nota = { frase: string | null; cerimonias: Cerimonia[] };

async function fetchNota(id: string): Promise<Nota> {
    const nota = await selectFirst<Nota>("notas_falecimento", `homenageado_id=eq.${id}&select=frase,cerimonias`);
    return { frase: nota?.frase ?? null, cerimonias: Array.isArray(nota?.cerimonias) ? nota.cerimonias : [] };
}

/** Hash curto (FNV-1a) dos dados que aparecem na imagem: muda a URL quando a família edita. */
function versao(valor: unknown): string {
    let h = 0x811c9dc5;
    for (const ch of JSON.stringify(valor)) {
        h ^= ch.codePointAt(0)!;
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36);
}

function renderHtml(targetUrl: string, title: string, description: string, image: string): string {
    const t = escapeHtml(title);
    const d = escapeHtml(description);
    const i = escapeHtml(image);
    const u = escapeHtml(targetUrl);
    return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${t}</title>
<meta name="description" content="${d}" />
<meta property="og:type" content="article" />
<meta property="og:site_name" content="Instituto Legado e Conforto" />
<meta property="og:locale" content="pt_BR" />
<meta property="og:url" content="${u}" />
<meta property="og:title" content="${t}" />
<meta property="og:description" content="${d}" />
<meta property="og:image" content="${i}" />
<meta property="og:image:secure_url" content="${i}" />${
        image.includes("/api/og")
            ? `
<meta property="og:image:type" content="image/png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />`
            : ""
    }
<meta property="og:image:alt" content="${t}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${t}" />
<meta name="twitter:description" content="${d}" />
<meta name="twitter:image" content="${i}" />
<link rel="canonical" href="${u}" />
<meta http-equiv="refresh" content="0;url=${u}" />
</head>
<body>
<script>location.replace(${JSON.stringify(targetUrl)});</script>
<p><a href="${u}">Continuar para a homenagem</a></p>
</body>
</html>`;
}

function renderNaoEncontrada(): string {
    return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Homenagem não encontrada — Instituto Legado e Conforto</title>
<meta name="robots" content="noindex" />
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;background:#f6f1e8;font-family:Georgia,serif;color:#4a5d54;text-align:center}
main{max-width:420px;background:#fdfaf5;border:1.5px solid #e8dcc6;border-radius:24px;padding:32px 24px}
h1{margin:0 0 12px;font-size:22px;color:#2f6b5c}
p{margin:0 0 20px;line-height:1.5}
a{display:inline-block;background:#2f6b5c;color:#fff;text-decoration:none;font-family:system-ui,sans-serif;font-weight:700;padding:12px 20px;border-radius:14px}
</style>
</head>
<body>
<main>
<h1>Homenagem não encontrada</h1>
<p>O link pode estar incompleto (às vezes o WhatsApp corta o final) ou a homenagem foi removida. Confira com quem enviou o link.</p>
<a href="${SITE_URL}">Ir para o Instituto Legado e Conforto</a>
</main>
</body>
</html>`;
}

/**
 * Aceita o UUID inteiro ou o link curto "nome-da-pessoa-69675667" (8 primeiros hex do id).
 * O prefixo vira um intervalo de UUIDs (uuid compara na mesma ordem do texto hex), então não
 * precisa de coluna nova nem RPC. Prefixo ambíguo (2+ pessoas) não resolve, para nunca abrir a pessoa errada.
 */
async function resolverId(parametro: string): Promise<string | null> {
    if (UUID_RE.test(parametro)) return parametro.toLowerCase();
    const prefixo = parametro.toLowerCase().match(/(?:^|-)([0-9a-f]{8})$/)?.[1];
    if (!prefixo) return null;

    const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
    const key = process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;
    if (!url || !key) return null;
    const faixa = `id=gte.${prefixo}-0000-0000-0000-000000000000&id=lte.${prefixo}-ffff-ffff-ffff-ffffffffffff&select=id&limit=2`;
    const encontrados: string[] = [];
    for (const table of ["dependentes", "titulares"]) {
        const res = await fetch(`${url}/rest/v1/${table}?${faixa}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
        if (res.ok) encontrados.push(...((await res.json()) as { id: string }[]).map((r) => r.id));
    }
    return encontrados.length === 1 ? encontrados[0] : null;
}

export async function GET(request: Request): Promise<Response> {
    const parametro = new URL(request.url).searchParams.get("id")?.trim() ?? "";
    const id = await resolverId(parametro).catch(() => null);
    if (!id) {
        // Antes ia para a home sem explicação; quem recebeu um link quebrado achava que o site estava errado.
        return new Response(renderNaoEncontrada(), {
            status: 404,
            headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, s-maxage=60" },
        });
    }

    const [pessoa, nota] = await Promise.all([
        fetchHomenageado(id).catch(() => null),
        fetchNota(id).catch((): Nota => ({ frase: null, cerimonias: [] })),
    ]);
    const cerimonias = nota.cerimonias;
    const targetUrl = pessoa?.falecido ? `${SITE_URL}/nota/${id}` : `${SITE_URL}/recordacoes-publicas/${id}`;

    let title = "Homenagem — Instituto Legado e Conforto";
    let description = "Deixe uma mensagem de carinho e conforto para a família.";
    let image = FALLBACK_IMAGE;

    if (pessoa) {
        const nasc = formatBR(pessoa.data_nascimento);
        const fal = formatBR(pessoa.data_falecimento);
        const datas = [nasc && `★ ${nasc}`, fal && `✝ ${fal}`].filter(Boolean).join("  ");

        title = pessoa.falecido ? `Nota de Falecimento - ${pessoa.nome}` : `Homenagem a ${pessoa.nome}`;
        const velorio = cerimonias.find((c) => c.tipo === "Velório") ?? cerimonias[0];
        const velorioTexto = velorio?.local
            ? ` ${velorio.tipo ?? "Cerimônia"}: ${velorio.local}${velorio.data ? `, ${formatBR(velorio.data)}` : ""}${velorio.hora ? ` às ${velorio.hora}` : ""}.`
            : "";
        description = pessoa.falecido
            ? `Lamentamos informar o falecimento de ${pessoa.nome}${fal ? ` em ${fal}` : ""}.${velorioTexto} Deixe sua mensagem de condolências para a família.`
            : `Deixe uma recordação especial para ${pessoa.nome}.`;
        if (datas) description = `${datas} · ${description}`;
        // Card 1200×630 no visual do memorial (api/og.ts).
        image = `${SITE_URL}/api/og?id=${id}&v=${versao([pessoa, nota.frase, cerimonias[0] ?? null])}`;
    }

    return new Response(renderHtml(targetUrl, title, description, image), {
        headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "public, s-maxage=300, stale-while-revalidate=86400",
            // Diagnóstico: diz só se as variáveis existem (nunca o valor).
            "X-Legado-Env": (process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL) ? "ok" : "ausente",
        },
    });
}
