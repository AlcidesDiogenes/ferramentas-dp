// js/totvs/conferencia/modelos/gper106-adiantamento-auditor.js
/**
 * Motor de auditoria do Adiantamento Salarial (TOTVS SIGA/GPER106).
 *
 * Verifica:
 * - Elegibilidade / Aviso quando o colaborador tem menos de 15 dias trabalhados no mês
 *   (por admissão no mês, férias ou afastamento no período);
 * - Cálculo do adiantamento (Salário × % Adiantamento, integral ou proporcional aos dias);
 * - Batimento horizontal (Proventos - Descontos = Líquido e base J62);
 * - Desconto de provisão eConsignado (877) quando houver.
 */

import {
    obterDefinicoesVerbas,
    classificarVerba
} from '../verbas-config.js';

function round2(v) {
    return Math.round((Number(v) || 0) * 100) / 100;
}

function diffCentavos(a, b) {
    return Math.abs(Math.round((Number(a) || 0) * 100) - Math.round((Number(b) || 0) * 100)) / 100;
}

function parseDataBR(str) {
    if (!str) return null;
    const m = String(str).trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!m) return null;
    return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
}

function obterCompetenciaMesAno(meta) {
    if (meta?.competencia && /^\d{6}$/.test(meta.competencia)) {
        return {
            ano: Number(meta.competencia.slice(0, 4)),
            mes: Number(meta.competencia.slice(4, 6))
        };
    }
    const dt = parseDataBR(meta?.dtRef) || new Date(2026, 10, 1);
    return { ano: dt.getFullYear(), mes: dt.getMonth() + 1 };
}

function contarDiasIntersecao(iniA, fimA, iniB, fimB) {
    const ini = iniA > iniB ? iniA : iniB;
    const fim = fimA < fimB ? fimA : fimB;
    if (fim < ini) return 0;
    const msDia = 24 * 60 * 60 * 1000;
    return Math.round((fim - ini) / msDia) + 1;
}

/**
 * Calcula quantos dias efetivos o colaborador trabalha no mês da competência,
 * considerando admissão no mês e períodos de férias/afastamento.
 */
export function calcularDiasTrabalhadosMes(col, ano, mes) {
    const inicioMes = new Date(ano, mes - 1, 1);
    const fimMes = new Date(ano, mes, 0);
    const diasNoMes = fimMes.getDate();

    let inicioTrab = inicioMes;
    let motivo = 'mês integral';

    const dtAdmis = parseDataBR(col.dataAdmissao || col.admissao);
    if (dtAdmis && dtAdmis > inicioMes) {
        if (dtAdmis > fimMes) {
            return { diasTrabalhados: 0, diasNoMes, motivo: `admissão posterior (${col.dataAdmissao})` };
        }
        inicioTrab = dtAdmis;
        motivo = `admissão em ${col.dataAdmissao}`;
    }

    let diasBase = contarDiasIntersecao(inicioTrab, fimMes, inicioMes, fimMes);
    // Padrão comercial folha (30 dias) quando trabalha o mês inteiro
    if (inicioTrab.getTime() === inicioMes.getTime()) {
        diasBase = 30;
    }

    const sit = col.sitFolha || col.situacao || 'NORMAL';
    const sitPeriodo = col.sitPeriodo || '';
    const mPer = sitPeriodo.match(/(\d{2}\/\d{2}\/\d{4})\s*A\s*(\d{2}\/\d{2}\/\d{4})/i);

    if ((sit === 'FERIAS' || sit === 'AFASTADO') && mPer) {
        const dtIniSit = parseDataBR(mPer[1]);
        const dtFimSit = parseDataBR(mPer[2]);
        if (dtIniSit && dtFimSit) {
            const diasAusente = contarDiasIntersecao(inicioTrab, fimMes, dtIniSit, dtFimSit);
            const baseCalculo = inicioTrab.getTime() === inicioMes.getTime() ? diasNoMes : diasBase;
            const diasTrab = Math.max(0, baseCalculo - diasAusente);
            motivo = `${sit.toLowerCase()} (${mPer[1]} a ${mPer[2]})`;
            return { diasTrabalhados: diasTrab, diasNoMes, motivo };
        }
    } else if (sit === 'AFASTADO') {
        return { diasTrabalhados: 0, diasNoMes, motivo: 'afastamento no período' };
    }

    return { diasTrabalhados: diasBase, diasNoMes, motivo };
}

function agruparVerbasAdiantamento(col, definicoes) {
    const mapa = {
        adiantamento_pgto: { ref: 0, valor: 0, itens: [] },
        prov_econsig: { ref: 0, valor: 0, itens: [] },
        outrosProventos: [],
        outrosDescontos: []
    };

    for (const p of col.proventos) {
        const id = classificarVerba(p, definicoes);
        if (id && mapa[id]) {
            mapa[id].ref = round2(mapa[id].ref + p.ref);
            mapa[id].valor = round2(mapa[id].valor + p.valor);
            mapa[id].itens.push(p);
        } else {
            mapa.outrosProventos.push(p);
        }
    }

    for (const d of col.descontos) {
        const id = classificarVerba(d, definicoes);
        if (id && mapa[id]) {
            mapa[id].ref = round2(mapa[id].ref + d.ref);
            mapa[id].valor = round2(mapa[id].valor + d.valor);
            mapa[id].itens.push(d);
        } else {
            mapa.outrosDescontos.push(d);
        }
    }

    return mapa;
}

