// Testa api/push.ts (fica em src/ porque todo arquivo em api/ vira função na Vercel).
import { beforeEach, describe, expect, it, vi } from 'vitest';

const enviados: { endpoint: string; payload: Record<string, string> }[] = [];
const mortos = new Set<string>();

vi.mock('web-push', () => ({
  default: {
    setVapidDetails: vi.fn(),
    sendNotification: vi.fn(async (sub: { endpoint: string }, payload: string) => {
      if (mortos.has(sub.endpoint)) throw Object.assign(new Error('gone'), { statusCode: 410 });
      enviados.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
    }),
  },
}));

const T = '11111111-1111-4111-8111-111111111111';
const P = '22222222-2222-4222-8222-222222222222';
const U = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const chamadas: string[] = [];

// Banco falso: responde às consultas REST que api/push.ts faz.
function rest(url: string, init?: RequestInit): Response {
  chamadas.push(`${init?.method ?? 'GET'} ${url}`);
  const q = decodeURIComponent(url);
  if (q.includes('/auth/v1/user')) {
    const ok = (init?.headers as Record<string, string>).Authorization === 'Bearer token-bom';
    return new Response(JSON.stringify(ok ? { id: U(1) } : {}), { status: ok ? 200 : 401 });
  }
  if (q.includes(`usuarios_app?parceiro_id=eq.${P}`))
    return Response.json([{ auth_id: U(5), status: 'ativo' }, { auth_id: U(6), status: 'inativo' }]);
  if (q.includes(`usuarios_app?titular_id=eq.${T}`))
    return Response.json([{ auth_id: U(1), status: 'ativo' }, { auth_id: U(2), status: null }]);
  if (q.includes(`titulares?id=eq.${T}`)) return Response.json([{ auth_id: U(1) }]);
  if (q.includes('push_inscricoes?auth_id=in.')) {
    const ids = q.match(/in\.\(([^)]*)\)/)![1].split(',');
    return Response.json(ids.flatMap((id) => [{ endpoint: `https://push/${id}`, p256dh: 'k', auth: 'a' }]));
  }
  if (init?.method === 'DELETE') return new Response(null, { status: 204 });
  return new Response('[]', { status: 404 });
}

beforeEach(() => {
  enviados.length = 0;
  chamadas.length = 0;
  mortos.clear();
  Object.assign(process.env, {
    SUPABASE_URL: 'https://db',
    SUPABASE_ANON_KEY: 'anon',
    SUPABASE_SERVICE_ROLE_KEY: 'service',
    VAPID_PUBLIC_KEY: 'pub',
    VAPID_PRIVATE_KEY: 'priv',
    PUSH_WEBHOOK_SECRET: 'segredo',
  });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => rest(url, init)));
});

const { GET, POST } = await import('../../api/push');

const webhook = (body: unknown, segredo = 'segredo') =>
  POST(new Request('https://x/api/push', { method: 'POST', headers: { 'x-push-secret': segredo }, body: JSON.stringify(body) }));

describe('api/push', () => {
  it('GET devolve a chave pública', async () => {
    expect(await (await GET()).json()).toEqual({ publicKey: 'pub' });
  });

  it('recusa webhook sem o segredo certo', async () => {
    const res = await webhook({ tabela: 'mi_notificacoes', registro: {} }, 'errado');
    expect(res.status).toBe(401);
    expect(enviados).toHaveLength(0);
  });

  it('notificação do titular vai para titular e família, com o link da notificação', async () => {
    const res = await webhook({
      tabela: 'mp_notificacoes',
      registro: { id: 'n1', titulo: 'Consulta amanhã', descricao: 'Às 14h', link: '/medicina-preventiva/receitas-consultas', titular_id: T },
    });
    expect(await res.json()).toMatchObject({ enviados: 2 });
    expect(enviados.map((e) => e.endpoint).sort()).toEqual([`https://push/${U(1)}`, `https://push/${U(2)}`]);
    expect(enviados[0].payload).toMatchObject({ titulo: 'Consulta amanhã', corpo: 'Às 14h', url: '/medicina-preventiva/receitas-consultas', tag: 'n1' });
  });

  it('notificação do parceiro vai só para a equipe ativa', async () => {
    await webhook({ tabela: 'parceiro_notificacoes', registro: { titulo: 'Novo sintoma', parceiro_id: P } });
    expect(enviados.map((e) => e.endpoint)).toEqual([`https://push/${U(5)}`]);
    expect(enviados[0].payload.url).toBe('/admin-parceiro');
  });

  it('nunca abre link de outro domínio', async () => {
    await webhook({ tabela: 'mi_notificacoes', registro: { titulo: 'x', link: 'https://golpe.com', auth_id: U(3) } });
    expect(enviados[0].payload.url).toBe('/melhor-idade');
  });

  it('remove aparelho que não existe mais (410)', async () => {
    mortos.add(`https://push/${U(3)}`);
    const res = await webhook({ tabela: 'mi_notificacoes', registro: { titulo: 'x', auth_id: U(3) } });
    expect(await res.json()).toMatchObject({ enviados: 0, removidos: 1 });
    expect(chamadas.some((c) => c.startsWith('DELETE') && c.includes('push_inscricoes'))).toBe(true);
  });

  it('teste só com sessão válida e vai para o próprio usuário', async () => {
    const teste = (token: string) =>
      POST(new Request('https://x/api/push', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: '{"teste":true}' }));
    expect((await teste('token-ruim')).status).toBe(401);
    expect(await (await teste('token-bom')).json()).toMatchObject({ enviados: 1 });
    expect(enviados[0].endpoint).toBe(`https://push/${U(1)}`);
  });
});
