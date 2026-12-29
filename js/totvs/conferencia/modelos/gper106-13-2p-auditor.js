// js/totvs/conferencia/modelos/gper106-13-2p-auditor.js
/**
 * Motor de auditoria da 2ª Parcela do 13º Salário (TOTVS SIGA/GPER106),
 * com cruzamento opcional do Demonstrativo de Médias (SIGA/GPER080).
 *
 * Reutiliza integralmente as funções oficiais de js/simuladores/calculos-folha.js
 * e js/simuladores/tabelas.js (sem reimplementar INSS, IRRF ou avos).
 */

import {
    calcularAvos13,
    calcularINSS,
    calcularIRRFCompleto
} from '../../../simuladores/calculos-folha.js';
import {
    TETO_INSS,
    VALOR_DEDUCAO_DEPENDENTE
} from '../../../simuladores/tabelas.js';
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

/**
 * Auto-detecta alíquotas de Terceiros (B70) e RAT/SAT (B73) a partir dos
 * próprios colaboradores do relatório (mediana das alíquotas encontradas).
 */
export function detectarParametrosEncargos(colaboradores) {
    const taxasTerc = [];
    const taxasRat = [];

    for (const c of colaboradores) {
        const prov = c.totaisInformados?.totalProventos || 0;
        const e12 = c.basesMap?.E12 || 0;
        const base = e12 > 0 && c.basesMap?.B18 ? c.basesMap.B18 : prov;
        if (base <= 0) continue;

        if (c.basesMap?.B70 != null) {
            taxasTerc.push(round2((c.basesMap.B70 / base) * 100));
        }
        if (c.basesMap?.B73 != null) {
            taxasRat.push(round2((c.basesMap.B73 / base) * 100));
        }
    }

    const mediana = (arr, fallback) => {
        if (!arr.length) return fallback;
        const ord = [...arr].sort((a, b) => a - b);
        const mid = Math.floor(ord.length / 2);
        return Math.round(ord[mid] * 10) / 10; // arredonda para 1 casa decimal (ex: 5.8, 1.5)
    };

    return {
        aliquotaInssEmpresa: 20.0,
        aliquotaTerceiros: mediana(taxasTerc, 5.8),
        aliquotaRat: mediana(taxasRat, 1.5),
        detectadoAutomaticamente: taxasTerc.length > 0 || taxasRat.length > 0
    };
}

function agruparVerbasPorTipo(col, definicoes) {
    const mapa = {
        parcela_2_13: { ref: 0, valor: 0, itens: [] },
        media_13_valor: { ref: 0, valor: 0, itens: [] },
        media_13_horas: { ref: 0, valor: 0, itens: [] },
        parcela_2_13_mat: { ref: 0, valor: 0, itens: [] },
        media_13_mat_horas: { ref: 0, valor: 0, itens: [] },
        inss_13: { ref: 0, valor: 0, itens: [] },
        irrf_13: { ref: 0, valor: 0, itens: [] },
        desc_adiant_13: { ref: 0, valor: 0, itens: [] },
        outrosProventos: [],
        outrosDescontos: []
    };

    for (const p of col.proventos) {
        const id = classificarVerba(p, definicoes);
        if (id && mapa[id]) {
            mapa[id].ref += p.ref;
            mapa[id].valor = round2(mapa[id].valor + p.valor);
            mapa[id].itens.push(p);
        } else {
            mapa.outrosProventos.push(p);
        }
    }

    for (const d of col.descontos) {
        const id = classificarVerba(d, definicoes);
        if (id && mapa[id]) {
            mapa[id].ref += d.ref;
            mapa[id].valor = round2(mapa[id].valor + d.valor);
            mapa[id].itens.push(d);
        } else {
            mapa.outrosDescontos.push(d);
        }
    }

    return mapa;
}

/**
 * Audita um único colaborador do GPER106 (e opcionalmente cruza com GPER080).
 */