function auditarColaboradorAdiantamento(col, ctx) {
    const { ano, mes, definicoesVerbas } = ctx;
    const checks = [];
    const bases = col.basesMap || {};
    const sitFolha = col.sitFolha || col.situacao || 'NORMAL';
    const dataAdmissao = col.dataAdmissao || col.admissao || '';
    const funcaoDesc = col.funcaoDescricao || col.funcao || '';
    const v = agruparVerbasAdiantamento(col, definicoesVerbas);

    // 1. Batimento Horizontal (Proventos - Descontos = Líquido e Base J62)
    const somaProventos = round2(col.proventos.reduce((acc, p) => acc + p.valor, 0));
    const somaDescontos = round2(col.descontos.reduce((acc, d) => acc + d.valor, 0));
    const liqCalculado = round2(somaProventos - somaDescontos);
    const totInf = col.totaisInformados || {};
    const baseLiq = bases.J62 ?? bases.J80;

    const okProv = totInf.totalProventos == null || diffCentavos(somaProventos, totInf.totalProventos) <= 0.02;
    const okDesc = totInf.totalDescontos == null || diffCentavos(somaDescontos, totInf.totalDescontos) <= 0.02;
    const okLiqInf = totInf.liquido == null || diffCentavos(liqCalculado, totInf.liquido) <= 0.02;
    const okBaseLiq = baseLiq == null || diffCentavos(liqCalculado, baseLiq) <= 0.02;

    checks.push({
        regra: 'Batimento Horizontal (Proventos - Descontos = Líquido)',
        status: okProv && okDesc && okLiqInf && okBaseLiq ? 'ok' : 'erro',
        esperado: totInf.liquido ?? liqCalculado,
        encontrado: liqCalculado,
        diferenca: round2(liqCalculado - (totInf.liquido ?? liqCalculado)),
        mensagem: okProv && okDesc && okLiqInf && okBaseLiq
            ? `Soma de proventos, descontos, líquido (R$ ${liqCalculado.toFixed(2)}) e base J62 conferem.`
            : `Divergência no batimento: Prov=${somaProventos.toFixed(2)}, Desc=${somaDescontos.toFixed(2)}, Liq=${liqCalculado.toFixed(2)}.`
    });

    // 2. Aviso obrigatório: menos de 15 dias trabalhados no mês
    const { diasTrabalhados, diasNoMes, motivo } = calcularDiasTrabalhadosMes(col, ano, mes);
    const ehHorista = col.catFunc === 'H' || (col.salario > 0 && col.salario < 200 && col.hrsMensais > 0);
    const salarioCheio = ehHorista && col.hrsMensais > 0
        ? round2(col.salario * col.hrsMensais)
        : col.salario;

    const percAdto = col.percAdto || 50;
    const adtoIntegral = round2(salarioCheio * (percAdto / 100));
    const adtoPago = v.adiantamento_pgto.valor || somaProventos;

    // Também verifica se o valor pago proporcional indica menos de 15 dias (< 50% do adiantamento integral)
    const diasEstimadosPeloValor = adtoIntegral > 0 ? Math.round((adtoPago / adtoIntegral) * 30) : diasTrabalhados;
    const menosDe15Dias = diasTrabalhados < 15 || (adtoIntegral > 0 && adtoPago > 0 && diasEstimadosPeloValor < 15);

    checks.push({
        regra: 'Elegibilidade (Mínimo 15 Dias Trabalhados no Mês)',
        status: menosDe15Dias ? 'alerta' : 'ok',
        esperado: 15,
        encontrado: diasTrabalhados < 15 ? diasTrabalhados : diasEstimadosPeloValor,
        diferenca: 0,
        mensagem: menosDe15Dias
            ? `Aviso: colaborador com menos de 15 dias trabalhados no mês (${diasTrabalhados}d por ${motivo}${diasEstimadosPeloValor < 15 && diasTrabalhados >= 15 ? `; valor pago equivale a ~${diasEstimadosPeloValor}d` : ''}). Conferir direito ao adiantamento.`
            : `Colaborador com ${diasTrabalhados} dias no mês (≥ 15 dias — ${motivo}).`
    });

    // 3. Conferência do Valor do Adiantamento (Salário × Perc.Adto% × proporção)
    if (salarioCheio > 0 && adtoPago > 0) {
        const ehIntegral = diasTrabalhados >= diasNoMes || diasTrabalhados >= 30;
        const adtoProporcional = ehIntegral
            ? adtoIntegral
            : round2(adtoIntegral * (diasTrabalhados / 30));
        const diffIntegral = diffCentavos(adtoIntegral, adtoPago);
        const diffProp = diffCentavos(adtoProporcional, adtoPago);
        const bateCalculo = diffProp <= 0.05 || (ehIntegral && diffIntegral <= 0.05);
        const statusCalc = bateCalculo
            ? 'ok'
            : (diasTrabalhados < 15 || adtoPago < adtoIntegral ? 'alerta' : 'erro');

        checks.push({
            regra: `Cálculo do Adiantamento (${percAdto}% sobre Salário)`,
            status: statusCalc,
            esperado: adtoProporcional,
            encontrado: adtoPago,
            diferenca: round2(adtoPago - adtoProporcional),
            mensagem: bateCalculo
                ? `Adiantamento confere: R$ ${adtoPago.toFixed(2)} (${percAdto}% de R$ ${salarioCheio.toFixed(2)}${ehIntegral ? '' : ` × ${diasTrabalhados}/30`}).`
                : `Adiantamento pago (R$ ${adtoPago.toFixed(2)}) difere do proporcional esperado (R$ ${adtoProporcional.toFixed(2)} para ${diasTrabalhados}d) — conferir se há licença-maternidade ou regra especial.`
        });
    }

    // 4. Provisão eConsignado (877)
    if (v.prov_econsig.valor > 0) {
        checks.push({
            regra: 'Desconto Provisão eConsignado (877)',
            status: 'ok',
            esperado: v.prov_econsig.valor,
            encontrado: v.prov_econsig.valor,
            diferenca: 0,
            mensagem: `Desconto de provisão eConsignado retido no adiantamento: R$ ${v.prov_econsig.valor.toFixed(2)}.`
        });
    }

    const temErro = checks.some(c => c.status === 'erro');
    const temAlerta = checks.some(c => c.status === 'alerta');
    const statusGeral = temErro ? 'erro' : temAlerta ? 'alerta' : 'ok';

    return {
        filial: col.filial,
        matricula: col.matricula,
        nome: col.nome,
        funcao: funcaoDesc,
        dataAdmissao,
        admissao: dataAdmissao,
        sitFolha,
        situacao: sitFolha,
        categoria: col.categoria,
        salarioBase: col.salario,
        avos: `${diasTrabalhados}d`,
        avosEsperados: `${diasTrabalhados}d`,
        totalProventos: somaProventos,
        totalDescontos: somaDescontos,
        liquido: liqCalculado,
        inss: 0,
        irrf: 0,
        fgts: 0,
        deducaoMaternidade: 0,
        statusGeral,
        checks
    };
}

