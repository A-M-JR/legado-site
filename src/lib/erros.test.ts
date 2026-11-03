import { describe, it, expect } from 'vitest';
import { MSG_ERRO_GENERICO, mensagemErro, traduzirErro } from './erros';

describe('traduzirErro', () => {
  it('traduz erros comuns do Supabase Auth', () => {
    expect(traduzirErro('User already registered')).toMatch(/já está cadastrado/);
    expect(traduzirErro('Invalid login credentials')).toBe('E-mail ou senha incorretos.');
    expect(traduzirErro('Password should be at least 6 characters.')).toBe('A senha precisa ter pelo menos 6 caracteres.');
    expect(traduzirErro('For security purposes, you can only request this after 42 seconds.')).toMatch(/aguarde 42 segundos/);
  });

  it('traduz erros do banco e de rede', () => {
    expect(traduzirErro('duplicate key value violates unique constraint "titulares_cpf_key"')).toMatch(/já existe/);
    expect(traduzirErro('new row violates row-level security policy for table "x"')).toMatch(/permissão/);
    expect(traduzirErro('TypeError: Failed to fetch')).toMatch(/Sem conexão/);
  });

  it('mantém o prefixo de contexto (nome do arquivo)', () => {
    expect(traduzirErro('foto.jpg: Payload too large')).toBe('foto.jpg: Arquivo grande demais.');
    expect(traduzirErro('Falha no upload: The object exceeded the maximum allowed size')).toBe('Falha no upload: Arquivo grande demais.');
    expect(traduzirErro('TypeError: Failed to fetch')).toMatch(/^Sem conexão/);
  });

  it('troca inglês desconhecido por mensagem genérica', () => {
    expect(traduzirErro('Something unexpected happened in the request')).toBe(MSG_ERRO_GENERICO);
    expect(traduzirErro('Não foi possível salvar o arquivo.')).toBe('Não foi possível salvar o arquivo.');
  });

  it('mantém mensagens já em português', () => {
    expect(traduzirErro('CPF já cadastrado.')).toBe('CPF já cadastrado.');
  });
});

describe('mensagemErro', () => {
  it('aceita Error, objeto com message, string e vazio', () => {
    expect(mensagemErro(new Error('Invalid login credentials'))).toBe('E-mail ou senha incorretos.');
    expect(mensagemErro({ message: 'User already registered' })).toMatch(/já está cadastrado/);
    expect(mensagemErro(null, 'Falhou.')).toBe('Falhou.');
  });
});
