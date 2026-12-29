// js/simuladores/calculos-folha.js
//
// Núcleo de cálculos de folha de pagamento (CLT) compartilhado por todos os
// simuladores e utilidades. Funções puras: recebem number/Date, devolvem
// number/boolean/object — nunca tocam o DOM. Isso permite testar o cálculo em
// Node puro (ver tests/calculos-folha.test.js) sem precisar de navegador, e
// evita que a mesma regra de negócio seja reimplementada (e divirja) em cada
// arquivo que precisa dela.
//
// Antes de reimplementar qualquer cálculo de avos, INSS, IRRF ou aviso prévio
// em um novo simulador, importe daqui.

import {
    TABELA_INSS,
    TABELA_IRRF,
    TETO_INSS,
    VALOR_DEDUCAO_DEPENDENTE,
    DESCONTO_SIMPLIFICADO,
    TABELA_REDUCAO_MENSAL
} from './tabelas.js';

// ==========================================
// TEMPO DE SERVIÇO / AVISO PRÉVIO E PROJEÇÃO DE DATAS
// ==========================================

/**
 * Anos completos entre duas datas (considera o dia/mês de aniversário).
 */
export function calcularAnosCompletos(dataInicio, dataFim) {
    let anos = dataFim.getFullYear() - dataInicio.getFullYear();
    const m = dataFim.getMonth() - dataInicio.getMonth();
    if (m < 0 || (m === 0 && dataFim.getDate() < dataInicio.getDate())) {
        anos--;
    }
    return Math.max(0, anos);
}

/**
 * Dias de aviso prévio proporcional (Lei 12.506/2011): 30 dias + 3 dias por
 * ano completo de serviço, limitado a 90 dias.
 */
export function calcularAvisoPrevioProporcional(dataInicio, dataFim) {
    const anos = calcularAnosCompletos(dataInicio, dataFim);
    return Math.min(90, 30 + (anos * 3));
}

/**
 * Diferença exata em anos, meses e dias entre duas datas de calendário.
 * Se `incluirUltimoDia` for true, o dia final é contado de forma inclusiva.
 */
export function calcularDiferencaExata(dataInicio, dataFim, incluirUltimoDia = false) {
    const inicio = new Date(dataInicio);
    const fim = new Date(dataFim);

    if (fim < inicio) {
        return { invalido: true, anos: 0, meses: 0, dias: 0, totalDiasCorridos: 0 };
    }

    const fimEfetivo = new Date(fim);
    if (incluirUltimoDia) {
        fimEfetivo.setDate(fimEfetivo.getDate() + 1);
    }

    let anos = fimEfetivo.getFullYear() - inicio.getFullYear();
    let meses = fimEfetivo.getMonth() - inicio.getMonth();
    let dias = fimEfetivo.getDate() - inicio.getDate();

    if (dias < 0) {
        meses--;
        const ultimoDiaMesAnterior = new Date(fimEfetivo.getFullYear(), fimEfetivo.getMonth(), 0).getDate();
        dias += ultimoDiaMesAnterior;
    }
    if (meses < 0) {
        anos--;
        meses += 12;
    }

    const totalDiasCorridos = Math.round((fimEfetivo - inicio) / 86400000);
    return { invalido: false, anos, meses, dias, totalDiasCorridos };
}

/**
 * Adiciona ou subtrai meses a uma data respeitando o fim de mês
 * (ex: 31 de janeiro + 1 mês resulta em 28 ou 29 de fevereiro, e não março).
 */
export function adicionarMeses(data, meses) {
    const d = new Date(data);
    const diaOriginal = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + meses);
    const maxDias = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(diaOriginal, maxDias));
    return d;
}

/**
 * Adiciona ou subtrai anos a uma data respeitando o fim de mês
 * (ex: 29 de fevereiro em ano bissexto + 1 ano resulta em 28 de fevereiro).
 */
export function adicionarAnos(data, anos) {
    const d = new Date(data);
    const diaOriginal = d.getDate();
    const mesOriginal = d.getMonth();
    d.setDate(1);
    d.setFullYear(d.getFullYear() + anos);
    const maxDias = new Date(d.getFullYear(), mesOriginal + 1, 0).getDate();
    d.setDate(Math.min(diaOriginal, maxDias));
    return d;
}

/**
 * Adiciona ou subtrai dias a uma data.
 */
export function adicionarDias(data, dias) {
    const d = new Date(data);
    d.setDate(d.getDate() + dias);
    return d;
}

