/**
 * Marca quais itens da spec um eval prova. Não faz nada em runtime: serve para o
 * scripts/check_spec_coverage.py, que lê as chamadas a esta função no texto dos evals.
 *
 * Uso: chame dentro de cada it(), passando os IDs da spec do módulo (ex.: o primeiro
 * comportamento da spec é "B" seguido de 1). Para um item de outro módulo, prefixe com
 * o nome do módulo e dois-pontos. Veja o README.md do template, seção "Convenções".
 *
 * Evals que precisam de um Edge real ficam em arquivos *.browser.eval.ts
 * (pulados quando PHOENIX_FAST=1).
 *
 * Atenção: não escreva IDs de exemplo neste arquivo; o verificador os leria como referências.
 */
export function covers(..._itens: string[]): void {}
