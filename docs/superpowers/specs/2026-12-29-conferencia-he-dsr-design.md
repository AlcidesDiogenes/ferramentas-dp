# Conferência de hora extra e DSR na folha mensal TOTVS

Data: 2026-12-29 · Situação: aguardando aprovação · Todos os valores abaixo são fictícios.

## Objetivo

A conferência da folha mensal (SIGA/GPER106) passa a apontar hora extra e DSR
pagos **a menor**, tanto sobre comissão quanto sobre hora extra.

## Abordagens

| Abordagem | O que ganha | O que perde |
|---|---|---|
| **Campo ajustável (escolhida pelo usuário)** | Preenche sozinho e aceita feriado local e folga extra | Um campo a mais na tela |
| Calendário fixo | Nada para digitar | Ignora feriado municipal e o segundo repouso |
| Esperar a CCT | Sem retrabalho | A folha segue sem conferência |

## Regras

### Dias de repouso no mês

- Novo campo na tela: **"Dias de repouso no mês (domingos + feriados)"**.
- Vazio: calculado pela competência do PDF (domingos + feriados nacionais:
  01/01, Sexta-feira Santa, 21/04, 01/05, 07/09, 12/10, 02/11, 15/11, 20/11,
  25/12). Feriado em domingo conta uma vez. Carnaval e Corpus Christi não
  entram: acrescente pelo campo quando forem feriado local.
- Dias úteis = dias do mês − dias de repouso (sábado conta como útil).
- O resultado mostra o número usado e de onde veio.
- Valor inválido (negativo, decimal, maior ou igual aos dias do mês) não processa.

### DSR

`DSR esperado = valor variável × repousos ÷ dias úteis`, separado para comissão
e para hora extra.

- Erro só quando o pago fica mais de R$ 0,05 abaixo. Pago a mais passa.
- Variável sem a verba de DSR correspondente: erro.
- Base: prática usual sobre a Lei 605/49, art. 7º; Súmulas 27 e 172 do TST.

### Hora extra (piso legal)

- Parte fixa: `salário ÷ horas mensais × (1 + adicional) × horas`.
- Parte comissão: `comissão ÷ (horas mensais + horas extras) × adicional × horas`
  (Súmula 340 e OJ 397 do TST: só o adicional).
- Horista: a parte fixa usa o salário-hora do cadastro.
- O adicional vem da descrição da verba (ex.: "H.EXTRA 55%"). Sem percentual na
  descrição: alerta "não conferida".
- Erro só quando o pago fica abaixo do piso. A mensagem mostra também o valor
  pela fórmula "(salário + comissão) ÷ horas mensais", para comparação.

Exemplo: salário 2.200,00, comissão 1.260,00, 210 h, 4 h a 55%, 5 repousos em 26
dias úteis. Piso da hora extra 77,91; DSR da comissão 242,31; DSR de uma hora
extra paga de 102,15 é 19,64.

## Onde fica

- Funções puras de feriados, piso da hora extra e DSR em
  `js/simuladores/calculos-folha.js`, em centavos inteiros.
- Verbas de comissão (050), DSR de comissão (054), hora extra (181) e DSR de
  hora extra (209) em `verbas-config.js`, com código ajustável.
- Checagens no auditor mensal; campo na tela de conferência.
- Cache do `sw.js` atualizado; seção no README.
- Testes unitários e do auditor com dados fictícios: mês com feriado em domingo,
  Sexta-feira Santa, fevereiro, mais de um percentual de hora extra, comissão sem
  DSR, horista, pagamento a mais, centavo de arredondamento.

## Fora do escopo

Folhas de adiantamento e 13º; médias em férias; regras de CCT; contar o segundo
repouso da EC 141/2026 automaticamente (o texto das portarias não foi lido: quem
quiser contá-lo informa no campo).

## Pendências

- CCT: percentual de hora extra, DSR fixo de 1/6, sábado.
- Portarias MTE 2.041/2026 e alterações: texto oficial não lido.