/**
 * Projeta uma data a partir de uma data de início, adicionando ou subtraindo
 * anos, meses e dias.
 * 
 * Se `incluirDiaInicio` for true (regra padrão de vigência em contratos CLT,
 * como prazos de experiência onde o 1º dia é trabalhado):
 * - O dia inicial conta como o Dia 1 da vigência, logo o término recua 1 dia
 *   quando há prazo positivo (ex: 01/03 + 30 dias termina em 30/03, e não 31/03).
 */
export function projetarData(dataInicio, { anos = 0, meses = 0, dias = 0, operacao = 'somar', incluirDiaInicio = false } = {}) {
    const a = Number(anos) || 0;
    const m = Number(meses) || 0;
    const dNum = Number(dias) || 0;

    let d = new Date(dataInicio);

    if (operacao === 'subtrair') {
        if (a !== 0) d = adicionarAnos(d, -a);
        if (m !== 0) d = adicionarMeses(d, -m);
        if (dNum !== 0) d = adicionarDias(d, -dNum);
    } else {
        if (a !== 0) d = adicionarAnos(d, a);
        if (m !== 0) d = adicionarMeses(d, m);
        if (dNum !== 0) d = adicionarDias(d, dNum);

        if (incluirDiaInicio && (a > 0 || m > 0 || dNum > 0)) {
            d = adicionarDias(d, -1);
        }
    }

    return d;
}

// ==========================================
// AVOS DE 13º SALÁRIO E FÉRIAS PROPORCIONAIS
// ==========================================

/**
 * Avos de 13º salário proporcional ao período aquisitivo do ano de
 * `dataReferencia` (regra: cada mês completo, ou fração igual/superior a 15
 * dias, conta como 1 avo). Usa sempre os dias reais do calendário (nunca um
 * mês fixo de 30 dias), para não errar quando a admissão cai em fevereiro
 * (28/29 dias) ou em meses de 31 dias.
 */
export function calcularAvos13(admissao, dataReferencia) {
    let avos13 = 0;
    const anoRef = dataReferencia.getFullYear();
    const inicioAno = new Date(anoRef, 0, 1);
    const dataInicio13 = admissao > inicioAno ? admissao : inicioAno;

    const mInicio = dataInicio13.getMonth();
    const mFim = dataReferencia.getMonth();

    if (mInicio === mFim) {
        // Início e fim do período dentro do mesmo mês: conta os dias
        // realmente trabalhados, não os dias até o fim do mês.
        const diasTrabalhadosNoMes = dataReferencia.getDate() - dataInicio13.getDate() + 1;
        if (diasTrabalhadosNoMes >= 15) avos13 = 1;
    } else {
        // Primeiro mês: dias restantes até o fim do mês, usando o nº real de
        // dias do mês (28/29 em fevereiro, 30 ou 31 nos demais).
        const diasNoMesInicio = new Date(dataInicio13.getFullYear(), mInicio + 1, 0).getDate();
        const diasPrimeiroMes = diasNoMesInicio - dataInicio13.getDate() + 1;
        if (diasPrimeiroMes >= 15) avos13++;

        // Meses completos entre o início e o fim.
        for (let m = mInicio + 1; m < mFim; m++) {
            avos13++;
        }

        // Último mês (mês da data de referência).
        if (dataReferencia.getDate() >= 15) {
            avos13++;
        }
    }

    return Math.min(12, Math.max(0, avos13));
}

/**
 * Avos de férias proporcionais, contados a partir do último aniversário de
 * admissão anterior a `dataReferencia` (regra dos 15 dias, igual ao 13º).
 */
export function calcularAvosFerias(admissao, dataReferencia) {
    let ultimoAniversario = new Date(dataReferencia.getFullYear(), admissao.getMonth(), admissao.getDate());
    if (ultimoAniversario > dataReferencia) {
        ultimoAniversario = new Date(dataReferencia.getFullYear() - 1, admissao.getMonth(), admissao.getDate());
    }

    let diffMeses = (dataReferencia.getFullYear() - ultimoAniversario.getFullYear()) * 12 + (dataReferencia.getMonth() - ultimoAniversario.getMonth());

    const diaInic = ultimoAniversario.getDate();
    const diaFim = dataReferencia.getDate();

    if (diaFim < diaInic) {
        diffMeses--;
        const ultimoDiaMesAnterior = new Date(dataReferencia.getFullYear(), dataReferencia.getMonth(), 0).getDate();
        const diasRestantesFracao = (ultimoDiaMesAnterior - diaInic + 1) + diaFim;
        if (diasRestantesFracao >= 15) {
            diffMeses++;
        }
    } else if (diaFim - diaInic >= 15) {
        diffMeses++;
    }

    return Math.min(12, Math.max(0, diffMeses));
}

