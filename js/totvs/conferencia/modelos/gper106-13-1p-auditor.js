// js/totvs/conferencia/modelos/gper106-13-1p-auditor.js
/**
 * Motor de auditoria da 1ª Parcela / Adiantamento do 13º Salário (TOTVS SIGA/GPER106),
 * com cruzamento opcional do Demonstrativo de Médias (SIGA/GPER080).
 *
 * Reutiliza calcularAvos13 de js/simuladores/calculos-folha.js e a
 * resolução semântica de verbas de js/totvs/conferencia/verbas-config.js.
 */

import { calcularAvos13 } from '../../../simuladores/calculos-folha.js';
import {
    obterDefinicoesVerbas,
    classificarVerba
} from '../verbas-config.js';

function round2(v) {
    return Math.round((Number(v) || 0) * 100) / 100;
}

function trunc2(v) {
    return Math.trunc(((Number(v) || 0) + 1e-9) * 100) / 100;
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

function agruparVerbas1aParcela(col, definicoes) {
    const mapa = {
        parcela_1_13: { ref: 0, valor: 0, itens: [] },
        media_1_13_valor: { ref: 0, valor: 0, itens: [] },
        media_1_13_horas: { ref: 0, valor: 0, itens: [] },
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
        mapa.outrosDescontos.push(d);
    }

    return mapa;
}

/**
 * Audita um único colaborador da 1ª Parcela do 13º Salário (GPER106 + GPER080 opcional).
 */
function auditarColaborador1aParcela(col, ctx) {
    const { dataReferencia13, definicoesVerbas, mediasCol } = ctx;
    const checks = [];

    const v = agruparVerbas1aParcela(col, definicoesVerbas);
    const bases = col.basesMap || {};

    // 1. Batimento Horizontal (Proventos - Descontos = Líquido e J65)
    const somaProventos = round2(col.proventos.reduce((acc, p) => acc + p.valor, 0));
    const somaDescontos = round2(col.descontos.reduce((acc, d) => acc + d.valor, 0));
    const liquidoCalculado = round2(somaProventos - somaDescontos);
    const liquidoInformado = col.totaisInformados?.liquido ?? liquidoCalculado;
    const provInformado = col.totaisInformados?.totalProventos ?? somaProventos;
    const descInformado = col.totaisInformados?.totalDescontos ?? somaDescontos;
    const baseLiq1a = bases.J65;

    const batOk =
        diffCentavos(somaProventos, provInformado) <= 0.02 &&
        diffCentavos(somaDescontos, descInformado) <= 0.02 &&
        diffCentavos(liquidoCalculado, liquidoInformado) <= 0.02 &&
        (baseLiq1a == null || diffCentavos(liquidoCalculado, baseLiq1a) <= 0.02);

    checks.push({
        id: 'batimento_horizontal',
        titulo: 'Batimento Horizontal (Proventos - Descontos = Líquido)',
        status: batOk ? 'ok' : 'erro',
        esperado: liquidoCalculado,
        encontrado: liquidoInformado,
        mensagem: batOk
            ? `Soma de proventos (R$ ${somaProventos.toFixed(2)}), descontos (R$ ${somaDescontos.toFixed(2)}), líquido e base J65 conferem.`
            : `Divergência no fechamento: calculado R$ ${liquidoCalculado.toFixed(2)}, informado R$ ${liquidoInformado.toFixed(2)}${baseLiq1a != null ? ` (J65: R$ ${baseLiq1a.toFixed(2)})` : ''}.`
    });

    // 2. Avos de 13º e Referência Proporcional (Avos × Perc.Adto%)
    const dtAdmis = parseDataBR(col.dataAdmissao);
    const avosEsperados = dtAdmis ? calcularAvos13(dtAdmis, dataReferencia13) : 12;
    const percAdto = col.percAdto > 0 ? col.percAdto : 50;
    const refEsperada = round2(avosEsperados * (percAdto / 100));
    const refParcela = v.parcela_1_13.ref;

    if (refParcela > 0) {
        const refOk = Math.abs(refParcela - refEsperada) <= 0.05;
        const temAfastamento = col.sitFolha && col.sitFolha !== 'NORMAL';
        checks.push({
            id: 'avos_13_1p',
            titulo: `Avos e Percentual de Adiantamento (${percAdto}%)`,
            status: refOk ? 'ok' : (temAfastamento ? 'alerta' : 'erro'),
            esperado: refEsperada,
            encontrado: refParcela,
            mensagem: refOk
                ? `Referência ${refParcela.toFixed(2)} confere (${avosEsperados}/12 avos × ${percAdto}%, admissão ${col.dataAdmissao || '-'}).`
                : `Referência ${refParcela.toFixed(2)} difere de ${refEsperada.toFixed(2)} (${avosEsperados}/12 avos × ${percAdto}% pela admissão ${col.dataAdmissao || '-'}${temAfastamento ? `; situação ${col.sitFolha}` : ''}).`
        });
    } else if (somaProventos > 0) {
        checks.push({
            id: 'avos_13_1p',
            titulo: `Avos e Percentual de Adiantamento (${percAdto}%)`,
            status: 'alerta',
            esperado: refEsperada,
            encontrado: 0,
            mensagem: `Verba fixa de 1ª parcela (263) não identificada; confirme o código configurado.`
        });
    }

    // 3. Cálculo da Parcela Fixa (Salário / 12 × Ref)
    if (v.parcela_1_13.valor > 0 && col.salario > 0) {
        const refCalc = refParcela > 0 ? refParcela : refEsperada;
        const fixoEsperado = round2((col.salario / 12) * refCalc);
        const fixoOk = diffCentavos(v.parcela_1_13.valor, fixoEsperado) <= 0.02;
        checks.push({
            id: 'calculo_fixo_1p',
            titulo: 'Cálculo Parcela Fixa (Salário Base / 12 × Ref)',
            status: fixoOk ? 'ok' : 'erro',
            esperado: fixoEsperado,
            encontrado: v.parcela_1_13.valor,
            mensagem: fixoOk
                ? `Valor fixo confere (${col.salario.toFixed(2)} / 12 × ${refCalc.toFixed(2)} = R$ ${fixoEsperado.toFixed(2)}).`
                : `Esperado R$ ${fixoEsperado.toFixed(2)} (${col.salario.toFixed(2)} / 12 × ${refCalc.toFixed(2)}), encontrado R$ ${v.parcela_1_13.valor.toFixed(2)}.`
        });
    }

    // 4. Médias de Variáveis e Horas Extras (266 + 268) + Cruzamento GPER080
    const totalMediasFolha = round2(v.media_1_13_valor.valor + v.media_1_13_horas.valor);
    if (mediasCol) {
        const refValor = v.media_1_13_valor.ref || refParcela || refEsperada;
        const refHoras = v.media_1_13_horas.ref || refParcela || refEsperada;
        const outrosEsperado = round2((mediasCol.totais?.outrosPgto || 0) * (refValor / 12));
        const hextEsperado = round2((mediasCol.totais?.hExtPgto || 0) * (refHoras / 12));
        const totalMediasEsperado = round2(outrosEsperado + hextEsperado);

        const diffTotal = diffCentavos(totalMediasFolha, totalMediasEsperado);
        const diffOutros = diffCentavos(v.media_1_13_valor.valor, outrosEsperado);
        const diffHext = diffCentavos(v.media_1_13_horas.valor, hextEsperado);
        const mediasOk = diffTotal <= 0.05 && diffOutros <= 0.05 && diffHext <= 0.05;
        // Pequena variação de até 2% costuma ocorrer quando o GPER080 usa salário atualizado vs original
        const pequenaVariacao = !mediasOk && totalMediasEsperado > 0 && (diffTotal / totalMediasEsperado) <= 0.02;

        checks.push({
            id: 'medias_13_1p',
            titulo: 'Médias 1ª Parcela × GPER080',
            status: mediasOk ? 'ok' : (pequenaVariacao ? 'alerta' : 'erro'),
            esperado: totalMediasEsperado,
            encontrado: totalMediasFolha,
            mensagem: mediasOk
                ? `Médias conferem com GPER080: Valor R$ ${v.media_1_13_valor.valor.toFixed(2)} (${refValor.toFixed(2)}/12) + Horas R$ ${v.media_1_13_horas.valor.toFixed(2)} (${refHoras.toFixed(2)}/12).`
                : pequenaVariacao
                    ? `Pequena variação com GPER080 (esperado R$ ${totalMediasEsperado.toFixed(2)}, folha R$ ${totalMediasFolha.toFixed(2)}) — comum quando há reajuste salarial no período.`
                    : `Divergência nas médias × GPER080: esperado R$ ${totalMediasEsperado.toFixed(2)} (Valor R$ ${outrosEsperado.toFixed(2)} + HE R$ ${hextEsperado.toFixed(2)}), encontrado R$ ${totalMediasFolha.toFixed(2)}.`
        });
    } else if (totalMediasFolha > 0) {
        checks.push({
            id: 'medias_13_1p',
            titulo: 'Médias de Variáveis e Horas Extras',
            status: 'ok',
            esperado: totalMediasFolha,
            encontrado: totalMediasFolha,
            mensagem: `Médias somam R$ ${totalMediasFolha.toFixed(2)} (Valor R$ ${v.media_1_13_valor.valor.toFixed(2)} + Horas R$ ${v.media_1_13_horas.valor.toFixed(2)}). Anexe o GPER080 para auditar mês a mês.`
        });
    } else {
        checks.push({
            id: 'medias_13_1p',
            titulo: 'Médias de Variáveis e Horas Extras',
            status: 'ok',
            esperado: 0,
            encontrado: 0,
            mensagem: 'Sem médias de variáveis ou horas extras lançadas na 1ª parcela.'
        });
    }

    // 5. Descontos na 1ª Parcela (INSS/IRRF incidem apenas na 2ª parcela)
    checks.push({
        id: 'sem_inss_irrf_1p',
        titulo: 'Isenção de INSS e IRRF na 1ª Parcela',
        status: somaDescontos === 0 ? 'ok' : 'alerta',
        esperado: 0,
        encontrado: somaDescontos,
        mensagem: somaDescontos === 0
            ? 'Sem descontos na 1ª parcela (INSS e IRRF incidem apenas na 2ª parcela).'
            : `Foram descontados R$ ${somaDescontos.toFixed(2)} na 1ª parcela — confirme se trata de pensão judicial ou desconto indevido.`
    });

    // 6. FGTS 13º (D31 / D32): 8% CLT ou 2% Aprendiz
    const ehAprendiz = col.catFunc === '7' || /APRENDIZ/i.test(col.funcaoDescricao || '');
    const aliquotaFgts = ehAprendiz ? 0.02 : 0.08;
    const baseFgts = bases.D31 ?? somaProventos;
    const fgtsEncontrado = bases.D32 ?? 0;
    const fgtsTrunc = trunc2(baseFgts * aliquotaFgts);
    const fgtsRound = round2(baseFgts * aliquotaFgts);
    const baseFgtsOk = diffCentavos(baseFgts, somaProventos) <= 0.02;
    const fgtsOk = baseFgtsOk && (
        diffCentavos(fgtsEncontrado, fgtsTrunc) <= 0.02 ||
        diffCentavos(fgtsEncontrado, fgtsRound) <= 0.02
    );

    checks.push({
        id: 'fgts_13_1p',
        titulo: `FGTS 13º (${ehAprendiz ? 'Aprendiz 2%' : 'CLT 8%'})`,
        status: fgtsOk ? 'ok' : 'erro',
        esperado: fgtsTrunc,
        encontrado: fgtsEncontrado,
        mensagem: fgtsOk
            ? `Base D31 (R$ ${baseFgts.toFixed(2)}) e FGTS D32 (R$ ${fgtsEncontrado.toFixed(2)}) conferem.`
            : `FGTS divergente: esperado R$ ${fgtsTrunc.toFixed(2)} (${(aliquotaFgts * 100).toFixed(0)}% sobre R$ ${baseFgts.toFixed(2)}), encontrado D32 = R$ ${fgtsEncontrado.toFixed(2)}.`
    });

    const temErro = checks.some(c => c.status === 'erro');
    const temAlerta = checks.some(c => c.status === 'alerta');
    const statusGeral = temErro ? 'erro' : temAlerta ? 'alerta' : 'ok';

    return {
        filial: col.filial,
        matricula: col.matricula,
        nome: col.nome,
        funcao: col.funcaoDescricao,
        centroCusto: col.centroCustoDescricao,
        dataAdmissao: col.dataAdmissao,
        catFunc: col.catFunc,
        sitFolha: col.sitFolha,
        salario: col.salario,
        avosCalculados: avosEsperados,
        avosFolha: refParcela,
        totalProventos: somaProventos,
        totalDescontos: somaDescontos,
        liquido: liquidoCalculado,
        fgts: fgtsEncontrado,
        deducaoMaternidade: 0,
        irrf: 0,
        inss: 0,
        adiantamento: 0,
        statusGeral,
        errosCount: checks.filter(c => c.status === 'erro').length,
        alertasCount: checks.filter(c => c.status === 'alerta').length,
        // A tela e os relatórios leem `regra` e `diferenca`, como nos demais auditores.
        checks: checks.map(c => ({
            regra: c.titulo,
            diferenca: round2(c.encontrado - c.esperado),
            provento: /^(Cálculo Parcela Fixa|Médias 1ª Parcela)/.test(c.titulo),
            ...c
        })),
        mediasDetalhe: mediasCol || null,
        raw: col
    };
}

/**
 * Executa a auditoria completa da 1ª Parcela do 13º Salário (GPER106 + GPER080 opcional).
 */
export function auditarGper106PrimeiraParcela(dadosFolha, dadosMedias = null, configUsuario = {}) {
    const colaboradores = dadosFolha?.colaboradores || [];
    const meta = dadosFolha?.meta || {};
    const dtRef = parseDataBR(meta.dtRef) || new Date(2026, 10, 30);
    const dataReferencia13 = new Date(dtRef.getFullYear(), 11, 31);

    const definicoesVerbas = obterDefinicoesVerbas(configUsuario.verbasCustom || {});
    const mapaMedias = dadosMedias?.porMatricula || {};

    const resultadosColaboradores = colaboradores.map(col =>
        auditarColaborador1aParcela(col, {
            dataReferencia13,
            definicoesVerbas,
            mediasCol: mapaMedias[col.matricula] || null
        })
    );

    const matriculasFolha = new Set(colaboradores.map(c => c.matricula));
    const ausentesNaFolha = (dadosMedias?.colaboradores || [])
        .filter(m => m.matricula && !matriculasFolha.has(m.matricula))
        .map(m => ({
            matricula: m.matricula,
            nome: m.nome,
            admissao: m.admissao,
            mediaTotal: m.totais?.mediaPgtoGeral || 0,
            adiantamento: m.totalAdiantamento || 0
        }));

    const somaEmpresa = {
        proventos: round2(resultadosColaboradores.reduce((a, c) => a + c.totalProventos, 0)),
        descontos: round2(resultadosColaboradores.reduce((a, c) => a + c.totalDescontos, 0)),
        liquido: round2(resultadosColaboradores.reduce((a, c) => a + c.liquido, 0)),
        fgts: round2(resultadosColaboradores.reduce((a, c) => a + c.fgts, 0)),
        inss: 0,
        irrf: 0,
        deducaoMaternidade: 0
    };

    const totEmp = dadosFolha?.totalEmpresa || {};
    const batimentoEmpresaOk =
        (!totEmp.totalProventos || diffCentavos(somaEmpresa.proventos, totEmp.totalProventos) <= 0.05) &&
        (!totEmp.totalDescontos || diffCentavos(somaEmpresa.descontos, totEmp.totalDescontos) <= 0.05) &&
        (!totEmp.liquido || diffCentavos(somaEmpresa.liquido, totEmp.liquido) <= 0.05);

    const kpis = {
        totalColaboradores: resultadosColaboradores.length,
        aprovados: resultadosColaboradores.filter(c => c.statusGeral === 'ok').length,
        comAlertas: resultadosColaboradores.filter(c => c.statusGeral === 'alerta').length,
        comErros: resultadosColaboradores.filter(c => c.statusGeral === 'erro').length,
        ausentesNaFolha: ausentesNaFolha.length,
        ...somaEmpresa
    };

    return {
        meta,
        parametrosEncargos: {
            aliquotaInssEmpresa: 0,
            aliquotaTerceiros: 0,
            aliquotaRat: 0,
            detectadoAutomaticamente: false,
            naoAplicaNa1aParcela: true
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
        ausentesNaFolha
    };
}
