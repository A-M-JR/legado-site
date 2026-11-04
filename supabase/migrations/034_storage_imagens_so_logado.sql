-- 034: as regras do bucket "imagens" consultam public.dependentes, que o visitante (anon) não pode
-- ler. O Postgres avalia todas as regras do storage juntas, então qualquer envio de arquivo de um
-- visitante (página pública de recordação, mensagem da família) falhava com
-- "permission denied for table dependentes" (último envio de visitante que deu certo: 27/03/2026).
--
-- Essas regras só funcionam para quem está logado (comparam auth.uid()), então restringi-las ao
-- papel "authenticated" não muda nada para quem tem login e destrava o visitante.
-- Não altera nenhum arquivo nem dado.

ALTER POLICY "Acessar tudo -> Imagens vmbdr4_0" ON storage.objects TO authenticated;
ALTER POLICY "Acessar tudo -> Imagens vmbdr4_1" ON storage.objects TO authenticated;
ALTER POLICY "Acessar tudo -> Imagens vmbdr4_2" ON storage.objects TO authenticated;
ALTER POLICY "Acessar tudo -> Imagens vmbdr4_3" ON storage.objects TO authenticated;