// ==========================================
// INSS
// ==========================================

/**
 * INSS progressivo por faixas (TABELA_INSS), com teto de contribuição
 * (TETO_INSS) já aplicado.
 */
export function calcularINSS(baseCalculo) {
    const base = Math.min(Math.max(0, baseCalculo), TETO_INSS);
    let anterior = 0;
    let soma = 0;

    for (const f of TABELA_INSS) {
        const baseFaixa = Math.min(base, f.limite) - anterior;
        if (baseFaixa > 0) soma += baseFaixa * f.aliquota;
        anterior = f.limite;
    }

    return Math.max(0, soma);
}

// ==========================================
// IRRF
// ==========================================

/**
 * Encontra a faixa da TABELA_IRRF aplicável a uma base de cálculo.
 */
export function encontrarFaixaIRRF(base) {
    return TABELA_IRRF.find(f => base <= f.base) || TABELA_IRRF[TABELA_IRRF.length - 1];
}

/**
 * Imposto de uma única faixa da tabela progressiva de IRRF, sem nenhuma
 * dedução adicional (nem simplificado, nem redução mensal).
 */
export function calcularImpostoIRRFFaixa(base) {
    if (base <= 0) return 0;
    const faixa = encontrarFaixaIRRF(base);
    return Math.max(0, (base * faixa.aliquota) - faixa.deducao);
}

/**
 * Valor da "redução mensal" (Lei 14.663/2023): zera o IRRF até o limite
 * inferior da tabela e reduz proporcionalmente até o limite superior.
 */
export function calcularReducaoMensal(baseProventos) {
    if (baseProventos <= TABELA_REDUCAO_MENSAL.limiteInferior) {
        return TABELA_REDUCAO_MENSAL.reducaoFixa;
    }
    if (baseProventos <= TABELA_REDUCAO_MENSAL.limiteSuperior) {
        return TABELA_REDUCAO_MENSAL.formulaVariavel(baseProventos);
    }
    return 0;
}

/**
 * Cálculo completo de IRRF: compara a dedução legal (INSS + dependentes)
 * com o desconto simplificado (o que for mais benéfico ao contribuinte),
 * depois aplica a redução mensal sobre o menor valor apurado. Devolve todo o
 * passo a passo (bases, faixas, modelo vencedor) para simuladores didáticos
 * que precisam exibir a memória de cálculo, além do valor final pronto para
 * quem só precisa do número.
 */
export function calcularIRRFCompleto(baseProventos, descontoINSS, dependentes) {
    const deducaoDependentes = dependentes * VALOR_DEDUCAO_DEPENDENTE;

    const baseLegal = Math.max(0, baseProventos - descontoINSS - deducaoDependentes);
    const baseSimplificada = Math.max(0, baseProventos - DESCONTO_SIMPLIFICADO);

    const faixaLegal = encontrarFaixaIRRF(baseLegal);
    const faixaSimplificada = encontrarFaixaIRRF(baseSimplificada);

    const impostoLegal = calcularImpostoIRRFFaixa(baseLegal);
    const impostoSimplificado = calcularImpostoIRRFFaixa(baseSimplificada);

    const simplificadoMaisVantajoso = impostoSimplificado < impostoLegal;
    const impostoDevidoSemReducao = Math.min(impostoLegal, impostoSimplificado);

    const valorReducao = calcularReducaoMensal(baseProventos);
    const reducaoEfetiva = Math.min(impostoDevidoSemReducao, Math.max(0, valorReducao));
    const impostoFinal = Math.max(0, impostoDevidoSemReducao - reducaoEfetiva);

    return {
        baseLegal,
        faixaLegal,
        impostoLegal,
        baseSimplificada,
        faixaSimplificada,
        impostoSimplificado,
        simplificadoMaisVantajoso,
        modeloVencedor: simplificadoMaisVantajoso ? 'Simplificado' : 'Deduções Legais',
        impostoDevidoSemReducao,
        valorReducao,
        reducaoEfetiva,
        impostoFinal
    };
}

/**
 * Atalho para quem só precisa do valor final de IRRF (sem a memória de
 * cálculo completa).
 */
export function calcularIRRF(baseProventos, descontoINSS, dependentes) {
    return calcularIRRFCompleto(baseProventos, descontoINSS, dependentes).impostoFinal;
}