function auditarColaborador(col, opcoes) {
    const {
        dataReferencia13,
        parametrosEncargos,
        definicoesVerbas,
        mediasCol
    } = opcoes;

    const checks = [];
    const v = agruparVerbasPorTipo(col, definicoesVerbas);
    const bases = col.basesMap || {};

    const somaProventos = round2(col.proventos.reduce((acc, i) => acc + i.valor, 0));
    const somaDescontos = round2(col.descontos.reduce((acc, i) => acc + i.valor, 0));
    const liquidoCalculado = round2(somaProventos - somaDescontos);
    const totInf = col.totaisInformados || {
        totalProventos: somaProventos,
        totalDescontos: somaDescontos,
        liquido: liquidoCalculado
    };

    // 1. Batimento Horizontal
    const okHoriz =
        diffCentavos(somaProventos, totInf.totalProventos) <= 0.01 &&
        diffCentavos(somaDescontos, totInf.totalDescontos) <= 0.01 &&
        diffCentavos(liquidoCalculado, totInf.liquido) <= 0.01 &&
        (bases.J68 == null || diffCentavos(liquidoCalculado, bases.J68) <= 0.01);

    checks.push({
        regra: 'Batimento Horizontal (Proventos - Descontos = Líquido)',
        status: okHoriz ? 'ok' : 'erro',
        esperado: liquidoCalculado,
        encontrado: totInf.liquido,
        diferenca: round2(totInf.liquido - liquidoCalculado),
        mensagem: okHoriz
            ? 'Soma de proventos, descontos, líquido e base J68 conferem.'
            : `Divergência nos totais: calculado ${liquidoCalculado.toFixed(2)} vs informado ${totInf.liquido.toFixed(2)}.`
    });

    // 2. Salário Base (J55) — Mensalista vs Horista
    const ehHorista = String(col.catFunc).toUpperCase() === 'H';
    const salBaseEsperado = ehHorista ? round2(col.salario * col.hrsMensais) : col.salario;
    const j55 = bases.J55 ?? salBaseEsperado;
    const diffSal = diffCentavos(salBaseEsperado, j55);

    checks.push({
        regra: `Salário Base Contratual (${ehHorista ? 'Horista' : 'Mensalista'})`,
        status: diffSal <= 0.02 ? 'ok' : 'erro',
        esperado: salBaseEsperado,
        encontrado: j55,
        diferenca: round2(j55 - salBaseEsperado),
        mensagem: diffSal <= 0.02
            ? `Salário base J55 confere (${ehHorista ? `${col.salario} × ${col.hrsMensais}h` : 'mensal'}).`
            : `Divergência no J55: esperado ${salBaseEsperado.toFixed(2)}, encontrado ${j55.toFixed(2)}.`
    });

    // 3. Avos de 13º Salário
    const dtAdmis = parseDataBR(col.dataAdmissao);
    const avosTotaisFolha = round2(v.parcela_2_13.ref + v.parcela_2_13_mat.ref);
    let statusAvos = 'ok';
    let msgAvos = `Avos de 13º (${avosTotaisFolha}/12) compatíveis com admissão ${col.dataAdmissao}.`;
    let avosEsperados = avosTotaisFolha;

    if (dtAdmis && dataReferencia13) {
        avosEsperados = calcularAvos13(dtAdmis, dataReferencia13);
        if (col.sitFolha === 'AFASTADO') {
            if (avosTotaisFolha < avosEsperados) {
                statusAvos = 'alerta';
                msgAvos = `Colaborador AFASTADO (${col.sitPeriodo || 'período não informado'}): recebeu ${avosTotaisFolha}/12 avos (admissão daria ${avosEsperados}/12). Conferir tipo de afastamento (doença comum x acidente de trabalho).`;
            } else if (avosTotaisFolha !== avosEsperados) {
                statusAvos = 'erro';
                msgAvos = `Avos divergentes para afastado: folha ${avosTotaisFolha}, máximo pela admissão ${avosEsperados}.`;
            }
        } else if (avosTotaisFolha !== avosEsperados) {
            statusAvos = 'erro';
            msgAvos = `Avos divergentes pela regra dos 15 dias: esperado ${avosEsperados}/12, encontrado ${avosTotaisFolha}/12.`;
        } else if (col.sitFolha === 'FERIAS') {
            msgAvos = `Em FÉRIAS (${col.sitPeriodo || ''}): manteve corretamente ${avosTotaisFolha}/12 avos.`;
        }
    }

    if (v.parcela_2_13_mat.valor > 0) {
        msgAvos += ` Inclui ${v.parcela_2_13_mat.ref} avos de Licença-Maternidade (dedução E12: R$ ${(bases.E12 || 0).toFixed(2)}).`;
    }

    checks.push({
        regra: 'Avos de 13º Salário (Regra 15 dias / Situação)',
        status: statusAvos,
        esperado: avosEsperados,
        encontrado: avosTotaisFolha,
        diferenca: round2(avosTotaisFolha - avosEsperados),
        mensagem: msgAvos
    });

    // 4. Cálculo da Parcela Fixa (Salário Base / 12 × Avos)
    const valorFixoEsperado = round2((j55 / 12) * avosTotaisFolha);
    const valorFixoEncontrado = round2(v.parcela_2_13.valor + v.parcela_2_13_mat.valor);
    const diffFixo = diffCentavos(valorFixoEsperado, valorFixoEncontrado);

    checks.push({
        regra: 'Cálculo Parcela Fixa (Salário Base / 12 × Avos)',
        provento: true,
        status: diffFixo <= 0.03 ? 'ok' : 'erro',
        esperado: valorFixoEsperado,
        encontrado: valorFixoEncontrado,
        diferenca: round2(valorFixoEncontrado - valorFixoEsperado),
        mensagem: diffFixo <= 0.03
            ? `Valor fixo confere (${j55.toFixed(2)} / 12 × ${avosTotaisFolha} = ${valorFixoEsperado.toFixed(2)}).`
            : `Parcela fixa divergente: esperado ${valorFixoEsperado.toFixed(2)}, encontrado ${valorFixoEncontrado.toFixed(2)}.`
    });

    // 5. Médias (317 / 319 / 326) e Cruzamento com GPER080
    const medHorasFolha = round2(v.media_13_horas.valor + v.media_13_mat_horas.valor);
    const medValorFolha = v.media_13_valor.valor;

    if (mediasCol) {
        const diffMedVal = diffCentavos(mediasCol.totais.outrosPgto, medValorFolha);
        const diffMedHrs = diffCentavos(mediasCol.totais.hExtPgto, medHorasFolha);
        const maxDiffMed = Math.max(diffMedVal, diffMedHrs);

        let statusMed = 'ok';
        if (maxDiffMed > 0.03) statusMed = 'erro';
        else if (maxDiffMed > 0.005) statusMed = 'alerta';

        checks.push({
            regra: 'Médias 13º (Folha × Demonstrativo GPER080)',
            provento: true,
            status: statusMed,
            esperado: round2(mediasCol.totais.outrosPgto + mediasCol.totais.hExtPgto),
            encontrado: round2(medValorFolha + medHorasFolha),
            diferenca: round2((medValorFolha + medHorasFolha) - (mediasCol.totais.outrosPgto + mediasCol.totais.hExtPgto)),
            mensagem: statusMed === 'ok'
                ? `Médias batem 100% com GPER080 (Outros: ${medValorFolha.toFixed(2)} | H.Ext: ${medHorasFolha.toFixed(2)}).`
                : statusMed === 'alerta'
                    ? `Diferença mínima de arredondamento (R$ ${maxDiffMed.toFixed(2)}) entre GPER080 e Folha.`
                    : `Divergência nas médias vs GPER080: Outros (${medValorFolha.toFixed(2)} vs ${mediasCol.totais.outrosPgto.toFixed(2)}) | H.Ext (${medHorasFolha.toFixed(2)} vs ${mediasCol.totais.hExtPgto.toFixed(2)}).`
        });
    } else if (medValorFolha > 0 || medHorasFolha > 0) {
        const avosMedHoras = round2(v.media_13_horas.ref + v.media_13_mat_horas.ref);
        const refDivergente =
            (v.media_13_valor.valor > 0 && v.media_13_valor.ref !== avosTotaisFolha) ||
            (medHorasFolha > 0 && avosMedHoras !== avosTotaisFolha);
        checks.push({
            regra: 'Médias de Variáveis e Horas Extras',
            status: refDivergente ? 'alerta' : 'ok',
            esperado: avosTotaisFolha,
            encontrado: v.media_13_valor.valor > 0 ? v.media_13_valor.ref : avosMedHoras,
            diferenca: 0,
            mensagem: refDivergente
                ? 'Avos das médias diferem dos avos do 13º fixo. Anexe o GPER080 para auditar a memória.'
                : `Médias somam R$ ${round2(medValorFolha + medHorasFolha).toFixed(2)} (anexe o GPER080 para auditar mês a mês).`
        });
    }

    // 6. Desconto da 1ª Parcela (946)
    const adtoFolha = v.desc_adiant_13.valor;
    if (mediasCol) {
        const diffAdto = diffCentavos(mediasCol.totalAdiantamento, adtoFolha);
        checks.push({
            regra: 'Desconto 1ª Parcela (Folha × GPER080)',
            status: diffAdto <= 0.02 ? 'ok' : 'erro',
            esperado: mediasCol.totalAdiantamento,
            encontrado: adtoFolha,
            diferenca: round2(adtoFolha - mediasCol.totalAdiantamento),
            mensagem: diffAdto <= 0.02
                ? `Desconto 1ª parcela (R$ ${adtoFolha.toFixed(2)}) bate exatamente com o GPER080.`
                : `Divergência no desconto da 1ª parcela: GPER080 informa ${mediasCol.totalAdiantamento.toFixed(2)}, folha descontou ${adtoFolha.toFixed(2)}.`
        });
    } else if (somaProventos > 0) {
        const percAdtoEfetivo = (adtoFolha / somaProventos) * 100;
        const alertaAdto = adtoFolha > 0 && col.percAdto > 0 && percAdtoEfetivo > col.percAdto + 8;
        checks.push({
            regra: 'Coerência do Desconto da 1ª Parcela',
            status: alertaAdto ? 'alerta' : 'ok',
            esperado: round2(somaProventos * (col.percAdto / 100)),
            encontrado: adtoFolha,
            diferenca: 0,
            mensagem: alertaAdto
                ? `Adiantamento representa ${percAdtoEfetivo.toFixed(1)}% do bruto atual (acima de ${col.percAdto}% — comum quando médias até nov eram maiores; confirme no GPER080).`
                : `Desconto de adiantamento: R$ ${adtoFolha.toFixed(2)} (${percAdtoEfetivo.toFixed(1)}% do bruto).`
        });
    }

    // 7. INSS 13º Progressivo + Faixas + Teto
    const inssFolha = v.inss_13.valor;
    const inssEsperado = round2(calcularINSS(somaProventos));
    const somaFaixasInss = round2((bases.E50 || 0) + (bases.E51 || 0) + (bases.E52 || 0) + (bases.E53 || 0));
    const diffInss = diffCentavos(inssEsperado, inssFolha);
    const okFaixas = bases.E50 == null || diffCentavos(somaFaixasInss, inssFolha) <= 0.02;
    const okTeto = bases.B04 == null || bases.B04 <= TETO_INSS + 0.01;

    let statusInss = 'ok';
    if (diffInss > 0.05 || !okFaixas || !okTeto) statusInss = 'erro';
    else if (diffInss > 0.02) statusInss = 'alerta';

    checks.push({
        regra: 'INSS 13º Salário (Progressivo / Teto / Faixas)',
        status: statusInss,
        esperado: inssEsperado,
        encontrado: inssFolha,
        diferenca: round2(inssFolha - inssEsperado),
        mensagem: statusInss === 'ok'
            ? `INSS progressivo confere (R$ ${inssFolha.toFixed(2)})${bases.B05 ? ` — acima do teto: R$ ${bases.B05.toFixed(2)}` : ''}.`
            : `INSS esperado ${inssEsperado.toFixed(2)}, encontrado ${inssFolha.toFixed(2)} (soma faixas: ${somaFaixasInss.toFixed(2)}).`
    });

    // 8. IRRF 13º (Dedução Legal vs Simplificado + Redução 2026)
    const irrfFolha = v.irrf_13.valor;
    const irrfCalc = calcularIRRFCompleto(somaProventos, inssFolha, col.depIR);
    const irrfEsperado = round2(irrfCalc.impostoFinal);
    const irrfBruto = round2(irrfCalc.impostoFinal);
    const irrfEsperadoAjustado = irrfBruto <= 10.00 ? 0 : irrfBruto;
    const diffIrrf = diffCentavos(irrfEsperadoAjustado, irrfFolha);

    const dedDepEsperada = round2(col.depIR * VALOR_DEDUCAO_DEPENDENTE);
    const okDedDep = col.depIR === 0 || bases.E37 == null || diffCentavos(dedDepEsperada, bases.E37) <= 0.02;

    let statusIrrf = 'ok';
    if (diffIrrf > 0.10 || !okDedDep) statusIrrf = 'erro';
    else if (diffIrrf > 0.02) statusIrrf = 'alerta';

    const textoDispensa = irrfBruto > 0 && irrfBruto <= 10.00 && irrfFolha === 0
        ? ` — dispensado por ser ≤ R$ 10,00 (apurado R$ ${irrfBruto.toFixed(2)})`
        : '';

    checks.push({
        regra: `IRRF 13º (${irrfCalc.modeloVencedor})`,
        status: statusIrrf,
        esperado: irrfEsperadoAjustado,
        encontrado: irrfFolha,
        diferenca: round2(irrfFolha - irrfEsperadoAjustado),
        mensagem: statusIrrf === 'ok'
            ? `IRRF confere (${irrfCalc.modeloVencedor}${textoDispensa}): R$ ${irrfFolha.toFixed(2)}.`
            : `IRRF esperado R$ ${irrfEsperadoAjustado.toFixed(2)} (${irrfCalc.modeloVencedor}), encontrado R$ ${irrfFolha.toFixed(2)}.`
    });

    // 9. FGTS 13º (D31 e D32 — 8% CLT / 2% Aprendiz)
    const ehAprendiz = /APRENDIZ/i.test(col.funcaoDescricao || '');
    const aliquotaFgts = ehAprendiz ? 0.02 : 0.08;
    const baseFgtsEsperada = round2(Math.max(0, somaProventos - adtoFolha));
    const baseFgtsEncontrada = bases.D31 ?? baseFgtsEsperada;
    const fgtsTrunc = trunc2(baseFgtsEncontrada * aliquotaFgts);
    const fgtsRound = round2(baseFgtsEncontrada * aliquotaFgts);
    const fgtsEncontrado = bases.D32 ?? fgtsTrunc;

    const okBaseFgts = diffCentavos(baseFgtsEsperada, baseFgtsEncontrada) <= 0.02;
    const okValorFgts = diffCentavos(fgtsTrunc, fgtsEncontrado) <= 0.01 || diffCentavos(fgtsRound, fgtsEncontrado) <= 0.01;

    checks.push({
        regra: `FGTS 13º (${ehAprendiz ? 'Aprendiz 2%' : 'CLT 8%'})`,
        status: okBaseFgts && okValorFgts ? 'ok' : 'erro',
        esperado: fgtsTrunc,
        encontrado: fgtsEncontrado,
        diferenca: round2(fgtsEncontrado - fgtsTrunc),
        mensagem: okBaseFgts && okValorFgts
            ? `Base D31 (${baseFgtsEncontrada.toFixed(2)}) e FGTS D32 (${fgtsEncontrado.toFixed(2)}) conferem.`
            : `Divergência FGTS: Base D31 ${baseFgtsEncontrada.toFixed(2)} (esp. ${baseFgtsEsperada.toFixed(2)}), FGTS ${fgtsEncontrado.toFixed(2)} (esp. ${fgtsTrunc.toFixed(2)}).`
    });

    // 10. Encargos Patronais (B67, B70, B73)
    const temMaternidade = (bases.E12 || 0) > 0;
    const basePatronal = temMaternidade && bases.B18 != null ? bases.B18 : somaProventos;
    const b67Esp = round2(basePatronal * (parametrosEncargos.aliquotaInssEmpresa / 100));
    const b70Esp = round2(basePatronal * (parametrosEncargos.aliquotaTerceiros / 100));
    const b73Esp = round2(basePatronal * (parametrosEncargos.aliquotaRat / 100));

    const okEncargos =
        (bases.B67 == null || diffCentavos(b67Esp, bases.B67) <= 0.03) &&
        (bases.B70 == null || diffCentavos(b70Esp, bases.B70) <= 0.03) &&
        (bases.B73 == null || diffCentavos(b73Esp, bases.B73) <= 0.03);

    checks.push({
        regra: `Encargos Patronais (Emp ${parametrosEncargos.aliquotaInssEmpresa}% / Terc ${parametrosEncargos.aliquotaTerceiros}% / RAT ${parametrosEncargos.aliquotaRat}%)`,
        status: okEncargos ? 'ok' : 'alerta',
        esperado: round2(b67Esp + b70Esp + b73Esp),
        encontrado: round2((bases.B67 || 0) + (bases.B70 || 0) + (bases.B73 || 0)),
        diferenca: round2(((bases.B67 || 0) + (bases.B70 || 0) + (bases.B73 || 0)) - (b67Esp + b70Esp + b73Esp)),
        mensagem: okEncargos
            ? `Encargos patronais conferem sobre base R$ ${basePatronal.toFixed(2)}${temMaternidade ? ' (excluindo Licença-Maternidade E12)' : ''}.`
            : `Diferença nos encargos patronais (verifique % Terceiros/RAT configurados).`
    });

    // Status geral do colaborador
    const temErro = checks.some(c => c.status === 'erro');
    const temAlerta = checks.some(c => c.status === 'alerta');
    const statusGeral = temErro ? 'erro' : (temAlerta ? 'alerta' : 'ok');

    return {
        matricula: col.matricula,
        nome: col.nome,
        filial: col.filial,
        funcao: col.funcaoDescricao,
        centroCusto: col.centroCustoDescricao,
        dataAdmissao: col.dataAdmissao,
        catFunc: col.catFunc,
        sitFolha: col.sitFolha,
        sitPeriodo: col.sitPeriodo,
        avos: avosTotaisFolha,
        totalProventos: somaProventos,
        totalDescontos: somaDescontos,
        liquido: liquidoCalculado,
        fgts: fgtsEncontrado,
        deducaoMaternidade: bases.E12 || 0,
        irrf: irrfFolha,
        inss: inssFolha,
        adiantamento: adtoFolha,
        statusGeral,
        errosCount: checks.filter(c => c.status === 'erro').length,
        alertasCount: checks.filter(c => c.status === 'alerta').length,
        checks,
        mediasDetalhe: mediasCol || null,
        raw: col
    };
}

