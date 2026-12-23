// js/simuladores/calculo-estabilidade.js
//
// Módulo puro de cálculo de Indenização por Estabilidade Provisória (CLT / Súmulas 348 e 396 do TST).
// Não acessa o DOM — pode ser testado diretamente em Node via `npm test`.
// Reutiliza utilitários de data de `js/simuladores/calculos-folha.js`.

import { adicionarDias, adicionarAnos, anoDataValido } from './calculos-folha.js';

/**
 * Arredondamento monetário exato em 2 casas decimais (evita ruído de ponto flutuante).
 */
export function arredondarMoeda(valor) {
    const n = Number(valor) || 0;
    return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Converte string 'YYYY-MM-DD' em Date no fuso local (00:00:00),
 * evitando deslocamento de dia por UTC.
 */
export function parseDataLocal(valor) {
    if (valor instanceof Date) {
        return new Date(valor.getFullYear(), valor.getMonth(), valor.getDate());
    }
    if (typeof valor !== 'string') return null;
    const match = valor.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const ano = Number(match[1]);
    const mes = Number(match[2]);
    const dia = Number(match[3]);
    const dt = new Date(ano, mes - 1, dia);
    if (
        dt.getFullYear() !== ano ||
        dt.getMonth() !== mes - 1 ||
        dt.getDate() !== dia
    ) {
        return null;
    }
    return dt;
}

/**
 * Retorna a quantidade real de dias em um mês (1-indexed: 1 = Jan, 12 = Dez).
 */
function diasReaisNoMes(ano, mesZeroBased) {
    return new Date(ano, mesZeroBased + 1, 0).getDate();
}

/**
 * Calcula a apuração mês a mês do período indenizado (de `dataInicioIndenizacao` até `dataFimEstabilidade`, inclusive).
 * - Dias corridos: contagem real do calendário.
 * - Dias comerciais (base 30 dias): no mês da rescisão, se a rescisão foi no próprio mês, usa `max(0, 30 - diaRescisao)`;
 *   nos meses cheios, 30 dias; no último mês (se diferente), `min(30, diaFim)`.
 *   Se início e fim caírem no mesmo mês, `Math.max(0, Math.min(30, diaFim) - Math.min(30, diaRescisao))` (ou `fim - inicio + 1` se não coincidir com rescisão).
 * - Avos (13º e férias): 1 avo para cada mês com 15 dias corridos ou mais indenizados.
 */
export function calcularMesesEstabilidade(dataRescisao, dataFimEstabilidade) {
    const inicioIndenizacao = adicionarDias(dataRescisao, 1);
    if (dataFimEstabilidade < inicioIndenizacao) {
        return [];
    }

    const meses = [];
    let anoCursor = inicioIndenizacao.getFullYear();
    let mesCursor = inicioIndenizacao.getMonth();
    const anoFim = dataFimEstabilidade.getFullYear();
    const mesFim = dataFimEstabilidade.getMonth();

    const nomesMes = [
        'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
        'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'
    ];

    while (anoCursor < anoFim || (anoCursor === anoFim && mesCursor <= mesFim)) {
        const diasNoMes = diasReaisNoMes(anoCursor, mesCursor);
        const ehPrimeiroMes = (anoCursor === inicioIndenizacao.getFullYear() && mesCursor === inicioIndenizacao.getMonth());
        const ehUltimoMes = (anoCursor === anoFim && mesCursor === mesFim);

        const diaInicioMes = ehPrimeiroMes ? inicioIndenizacao.getDate() : 1;
        const diaFimMes = ehUltimoMes ? dataFimEstabilidade.getDate() : diasNoMes;
        const diasCorridos = Math.max(0, diaFimMes - diaInicioMes + 1);

        let diasComerciais;
        if (ehPrimeiroMes && ehUltimoMes) {
            // Mesmo mês: diferença comercial limitada a 30 dias
            if (dataRescisao.getFullYear() === anoCursor && dataRescisao.getMonth() === mesCursor) {
                diasComerciais = Math.max(0, Math.min(30, dataFimEstabilidade.getDate()) - Math.min(30, dataRescisao.getDate()));
            } else {
                diasComerciais = Math.min(30, diasCorridos);
            }
        } else if (ehPrimeiroMes) {
            if (dataRescisao.getFullYear() === anoCursor && dataRescisao.getMonth() === mesCursor) {
                diasComerciais = Math.max(0, 30 - dataRescisao.getDate());
            } else {
                diasComerciais = Math.max(0, 30 - inicioIndenizacao.getDate() + 1);
            }
        } else if (ehUltimoMes) {
            diasComerciais = Math.min(30, dataFimEstabilidade.getDate());
        } else {
            diasComerciais = 30;
        }

        const contaAvo = diasCorridos >= 15;

        meses.push({
            ano: anoCursor,
            mes: mesCursor + 1,
            label: `${nomesMes[mesCursor]}/${anoCursor}`,
            diaInicio: diaInicioMes,
            diaFim: diaFimMes,
            diasNoMes,
            diasCorridos,
            diasComerciais,
            avo: contaAvo ? 1 : 0
        });

        mesCursor++;
        if (mesCursor > 11) {
            mesCursor = 0;
            anoCursor++;
        }
    }

    return meses;
}

/**
 * Conta o total acumulado de avos de férias entre `admissao` e `dataRef`
 * (mesma regra de `calcularAvosFerias` de `calculos-folha.js`, mas sem teto de 12,
 * permitindo atravessar a virada de período aquisitivo durante a estabilidade).
 */
export function calcularAvosFeriasAcumulados(admissao, dataRef) {
    if (!admissao || !dataRef || dataRef < admissao) return 0;

    let diffMeses = (dataRef.getFullYear() - admissao.getFullYear()) * 12 + (dataRef.getMonth() - admissao.getMonth());
    const diaInic = admissao.getDate();
    const diaFim = dataRef.getDate();

    if (diaFim < diaInic) {
        diffMeses--;
        const ultimoDiaMesAnterior = new Date(dataRef.getFullYear(), dataRef.getMonth(), 0).getDate();
        const diasRestantesFracao = (ultimoDiaMesAnterior - diaInic + 1) + diaFim;
        if (diasRestantesFracao >= 15) {
            diffMeses++;
        }
    } else if (diaFim - diaInic >= 15) {
        diffMeses++;
    }

    return Math.max(0, diffMeses);
}

/**
 * Monta a memória de cálculo por período aquisitivo de férias, comparando
 * os avos adquiridos até a rescisão vs. até o fim da estabilidade.
 */
export function calcularMemoriaAquisitivaFerias(admissao, dataRescisao, dataFimEstabilidade) {
    if (!admissao || !dataRescisao || !dataFimEstabilidade) return [];
    if (dataFimEstabilidade <= dataRescisao || dataRescisao < admissao) return [];

    const inicioIndenizacao = adicionarDias(dataRescisao, 1);

    // Descobre o início do período aquisitivo em curso na data da rescisão
    let anoInicio = dataRescisao.getFullYear();
    let inicioPA = new Date(anoInicio, admissao.getMonth(), admissao.getDate());
    if (inicioPA > dataRescisao) {
        anoInicio--;
        inicioPA = new Date(anoInicio, admissao.getMonth(), admissao.getDate());
    }

    const periodos = [];
    let cursor = inicioPA;
    let guard = 0;

    while (cursor <= dataFimEstabilidade && guard < 10) {
        guard++;
        const fimPA = adicionarDias(adicionarAnos(cursor, 1), -1);

        const avosBaseAntes = calcularAvosFeriasAcumulados(admissao, adicionarDias(cursor, -1));
        const avosRescisaoAcum = dataRescisao >= cursor
            ? calcularAvosFeriasAcumulados(admissao, dataRescisao < fimPA ? dataRescisao : fimPA)
            : avosBaseAntes;
        const avosFimAcum = calcularAvosFeriasAcumulados(admissao, dataFimEstabilidade < fimPA ? dataFimEstabilidade : fimPA);

        const avosNaRescisao = Math.min(12, Math.max(0, avosRescisaoAcum - avosBaseAntes));
        const avosNoFim = Math.min(12, Math.max(0, avosFimAcum - avosBaseAntes));
        const avosIndenizados = Math.max(0, avosNoFim - avosNaRescisao);

        const projInicio = cursor > inicioIndenizacao ? cursor : inicioIndenizacao;
        const projFim = fimPA < dataFimEstabilidade ? fimPA : dataFimEstabilidade;

        let observacao = '';
        if (avosIndenizados === 0) {
            observacao = 'Sem avos adicionais neste período';
        } else if (avosNaRescisao === 0) {
            observacao = 'Novo período iniciado durante a estabilidade';
        } else if (avosNoFim === 12) {
            observacao = 'Completa o período aquisitivo (12/12)';
        } else {
            observacao = 'Avos projetados no período em curso';
        }

        periodos.push({
            inicio: cursor,
            fim: fimPA,
            projInicio,
            projFim,
            avosNaRescisao,
            avosNoFim,
            avosIndenizados,
            observacao
        });

        cursor = adicionarAnos(cursor, 1);
    }

    return periodos;
}

/**
 * Calcula um único cenário (Base Comercial ou Dias Corridos) com arredondamento por rubrica.
 */
function calcularCenario({
    baseSalarial,
    dias,
    avos13,
    avosFerias,
    incluirReflexos,
    incluirFgts
}) {
    const valorDiarioExato = baseSalarial / 30;
    const salarios = arredondarMoeda(valorDiarioExato * dias);
    const decimoTerceiro = incluirReflexos ? arredondarMoeda((baseSalarial / 12) * avos13) : 0;
    const ferias = incluirReflexos ? arredondarMoeda((baseSalarial / 12) * avosFerias) : 0;
    const tercoFerias = incluirReflexos ? arredondarMoeda(ferias / 3) : 0;

    const subtotalIndenizacao = arredondarMoeda(salarios + decimoTerceiro + ferias + tercoFerias);
    const baseFgts = arredondarMoeda(salarios + decimoTerceiro);
    const fgts = incluirFgts ? arredondarMoeda(baseFgts * 0.08) : 0;
    const multa40 = incluirFgts ? arredondarMoeda(fgts * 0.40) : 0;
    const totalGeral = arredondarMoeda(subtotalIndenizacao + fgts + multa40);

    return {
        dias,
        avos: avos13,
        avos13,
        avosFerias,
        salarios,
        decimoTerceiro,
        ferias,
        tercoFerias,
        subtotalIndenizacao,
        baseFgts,
        fgts,
        multa40,
        totalGeral
    };
}

/**
 * Função principal: valida entradas e retorna a memória de cálculo completa
 * nos critérios Base Comercial (30 dias) e Dias Corridos (calendário real).
 */
export function calcularIndenizacaoEstabilidade({
    salarioMensal,
    mediasAdicionais = 0,
    dataAdmissao = null,
    dataRescisao,
    dataInicioEstabilidade = null,
    dataFimEstabilidade,
    tipoAvisoPrevio = 'indenizado',
    criterioPadrao = 'corridos',
    incluirReflexos = true,
    incluirFgts = true
}) {
    const salario = Number(salarioMensal);
    const medias = Math.max(0, Number(mediasAdicionais) || 0);

    if (!Number.isFinite(salario) || salario <= 0) {
        return { valido: false, erro: 'Informe um salário mensal válido maior que zero.' };
    }

    const dtAdmissao = dataAdmissao ? parseDataLocal(dataAdmissao) : null;
    const dtRescisao = parseDataLocal(dataRescisao);
    const dtFim = parseDataLocal(dataFimEstabilidade);
    const dtInicioEstab = dataInicioEstabilidade ? parseDataLocal(dataInicioEstabilidade) : null;

    if (dataAdmissao && (!dtAdmissao || !anoDataValido(dtAdmissao))) {
        return { valido: false, erro: 'Informe uma data de admissão válida.' };
    }
    if (!dtRescisao || !anoDataValido(dtRescisao)) {
        return { valido: false, erro: 'Informe uma data de rescisão válida.' };
    }
    if (dtAdmissao && dtAdmissao > dtRescisao) {
        return { valido: false, erro: 'A data de admissão não pode ser posterior à data de rescisão.' };
    }
    if (!dtFim || !anoDataValido(dtFim)) {
        return { valido: false, erro: 'Informe uma data final de estabilidade válida.' };
    }
    if (dataInicioEstabilidade && (!dtInicioEstab || !anoDataValido(dtInicioEstab))) {
        return { valido: false, erro: 'Informe uma data inicial de estabilidade válida.' };
    }
    if (dtInicioEstab && dtFim < dtInicioEstab) {
        return { valido: false, erro: 'A data final da estabilidade deve ser igual ou posterior à data inicial.' };
    }

    const inicioIndenizacao = adicionarDias(dtRescisao, 1);
    const prazoPagamento = adicionarDias(dtRescisao, 10);
    const baseSalarial = arredondarMoeda(salario + medias);
    const valorDiarioExato = baseSalarial / 30;
    const valorDiarioArredondado = arredondarMoeda(valorDiarioExato);

    // Rescisão após o término da estabilidade: não há período restante a indenizar
    if (dtFim < inicioIndenizacao) {
        const vazio = calcularCenario({
            baseSalarial,
            dias: 0,
            avos13: 0,
            avosFerias: 0,
            incluirReflexos,
            incluirFgts
        });
        return {
            valido: true,
            semPeriodoRestante: true,
            parametros: {
                salarioMensal: arredondarMoeda(salario),
                mediasAdicionais: arredondarMoeda(medias),
                baseSalarial,
                valorDiarioExato,
                valorDiarioArredondado,
                dataAdmissao: dtAdmissao,
                dataRescisao: dtRescisao,
                inicioIndenizacao,
                dataInicioEstabilidade: dtInicioEstab,
                dataFimEstabilidade: dtFim,
                prazoPagamento,
                tipoAvisoPrevio,
                criterioPadrao,
                incluirReflexos,
                incluirFgts
            },
            meses: [],
            avosTotais: 0,
            avos13: 0,
            avosFerias: 0,
            avosFeriasRescisao: 0,
            avosFeriasFim: 0,
            memoriaFerias: [],
            comercial: vazio,
            corridos: vazio,
            avisoForaDaEstabilidade: true
        };
    }

    const meses = calcularMesesEstabilidade(dtRescisao, dtFim);
    const diasCorridos = meses.reduce((acc, m) => acc + m.diasCorridos, 0);
    const diasComerciais = meses.reduce((acc, m) => acc + m.diasComerciais, 0);
    const avos13 = meses.reduce((acc, m) => acc + m.avo, 0);

    let avosFerias = avos13;
    let avosFeriasRescisao = 0;
    let avosFeriasFim = 0;
    let memoriaFerias = [];

    if (dtAdmissao) {
        avosFeriasRescisao = calcularAvosFeriasAcumulados(dtAdmissao, dtRescisao);
        avosFeriasFim = calcularAvosFeriasAcumulados(dtAdmissao, dtFim);
        avosFerias = Math.max(0, avosFeriasFim - avosFeriasRescisao);
        memoriaFerias = calcularMemoriaAquisitivaFerias(dtAdmissao, dtRescisao, dtFim);
    }

    const comercial = calcularCenario({
        baseSalarial,
        dias: diasComerciais,
        avos13,
        avosFerias,
        incluirReflexos,
        incluirFgts
    });

    const corridos = calcularCenario({
        baseSalarial,
        dias: diasCorridos,
        avos13,
        avosFerias,
        incluirReflexos,
        incluirFgts
    });

    const rescisaoAntesDoInicio = Boolean(dtInicioEstab && dtRescisao < dtInicioEstab);

    return {
        valido: true,
        semPeriodoRestante: false,
        rescisaoAntesDoInicio,
        avisoForaDaEstabilidade: false,
        parametros: {
            salarioMensal: arredondarMoeda(salario),
            mediasAdicionais: arredondarMoeda(medias),
            baseSalarial,
            valorDiarioExato,
            valorDiarioArredondado,
            dataAdmissao: dtAdmissao,
            dataRescisao: dtRescisao,
            inicioIndenizacao,
            dataInicioEstabilidade: dtInicioEstab,
            dataFimEstabilidade: dtFim,
            prazoPagamento,
            tipoAvisoPrevio,
            criterioPadrao,
            incluirReflexos,
            incluirFgts
        },
        meses,
        avosTotais: avos13,
        avos13,
        avosFerias,
        avosFeriasRescisao,
        avosFeriasFim,
        memoriaFerias,
        comercial,
        corridos,
        diferencaTotal: arredondarMoeda(corridos.totalGeral - comercial.totalGeral)
    };
}