// ==========================================
// VALIDAÇÃO DE ENTRADA
// ==========================================

/**
 * Checa se o ano de uma data é plausível para um registro de admissão ou
 * demissão. Existe porque um <input type="date"> nativo aceita um ano
 * digitado incompleto (ex: "26" em vez de "2026") sem nenhum aviso do
 * navegador, o que silenciosamente quebra qualquer cálculo que dependa do
 * ano da data (ex: avos de 13º/férias contam o período a partir do ano
 * errado). Use isto para validar datas antes de calcular.
 */
export function anoDataValido(data, { min = 1950, max = new Date().getFullYear() + 5 } = {}) {
    const ano = data.getFullYear();
    return ano >= min && ano <= max;
}

// ─── DSR sobre variáveis e piso da hora extra ────────────────────────────────

// Data da Páscoa (algoritmo de Meeus-Jones-Butcher), base dos feriados móveis.
export function calcularPascoa(ano) {
    const a = ano % 19;
    const b = Math.floor(ano / 100);
    const c = ano % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mes = Math.floor((h + l - 7 * m + 114) / 31);
    const dia = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(ano, mes - 1, dia);
}

// Feriados nacionais (dia-mês) considerados no DSR. Carnaval e Corpus Christi não são
// feriados nacionais (Lei 9.093/1995): o usuário os soma no campo de repousos.
// 20/11: Lei 14.759/2023.
const FERIADOS_FIXOS_DSR = ['1-1', '21-4', '1-5', '7-9', '12-10', '2-11', '15-11', '20-11', '25-12'];

/** Domingos + feriados nacionais do mês (1 a 12). Sábado conta como dia útil. */
export function contarRepousosMes(ano, mes) {
    const sextaSanta = calcularPascoa(ano);
    sextaSanta.setDate(sextaSanta.getDate() - 2);
    const feriados = new Set(FERIADOS_FIXOS_DSR);
    if (ano < 2024) feriados.delete('20-11'); // Lei 14.759 é de dezembro de 2023
    feriados.add(`${sextaSanta.getDate()}-${sextaSanta.getMonth() + 1}`);

    const diasMes = new Date(ano, mes, 0).getDate();
    let repousos = 0;
    for (let dia = 1; dia <= diasMes; dia++) {
        if (new Date(ano, mes - 1, dia).getDay() === 0 || feriados.has(`${dia}-${mes}`)) repousos++;
    }
    return { repousos, diasUteis: diasMes - repousos, diasMes };
}

const emCentesimos = (v) => BigInt(Math.round((Number(v) || 0) * 100));
// Divisão inteira com arredondamento meio-para-cima (valores não negativos).
const dividir = (num, den) => (num * 2n + den) / (den * 2n);

/**
 * DSR sobre parcela variável: valor × repousos ÷ dias úteis
 * (Lei 605/1949, art. 7º; Súmulas 27 e 172 do TST).
 */
export function calcularDsrVariavel(valor, repousos, diasUteis) {
    if (!(diasUteis > 0)) return 0;
    return Number(dividir(emCentesimos(valor) * BigInt(repousos), BigInt(diasUteis))) / 100;
}

/**
 * Piso legal da hora extra. Parte fixa: hora + adicional. Comissão: só o adicional,
 * sobre as horas efetivamente trabalhadas (Súmula 340 e OJ 397 da SDI-1/TST).
 * `referencia` é a fórmula (salário + comissão) ÷ horas mensais, só para comparação.
 * Devolve null quando falta salário ou horas mensais.
 */
export function calcularPisoHoraExtra({ salarioMensal, hrsMensais, comissao = 0, itens = [] }) {
    const S = emCentesimos(salarioMensal);
    const C = emCentesimos(comissao);
    const H = emCentesimos(hrsMensais);
    if (S <= 0n || H <= 0n) return null;

    const efetivas = H + itens.reduce((acc, i) => acc + emCentesimos(i.horas), 0n);
    let piso = 0n;
    let referencia = 0n;
    for (const item of itens) {
        const h = emCentesimos(item.horas);
        const adicional = emCentesimos(item.percentual); // 55% -> 5500
        const fator = 10000n + adicional;
        piso += dividir(S * fator * h * efetivas + C * adicional * h * H, H * 10000n * efetivas);
        referencia += dividir((S + C) * fator * h, H * 10000n);
    }
    return { piso: Number(piso) / 100, referencia: Number(referencia) / 100 };
}
