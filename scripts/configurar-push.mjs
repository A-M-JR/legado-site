/**
 * Configura as notificações push (migration 029 + api/push.ts).
 *
 *   node scripts/configurar-push.mjs            # gera VAPID_* e PUSH_WEBHOOK_SECRET no .env (se faltarem)
 *   node scripts/configurar-push.mjs --vault    # também grava push_webhook_url/secret no Vault do Supabase
 *
 * Depois copie do .env para a Vercel (Settings → Environment Variables):
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, PUSH_WEBHOOK_SECRET
 *   + SUPABASE_SERVICE_ROLE_KEY (Supabase → Project Settings → API → service_role)
 * Os valores nunca são impressos aqui.
 */
import pg from "pg";
import webpush from "web-push";
import { randomBytes } from "crypto";
import { readFileSync, appendFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const envPath = join(root, ".env");
const lerEnv = () =>
    Object.fromEntries(
        (existsSync(envPath) ? readFileSync(envPath, "utf8") : "")
            .split(/\r?\n/)
            .filter((l) => l.trim() && !l.startsWith("#") && l.includes("="))
            .map((l) => {
                const i = l.indexOf("=");
                return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
            })
    );

let env = lerEnv();
const novas = [];
if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    const { publicKey, privateKey } = webpush.generateVAPIDKeys();
    novas.push(`VAPID_PUBLIC_KEY=${publicKey}`, `VAPID_PRIVATE_KEY=${privateKey}`);
}
if (!env.VAPID_SUBJECT) novas.push("VAPID_SUBJECT=mailto:contato@legadoeconforto.com.br");
if (!env.PUSH_WEBHOOK_SECRET) novas.push(`PUSH_WEBHOOK_SECRET=${randomBytes(32).toString("hex")}`);
if (!env.PUSH_WEBHOOK_URL) novas.push("PUSH_WEBHOOK_URL=https://legadoeconforto.com.br/api/push");

if (novas.length) {
    appendFileSync(envPath, `\n# Notificações push (scripts/configurar-push.mjs)\n${novas.join("\n")}\n`);
    console.log(`.env: adicionadas ${novas.map((l) => l.split("=")[0]).join(", ")}`);
    env = lerEnv();
} else {
    console.log(".env: chaves de push já existem (nada gerado).");
}

if (process.argv.includes("--vault")) {
    const ref = new URL(env.VITE_SUPABASE_URL).hostname.split(".")[0];
    const client = new pg.Client({
        connectionString: `postgresql://postgres.${ref}:${encodeURIComponent(env.SUPABASE_DB_PASSWORD)}@aws-0-sa-east-1.pooler.supabase.com:6543/postgres`,
        ssl: { rejectUnauthorized: false },
    });
    await client.connect();
    for (const [nome, valor] of [
        ["push_webhook_url", env.PUSH_WEBHOOK_URL],
        ["push_webhook_secret", env.PUSH_WEBHOOK_SECRET],
    ]) {
        const { rows } = await client.query("select id from vault.secrets where name = $1", [nome]);
        if (rows[0]) await client.query("select vault.update_secret($1, $2)", [rows[0].id, valor]);
        else await client.query("select vault.create_secret($1, $2)", [valor, nome]);
        console.log(`Vault: ${nome} ${rows[0] ? "atualizado" : "criado"}`);
    }
    await client.end();
}

console.log(
    "\nFalta na Vercel: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, PUSH_WEBHOOK_SECRET (copie do .env)" +
        " e SUPABASE_SERVICE_ROLE_KEY (painel do Supabase). Depois, faça um novo deploy."
);
