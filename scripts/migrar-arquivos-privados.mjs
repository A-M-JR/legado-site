/**
 * LGPD (migration 036): copia fotos de receita e contratos dos buckets públicos para os privados
 * e troca a URL pública salva no banco pelo caminho no bucket privado.
 *
 * - Não apaga nada: os originais ficam nos buckets públicos.
 * - Antes de trocar, guarda a URL antiga em _lgpd_backup_urls.
 * - Pode rodar de novo: só mexe em linhas que ainda têm URL pública.
 *
 * Uso: node scripts/migrar-arquivos-privados.mjs [--simular | --reverter]
 *   --simular  só mostra o que faria.
 *   --reverter devolve as URLs públicas antigas (de _lgpd_backup_urls) nas linhas que ainda têm o
 *              caminho trocado por este script. Não apaga as cópias nem o backup.
 * Requer no .env: VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_DB_PASSWORD.
 */
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { readFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SIMULAR = process.argv.includes("--simular");
const REVERTER = process.argv.includes("--reverter");
const FLAGS = new Set(["--simular", "--reverter"]);
const desconhecida = process.argv.slice(2).find((a) => !FLAGS.has(a));
if (desconhecida) {
    console.error(`Opção desconhecida: ${desconhecida}. Use --simular ou --reverter.`);
    process.exit(1);
}

function loadEnv() {
    const path = join(root, ".env");
    if (!existsSync(path)) return {};
    return Object.fromEntries(
        readFileSync(path, "utf8")
            .split("\n")
            .filter((l) => l.trim() && !l.startsWith("#") && l.includes("="))
            .map((l) => {
                const i = l.indexOf("=");
                return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
            })
    );
}

const env = loadEnv();
const supabaseUrl = env.VITE_SUPABASE_URL || env.SUPABASE_URL;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
const dbPassword = env.SUPABASE_DB_PASSWORD;
if (!supabaseUrl || !serviceKey || !dbPassword) {
    console.error("Faltam VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY ou SUPABASE_DB_PASSWORD no .env");
    process.exit(1);
}

const ref = new URL(supabaseUrl).hostname.split(".")[0];
const connectionString =
    env.DATABASE_URL ||
    `postgresql://postgres.${ref}:${encodeURIComponent(dbPassword)}@aws-0-sa-east-1.pooler.supabase.com:6543/postgres`;

const storage = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } }).storage;

/** Cada grupo: de qual tabela/coluna e bucket público para qual bucket privado. */
const GRUPOS = [
    {
        tabela: "mi_receitas",
        coluna: "foto_url",
        donoColuna: "titular_id",
        origem: "titulares",
        destino: "mp-arquivos",
        caminho: (dono, nome) => `${dono}/receitas-mi/${nome}`,
    },
    {
        tabela: "mp_receitas",
        coluna: "foto_url",
        donoColuna: "titular_id",
        origem: "titulares",
        destino: "mp-arquivos",
        caminho: (dono, nome) => `${dono}/receitas-mp/${nome}`,
    },
    {
        tabela: "parceiros",
        coluna: "contrato_url",
        donoColuna: "id",
        origem: "parceiros-contratos",
        destino: "parceiros-contratos-privado",
        caminho: (dono, nome) => `${dono}/${nome}`,
    },
];

/** ".../object/public/<bucket>/<caminho>?t=..." -> "<caminho>" */
function caminhoPublico(url, bucket) {
    const marca = `/object/public/${bucket}/`;
    const i = url.indexOf(marca);
    if (i < 0) return null;
    return decodeURIComponent(url.slice(i + marca.length).split("?")[0].split("#")[0]);
}

async function copiar(grupo, origemPath, destinoPath) {
    const { data: existe } = await storage
        .from(grupo.destino)
        .list(destinoPath.split("/").slice(0, -1).join("/"), { search: destinoPath.split("/").pop() });
    if (existe?.some((o) => o.name === destinoPath.split("/").pop())) return "já existia";

    const { data: blob, error: errBaixar } = await storage.from(grupo.origem).download(origemPath);
    if (errBaixar || !blob) throw new Error(`baixar ${grupo.origem}/${origemPath}: ${errBaixar?.message}`);

    const { error: errEnviar } = await storage.from(grupo.destino).upload(destinoPath, blob, {
        contentType: blob.type || undefined,
        upsert: false,
    });
    if (errEnviar) throw new Error(`enviar ${grupo.destino}/${destinoPath}: ${errEnviar.message}`);
    return `copiado (${blob.size} bytes)`;
}

async function main() {
    const db = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } });
    await db.connect();
    let falhas = 0;

    if (REVERTER) {
        try {
            for (const g of GRUPOS) {
                const { rowCount } = await db.query(
                    `UPDATE ${g.tabela} t SET ${g.coluna} = b.valor_antigo
                     FROM _lgpd_backup_urls b
                     WHERE b.tabela = $1 AND b.coluna = $2 AND b.linha_id = t.id
                       AND t.${g.coluna} = b.valor_novo`,
                    [g.tabela, g.coluna]
                );
                console.log(`${g.tabela}.${g.coluna}: ${rowCount} linha(s) de volta à URL pública`);
            }
        } finally {
            await db.end();
        }
        return;
    }

    try {
        for (const g of GRUPOS) {
            const { rows } = await db.query(
                `SELECT id, ${g.donoColuna} AS dono, ${g.coluna} AS url FROM ${g.tabela}
                 WHERE ${g.coluna} LIKE $1`,
                [`%/object/public/${g.origem}/%`]
            );
            console.log(`\n${g.tabela}.${g.coluna}: ${rows.length} com URL pública`);

            for (const r of rows) {
                const origemPath = caminhoPublico(r.url, g.origem);
                if (!origemPath || !r.dono) {
                    console.log(`  ✗ ${r.id}: sem caminho ou sem dono, pulado`);
                    falhas++;
                    continue;
                }
                const destinoPath = g.caminho(r.dono, origemPath.split("/").pop());

                if (SIMULAR) {
                    console.log(`  • ${r.id}: ${g.origem}/${origemPath} -> ${g.destino}/${destinoPath}`);
                    continue;
                }

                try {
                    const resultado = await copiar(g, origemPath, destinoPath);
                    await db.query("BEGIN");
                    await db.query(
                        `INSERT INTO _lgpd_backup_urls (tabela, linha_id, coluna, valor_antigo, valor_novo)
                         VALUES ($1, $2, $3, $4, $5)
                         ON CONFLICT (tabela, linha_id, coluna) DO NOTHING`,
                        [g.tabela, r.id, g.coluna, r.url, destinoPath]
                    );
                    // Só troca se ninguém mudou a linha enquanto o script rodava.
                    const upd = await db.query(
                        `UPDATE ${g.tabela} SET ${g.coluna} = $1 WHERE id = $2 AND ${g.coluna} = $3`,
                        [destinoPath, r.id, r.url]
                    );
                    await db.query("COMMIT");
                    console.log(`  ✓ ${r.id}: ${resultado}${upd.rowCount ? "" : " (linha mudou, URL não trocada)"}`);
                } catch (e) {
                    await db.query("ROLLBACK").catch(() => {});
                    console.log(`  ✗ ${r.id}: ${e.message}`);
                    falhas++;
                }
            }
        }
    } finally {
        await db.end();
    }

    console.log(SIMULAR ? "\nSimulação: nada foi alterado." : `\nConcluído. Falhas: ${falhas}`);
    if (falhas) process.exit(1);
}

main().catch((e) => {
    console.error("Erro:", e.message);
    process.exit(1);
});
