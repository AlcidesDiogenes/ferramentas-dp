# Conferência de hora extra e DSR — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (execução nesta sessão).

**Goal:** a conferência da folha mensal aponta hora extra e DSR pagos a menor.

**Architecture:** cálculo puro em `calculos-folha.js`; verbas em `verbas-config.js`; checagens no auditor mensal; um campo na tela.

**Tech Stack:** JavaScript vanilla, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-29-conferencia-he-dsr-design.md`

## Global Constraints

- Dinheiro em centavos inteiros (BigInt no rateio), um arredondamento meio-para-cima por valor.
- Tolerância: só acusa quando o pago fica mais de R$ 0,05 abaixo.
- Só dados fictícios em testes e documentos. Sem commit sem pedido do usuário.

## Review Focus

- Hora extra sem percentual na descrição: alerta "não conferida".
- Cadastro sem salário ou sem horas mensais: alerta, nunca piso zero aprovado.
- Competência ausente e campo vazio: alerta, sem chutar calendário.
- Dois percentuais de hora extra no mesmo colaborador: piso soma os dois.
- Campo de repousos inválido: não processa e avisa.

### Task 1: Cálculo (`js/simuladores/calculos-folha.js`)

**Produces:** `calcularPascoa(ano): Date` (movida de `dias-uteis.js`, que passa a importar); `contarRepousosMes(ano, mes): {repousos, diasUteis, diasMes}`; `calcularDsrVariavel(valor, repousos, diasUteis): number`; `calcularPisoHoraExtra({salarioMensal, hrsMensais, comissao, itens:[{horas, percentual}]}): {piso, referencia} | null`.

- [ ] Testes em `tests/calculos-folha.test.js`: dez/2026 = 5/26; nov/2026 = 7/23 (15/11 é domingo); abr/2026 conta Sexta-feira Santa (03/04); fev/2026 = 4/24; `calcularDsrVariavel(1260, 5, 26) === 242.31`; piso do exemplo do spec = 77.91 e referência = 102.15; dois percentuais; `hrsMensais: 0` devolve `null`.
- [ ] Ver falhar, implementar, ver passar.

### Task 2: Verbas e auditor

**Consumes:** Task 1. **Produces:** `configUsuario.diasRepouso?: number`; ids `comissao` (050), `dsr_comissao` (054), `hora_extra` (181), `dsr_hora_extra` (209); resultado com `repousoDsr: {repousos, diasUteis, origem} | null`.

- [ ] Testes em `tests/conferencia-totvs.test.js`: ok quando pago a mais; erro de DSR (1/6) em comissão e HE; comissão sem DSR; HE abaixo do piso; HE sem percentual; sem competência; `diasRepouso: 7` muda o esperado; horista.
- [ ] Ver falhar; em `verbas-config.js`, excluir `DSR` e `MED` dos padrões de comissão e hora extra; checagens "Hora Extra (piso legal)", "DSR sobre Comissão", "DSR sobre Hora Extra" em `gper106-mensal-auditor.js`; ver passar.

### Task 3: Tela, cache e documentação

- [ ] `pages/totvs/conferencia-folha.html`: campo `input-repouso` "Dias de repouso no mês (domingos + feriados)".
- [ ] `conferencia-folha.js`: passar `diasRepouso`; recusar não inteiro, negativo ou ≥ 31 (o auditor recusa ≥ dias do mês com alerta).
- [ ] `sw.js`: versão 1.0.50. `README.md`: parágrafo sobre as checagens e as fontes.
- [ ] `npm test` inteiro; preview em claro e escuro com PDF fictício.