/**
 * Executa a auditoria completa do relatório de Adiantamento (SIGA/GPER106).
 */
export function auditarGper106Adiantamento(dadosFolha, configUsuario = {}) {
    const colaboradores = dadosFolha?.colaboradores || [];
    const meta = dadosFolha?.meta || {};
    const { ano, mes } = obterCompetenciaMesAno(meta);
    const definicoesVerbas = obterDefinicoesVerbas(configUsuario.verbasCustom || {});

    const resultadosColaboradores = colaboradores.map(col =>
        auditarColaboradorAdiantamento(col, { ano, mes, definicoesVerbas })
    );

    const somaEmpresa = {
        proventos: round2(resultadosColaboradores.reduce((a, c) => a + c.totalProventos, 0)),
        descontos: round2(resultadosColaboradores.reduce((a, c) => a + c.totalDescontos, 0)),
        liquido: round2(resultadosColaboradores.reduce((a, c) => a + c.liquido, 0)),
        fgts: 0,
        inss: 0,
        irrf: 0,
        deducaoMaternidade: 0
    };

    const totEmp = dadosFolha?.totalEmpresa || {};
    const batimentoEmpresaOk =
        (!totEmp.totalProventos || diffCentavos(somaEmpresa.proventos, totEmp.totalProventos) <= 0.10) &&
        (!totEmp.totalDescontos || diffCentavos(somaEmpresa.descontos, totEmp.totalDescontos) <= 0.10) &&
        (!totEmp.liquido || diffCentavos(somaEmpresa.liquido, totEmp.liquido) <= 0.10);

    const kpis = {
        totalColaboradores: resultadosColaboradores.length,
        aprovados: resultadosColaboradores.filter(c => c.statusGeral === 'ok').length,
        comAlertas: resultadosColaboradores.filter(c => c.statusGeral === 'alerta').length,
        comErros: resultadosColaboradores.filter(c => c.statusGeral === 'erro').length,
        ausentesNaFolha: 0,
        ...somaEmpresa
    };

    return {
        modeloId: 'gper106-adiantamento',
        meta,
        parametrosEncargos: {
            aliquotaInssEmpresa: 0,
            aliquotaTerceiros: 0,
            aliquotaRat: 0,
            detectadoAutomaticamente: false
        },
        kpis,
        batimentoEmpresa: {
            ok: batimentoEmpresaOk,
            calculado: somaEmpresa,
            informado: {
                proventos: totEmp.totalProventos || 0,
                descontos: totEmp.totalDescontos || 0,
                liquido: totEmp.liquido || 0,
                situacoes: totEmp.situacoes || {}
            }
        },
        colaboradores: resultadosColaboradores,
        ausentesNaFolha: []
    };
}