/**
 * Executa a auditoria completa do relatório GPER106 (+ GPER080 opcional).
 */
export function auditarGper106(dadosFolha, dadosMedias = null, configUsuario = {}) {
    const colaboradores = dadosFolha?.colaboradores || [];
    const meta = dadosFolha?.meta || {};
    const dtRef = parseDataBR(meta.dtRef) || new Date(2026, 11, 31);
    const dataReferencia13 = new Date(dtRef.getFullYear(), 11, 31);

    const autoEncargos = detectarParametrosEncargos(colaboradores);
    const parametrosEncargos = {
        aliquotaInssEmpresa: configUsuario.aliquotaInssEmpresa ?? autoEncargos.aliquotaInssEmpresa,
        aliquotaTerceiros: configUsuario.aliquotaTerceiros ?? autoEncargos.aliquotaTerceiros,
        aliquotaRat: configUsuario.aliquotaRat ?? autoEncargos.aliquotaRat,
        detectadoAutomaticamente: autoEncargos.detectadoAutomaticamente
    };

    const definicoesVerbas = obterDefinicoesVerbas(configUsuario.verbasCustom || {});
    const mapaMedias = dadosMedias?.porMatricula || {};

    const resultadosColaboradores = colaboradores.map(col =>
        auditarColaborador(col, {
            dataReferencia13,
            parametrosEncargos,
            definicoesVerbas,
            mediasCol: mapaMedias[col.matricula] || null
        })
    );

    // Colaboradores no GPER080 que não constam no GPER106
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

    // Batimento Vertical (Soma dos colaboradores vs Total Empresa)
    const somaEmpresa = {
        proventos: round2(resultadosColaboradores.reduce((a, c) => a + c.totalProventos, 0)),
        descontos: round2(resultadosColaboradores.reduce((a, c) => a + c.totalDescontos, 0)),
        liquido: round2(resultadosColaboradores.reduce((a, c) => a + c.liquido, 0)),
        fgts: round2(resultadosColaboradores.reduce((a, c) => a + c.fgts, 0)),
        inss: round2(resultadosColaboradores.reduce((a, c) => a + c.inss, 0)),
        irrf: round2(resultadosColaboradores.reduce((a, c) => a + c.irrf, 0)),
        deducaoMaternidade: round2(resultadosColaboradores.reduce((a, c) => a + c.deducaoMaternidade, 0))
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
        parametrosEncargos,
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
