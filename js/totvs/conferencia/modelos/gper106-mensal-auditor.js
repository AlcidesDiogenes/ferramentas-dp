// js/totvs/conferencia/modelos/gper106-mensal-auditor.js
/**
 * Motor de auditoria da Folha Mensal (TOTVS SIGA/GPER106).
 *
 * Reutiliza integralmente as funções oficiais de js/simuladores/calculos-folha.js
 * e js/simuladores/tabelas.js (sem reimplementar INSS ou IRRF).
 */

import {
    calcularINSS,
    calcularIRRFCompleto,
    contarRepousosMes,
    calcularDsrVariavel,
    calcularPisoHoraExtra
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

function mediana(arr, fallback, casas = 2) {
    if (!arr.length) return fallback;
    const ord = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(ord.length / 2);
    const fator = Math.pow(10, casas);
    return Math.round(ord[mid] * fator) / fator;
}

function obterBasePatronal(col) {
    const bases = col.basesMap || {};
    if (bases.B18 != null && bases.B18 > 0) return bases.B18;
    const baseInss = round2((bases.B00 || 0) + (bases.B01 || 0) + (bases.B04 || 0));
    if (baseInss > 0) return baseInss;
    return col.totaisInformados?.totalProventos || 0;
}

/**
 * Auto-detecta alíquotas de Terceiros (B70) e RAT/SAT (B73) por filial,
 * pois empresas multi-filiais podem possuir CNAE/FAP/RAT distintos por estabelecimento.
 */
export function detectarParametrosEncargosPorFilial(colaboradores) {
    const grupos = {};
    const todasTerc = [];
    const todasRat = [];

    for (const col of colaboradores) {
        const filial = col.filial || '01';
        if (!grupos[filial]) {
            grupos[filial] = { taxasTerc: [], taxasRat: [] };
        }
        const base = obterBasePatronal(col);
        if (base <= 0) continue;

        const bases = col.basesMap || {};
        if (bases.B70 != null && bases.B70 > 0) {
            const txTerc = round2((bases.B70 / base) * 100);
            grupos[filial].taxasTerc.push(txTerc);
            todasTerc.push(txTerc);
        }
        if (bases.B73 != null && bases.B73 > 0) {
            const txRat = Math.round(((bases.B73 / base) * 100) * 10000) / 10000;
            grupos[filial].taxasRat.push(txRat);
            todasRat.push(txRat);
        }
    }

    const porFilial = {};
    for (const [filial, dados] of Object.entries(grupos)) {
        porFilial[filial] = {
            aliquotaInssEmpresa: 20.0,
            aliquotaTerceiros: mediana(dados.taxasTerc, 5.8, 2),
            aliquotaRat: mediana(dados.taxasRat, 2.0, 4),
            detectadoAutomaticamente: dados.taxasTerc.length > 0 || dados.taxasRat.length > 0
        };
    }

    return {
        porFilial,
        global: {
            aliquotaInssEmpresa: 20.0,
            aliquotaTerceiros: mediana(todasTerc, 5.8, 2),
            aliquotaRat: mediana(todasRat, 2.0, 4),
            detectadoAutomaticamente: todasTerc.length > 0 || todasRat.length > 0
        }
    };
}

function agruparVerbasMensais(col, definicoes) {
    const mapa = {
        salario_mensal: { ref: 0, valor: 0, itens: [] },
        salario_horista: { ref: 0, valor: 0, itens: [] },
        dsr_horista: { ref: 0, valor: 0, itens: [] },
        comissao: { ref: 0, valor: 0, itens: [] },
        dsr_comissao: { ref: 0, valor: 0, itens: [] },
        hora_extra: { ref: 0, valor: 0, itens: [] },
        dsr_hora_extra: { ref: 0, valor: 0, itens: [] },
        salario_familia: { ref: 0, valor: 0, itens: [] },
        insuficiencia_saldo: { ref: 0, valor: 0, itens: [] },
        inss_folha: { ref: 0, valor: 0, itens: [] },
        inss_ferias: { ref: 0, valor: 0, itens: [] },
        irrf_folha: { ref: 0, valor: 0, itens: [] },
        irrf_ferias: { ref: 0, valor: 0, itens: [] },
        adto_quinzenal: { ref: 0, valor: 0, itens: [] },
        faltas: { ref: 0, valor: 0, itens: [] },
        dsr_faltas: { ref: 0, valor: 0, itens: [] },
        pensao_alimenticia: { ref: 0, valor: 0, itens: [] },
        desc_insuficiencia: { ref: 0, valor: 0, itens: [] },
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
        // Comissão, hora extra e seus DSR só contam como provento (ex.: "COMISSAO ADIANT" é desconto).
        if (id && mapa[id] && !['comissao', 'dsr_comissao', 'hora_extra', 'dsr_hora_extra'].includes(id)) {
            mapa[id].ref = round2(mapa[id].ref + d.ref);
            mapa[id].valor = round2(mapa[id].valor + d.valor);
            mapa[id].itens.push(d);
        } else {
            mapa.outrosDescontos.push(d);
        }
    }

    return mapa;
}

function calcularIrComPensao(baseBruta, inssFolha, depIR, pensao) {
    const calc = calcularIRRFCompleto(baseBruta, inssFolha, depIR);
    if (!pensao || pensao <= 0) return calc;

    // Pensão alimentícia judicial é dedução legal da base de IRRF (não acumula com desconto simplificado)
    const baseLegalComPensao = Math.max(0, round2(calc.baseLegal - pensao));
    const calcLegalAjustado = calcularIRRFCompleto(
        round2(baseLegalComPensao + inssFolha + depIR * VALOR_DEDUCAO_DEPENDENTE),
        inssFolha,
        depIR
    );

    if (calcLegalAjustado.impostoLegal <= calc.impostoSimplificado) {
        return {
            ...calcLegalAjustado,
            modeloVencedor: 'Legal (c/ Pensão)',
            impostoFinal: calcLegalAjustado.impostoLegal
        };
    }
    return calc;
}

// Só acusa quando o pago fica mais de R$ 0,05 abaixo do esperado.
const TOLERANCIA_VARIAVEL = 0.05;

/**
 * Dias de repouso e úteis da competência (AAAAMM), ou o número informado na tela.
 * Devolve null quando não dá para saber — o auditor alerta em vez de supor.
 */
function apurarRepousoDsr(competencia, diasRepouso) {
    const m = String(competencia || '').match(/^(\d{4})(0[1-9]|1[0-2])$/);
    if (!m) return null;
    const calendario = contarRepousosMes(Number(m[1]), Number(m[2]));
    if (diasRepouso == null) {
        return { repousos: calendario.repousos, diasUteis: calendario.diasUteis, origem: 'calendário' };
    }
    if (!Number.isInteger(diasRepouso) || diasRepouso < 0 || diasRepouso >= calendario.diasMes) return null;
    return { repousos: diasRepouso, diasUteis: calendario.diasMes - diasRepouso, origem: 'informado' };
}

function checarHoraExtra(col, v) {
    if (v.hora_extra.valor <= 0) return null;
    const regra = 'Hora Extra (piso legal)';
    const pago = v.hora_extra.valor;
    const itens = v.hora_extra.itens.map(i => ({
        horas: i.ref,
        percentual: Number((String(i.descricao).match(/(\d{1,3}(?:[.,]\d+)?)\s*%/)?.[1] || '').replace(',', '.'))
    }));
    const ehHorista = col.salario > 0 && col.salario < 200;
    const calc = itens.every(i => i.percentual > 0 && i.horas > 0)
        ? calcularPisoHoraExtra({
            salarioMensal: ehHorista ? round2(col.salario * col.hrsMensais) : col.salario,
            hrsMensais: col.hrsMensais,
            comissao: v.comissao.valor,
            itens
        })
        : null;

    if (!calc) {
        return {
            regra, status: 'alerta', esperado: pago, encontrado: pago, diferenca: 0,
            mensagem: `Hora extra de R$ ${pago.toFixed(2)} não conferida: falta salário, horas mensais, quantidade de horas ou o percentual na descrição da verba.`
        };
    }

    const ok = round2(calc.piso - pago) <= TOLERANCIA_VARIAVEL;
    // Sem verba de salário na folha, o "Sal." do cadastro pode ser só a garantia mínima
    // do comissionista puro: o piso não é confiável para acusar erro.
    const semSalario = v.comissao.valor > 0 && v.salario_mensal.valor <= 0 && v.salario_horista.valor <= 0;
    const comparacao = `piso R$ ${calc.piso.toFixed(2)}; (salário + comissão) ÷ horas mensais daria R$ ${calc.referencia.toFixed(2)}`;
    return {
        regra,
        provento: true,
        detalhe: 'Abaixo do piso legal',
        status: ok ? 'ok' : semSalario ? 'alerta' : 'erro',
        esperado: calc.piso,
        encontrado: pago,
        diferenca: round2(pago - calc.piso),
        mensagem: ok
            ? `Hora extra paga R$ ${pago.toFixed(2)} atende o piso (${comparacao}).`
            : `Hora extra abaixo do piso: pago R$ ${pago.toFixed(2)} (${comparacao}).${semSalario ? ' Folha sem verba de salário: confirme se há parte fixa.' : ''}`
    };
}

function checarDsr(regra, variavel, pago, repouso, dsrNaoReconhecido) {
    if (variavel <= 0) return null;
    if (pago <= 0 && dsrNaoReconhecido) {
        return {
            regra, status: 'alerta', esperado: 0, encontrado: 0, diferenca: 0,
            mensagem: `DSR não conferido: a verba "${dsrNaoReconhecido.descricao}" não foi reconhecida. Informe o código dela no mapeamento de verbas.`
        };
    }
    if (!repouso) {
        return {
            regra, status: 'alerta', esperado: pago, encontrado: pago, diferenca: 0,
            mensagem: 'DSR não conferido: competência não identificada no PDF ou dias de repouso inválidos.'
        };
    }
    const esperado = calcularDsrVariavel(variavel, repouso.repousos, repouso.diasUteis);
    const ok = round2(esperado - pago) <= TOLERANCIA_VARIAVEL;
    const conta = `R$ ${variavel.toFixed(2)} × ${repouso.repousos} repousos ÷ ${repouso.diasUteis} dias úteis (${repouso.origem})`;
    return {
        regra,
        provento: true,
        detalhe: `${variavel.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} × ${repouso.repousos} repousos ÷ ${repouso.diasUteis} dias úteis`,
        status: ok ? 'ok' : 'erro',
        esperado,
        encontrado: pago,
        diferenca: round2(pago - esperado),
        mensagem: ok
            ? `DSR pago R$ ${pago.toFixed(2)} atende ${conta} = R$ ${esperado.toFixed(2)}.`
            : `DSR a menor: ${conta} = R$ ${esperado.toFixed(2)}, pago R$ ${pago.toFixed(2)}.`
    };
}

function auditarColaboradorMensal(col, ctx) {
    const { encargosFilial, definicoesVerbas, repousoDsr } = ctx;
    const checks = [];
    const bases = col.basesMap || {};
    const sitFolha = col.sitFolha || col.situacao || 'NORMAL';
    const dataAdmissao = col.dataAdmissao || col.admissao || '';
    const funcaoDesc = col.funcaoDescricao || col.funcao || '';
    const v = agruparVerbasMensais(col, definicoesVerbas);

    // 1. Batimento Horizontal (Proventos - Descontos = Líquido)
    const somaProventos = round2(col.proventos.reduce((acc, p) => acc + p.valor, 0));
    const somaDescontos = round2(col.descontos.reduce((acc, d) => acc + d.valor, 0));
    const liqCalculado = round2(somaProventos - somaDescontos);
    const totInf = col.totaisInformados || {};
    const baseLiq = bases.J80 ?? bases.J68;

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
            ? `Soma de proventos, descontos, líquido (${liqCalculado.toFixed(2)}) e base líquida conferem.`
            : `Divergência no batimento: Prov=${somaProventos.toFixed(2)} (inf ${totInf.totalProventos ?? '-'}), Desc=${somaDescontos.toFixed(2)} (inf ${totInf.totalDescontos ?? '-'}), Liq=${liqCalculado.toFixed(2)} (inf ${totInf.liquido ?? '-'}).`
    });

    // 2. Salário Contratual (Mensalista ou Horista/Aprendiz)
    const ehHorista = v.salario_horista.valor > 0 || v.dsr_horista.valor > 0 || (col.salario > 0 && col.salario < 200 && col.hrsMensais > 0);
    const refExibicao = ehHorista
        ? `${round2(v.salario_horista.ref + v.dsr_horista.ref)}h`
        : `${v.salario_mensal.ref || 0}d`;

    if (v.salario_mensal.valor > 0) {
        const refDias = v.salario_mensal.ref || 30;
        const esperadoSal = refDias >= 30
            ? round2(col.salario)
            : round2((col.salario / 30) * refDias);
        const diffSal = diffCentavos(esperadoSal, v.salario_mensal.valor);
        checks.push({
            regra: 'Salário Base Mensalista',
            provento: true,
            status: diffSal <= 0.05 ? 'ok' : 'erro',
            esperado: esperadoSal,
            encontrado: v.salario_mensal.valor,
            diferenca: round2(v.salario_mensal.valor - esperadoSal),
            mensagem: diffSal <= 0.05
                ? `Salário confere (${refDias}d sobre R$ ${col.salario.toFixed(2)} = R$ ${esperadoSal.toFixed(2)}).`
                : `Salário divergente: esperado R$ ${esperadoSal.toFixed(2)} para ${refDias}d, encontrado R$ ${v.salario_mensal.valor.toFixed(2)}.`
        });
    } else if (v.salario_horista.valor > 0 || v.dsr_horista.valor > 0) {
        const totalHrsPagas = round2(v.salario_horista.ref + v.dsr_horista.ref);
        const totalValorHorista = round2(v.salario_horista.valor + v.dsr_horista.valor);
        const esperadoHorista = col.salario < 200
            ? round2(col.salario * totalHrsPagas)
            : round2((col.salario / (col.hrsMensais || 220)) * totalHrsPagas);
        const diffHor = diffCentavos(esperadoHorista, totalValorHorista);
        checks.push({
            regra: 'Salário Horista / DSR (Horas × Valor Hora)',
            provento: true,
            status: diffHor <= 0.05 ? 'ok' : 'erro',
            esperado: esperadoHorista,
            encontrado: totalValorHorista,
            diferenca: round2(totalValorHorista - esperadoHorista),
            mensagem: diffHor <= 0.05
                ? `Horista confere (${totalHrsPagas}h = R$ ${totalValorHorista.toFixed(2)}).`
                : `Divergência no cálculo horista: ${totalHrsPagas}h esperado R$ ${esperadoHorista.toFixed(2)}, pago R$ ${totalValorHorista.toFixed(2)}.`
        });
    } else if (sitFolha === 'AFASTADO' || sitFolha === 'DEMITIDO') {
        checks.push({
            regra: 'Salário Base na Competência',
            status: 'ok',
            esperado: 0,
            encontrado: 0,
            diferenca: 0,
            mensagem: `Colaborador em situação ${sitFolha} sem verba de salário normal nesta folha.`
        });
    }

    // Hora extra e DSR sobre variáveis
    const dsrSolto = v.outrosProventos.find(p => /D\.?S\.?R/i.test(p.descricao));
    checks.push(...[
        checarHoraExtra(col, v),
        checarDsr('DSR sobre Comissão', v.comissao.valor, v.dsr_comissao.valor, repousoDsr, dsrSolto),
        checarDsr('DSR sobre Hora Extra', v.hora_extra.valor, v.dsr_hora_extra.valor, repousoDsr, dsrSolto)
    ].filter(Boolean));

    // 3. Adiantamento Quinzenal
    if (v.adto_quinzenal.valor > 0 && col.percAdto > 0 && col.salario > 0) {
        const salarioCheio = ehHorista && col.salario < 200 && col.hrsMensais > 0
            ? round2(col.salario * col.hrsMensais)
            : col.salario;
        const tetoAdto = round2(salarioCheio * (col.percAdto / 100));
        const acimaTeto = v.adto_quinzenal.valor > tetoAdto + 0.05;
        checks.push({
            regra: `Desconto de Adiantamento (${col.percAdto}%)`,
            status: acimaTeto ? 'alerta' : 'ok',
            esperado: tetoAdto,
            encontrado: v.adto_quinzenal.valor,
            diferenca: round2(v.adto_quinzenal.valor - tetoAdto),
            mensagem: acimaTeto
                ? `Desconto de adiantamento (R$ ${v.adto_quinzenal.valor.toFixed(2)}) excede ${col.percAdto}% do salário contratual (R$ ${tetoAdto.toFixed(2)}).`
                : `Adiantamento descontado (R$ ${v.adto_quinzenal.valor.toFixed(2)}) compatível com ${col.percAdto}% do salário.`
        });
    }

    // 4. INSS Progressivo + Faixas (E40..E43) + Teto
    const baseInss = round2((bases.B00 || 0) + (bases.B01 || 0));
    const inssFolha = round2(v.inss_folha.valor + v.inss_ferias.valor);
    const somaFaixasInss = round2((bases.E40 || 0) + (bases.E41 || 0) + (bases.E42 || 0) + (bases.E43 || 0));
    const temFaixas = bases.E40 != null || bases.E41 != null || bases.E42 != null || bases.E43 != null;
    const temFeriasOutroPeriodo = (bases.B34 || 0) > 0;

    if (baseInss > 0 || inssFolha > 0) {
        const inssEsperado = round2(calcularINSS(baseInss));
        const diffInss = diffCentavos(inssEsperado, inssFolha);
        const okFaixas = !temFaixas || diffCentavos(somaFaixasInss, inssFolha) <= 0.03;
        const okTeto = bases.B00 == null || bases.B00 <= TETO_INSS + 0.01;

        let statusInss = 'ok';
        let msgInss = `INSS progressivo confere (R$ ${inssFolha.toFixed(2)} sobre base R$ ${baseInss.toFixed(2)}).`;

        if (!okTeto) {
            statusInss = 'erro';
            msgInss = `Base B00 (${bases.B00.toFixed(2)}) ultrapassou o teto INSS (${TETO_INSS.toFixed(2)}).`;
        } else if (temFeriasOutroPeriodo && (diffInss > 0.03 || !okFaixas)) {
            statusInss = 'alerta';
            msgInss = `Colaborador com férias de outro período (B34 = R$ ${bases.B34.toFixed(2)}); faixas E40..E43 somam R$ ${somaFaixasInss.toFixed(2)} e INSS descontado na folha foi R$ ${inssFolha.toFixed(2)}.`;
        } else if (diffInss > 0.03) {
            statusInss = 'erro';
            msgInss = `INSS divergente: esperado R$ ${inssEsperado.toFixed(2)} sobre base R$ ${baseInss.toFixed(2)}, encontrado R$ ${inssFolha.toFixed(2)}.`;
        } else if (!okFaixas) {
            statusInss = 'alerta';
            msgInss = `Soma das faixas E40..E43 (R$ ${somaFaixasInss.toFixed(2)}) difere de INSS descontado (R$ ${inssFolha.toFixed(2)}).`;
        }

        checks.push({
            regra: 'INSS Folha (Progressivo / Teto / Faixas)',
            status: statusInss,
            esperado: inssEsperado,
            encontrado: inssFolha,
            diferenca: round2(inssFolha - inssEsperado),
            mensagem: msgInss
        });
    }

    // 5. IRRF Folha (728) e Férias (734)
    const irFolha = v.irrf_folha.valor;
    const irFerias = v.irrf_ferias.valor;
    if (irFerias > 0) {
        checks.push({
            regra: 'IRRF Férias na Folha',
            status: 'ok',
            esperado: irFerias,
            encontrado: irFerias,
            diferenca: 0,
            mensagem: `IRRF de férias apurado no recibo: R$ ${irFerias.toFixed(2)}.`
        });
    }

    if (irFolha > 0 || (bases.D05 != null && bases.D05 > 0) || (bases.C51 != null && bases.C51 > 0)) {
        const depIR = col.depIR || 0;
        const pensao = v.pensao_alimenticia.valor || 0;
        // No TOTVS Folha Mensal, C51 e D05 alternam entre Bruto Tributável e (Bruto - INSS)
        // dependendo do modelo vencedor (Legal vs Simplificado). O maior valor é sempre o Bruto Tributável.
        const baseBrutaIR = (bases.C51 != null || bases.D05 != null)
            ? Math.max(bases.C51 || 0, bases.D05 || 0)
            : baseInss;
        const inssDedutivelIR = (bases.C51 != null && bases.D05 != null && bases.C51 < bases.D05)
            ? Math.max(v.inss_folha.valor, round2(bases.D05 - bases.C51 - pensao))
            : v.inss_folha.valor;
        const irCalc = calcularIrComPensao(baseBrutaIR, inssDedutivelIR, depIR, pensao);
        const irBrutoCalc = round2(irCalc.impostoFinal);
        // Dispensa de retenção de IRRF para valor igual ou inferior a R$ 10,00 (art. 67, Lei 9.430/1996)
        const irrfEsperado = irBrutoCalc <= 10.00 ? 0 : irBrutoCalc;
        const diffIr = diffCentavos(irrfEsperado, irFolha);

        let statusIr = 'ok';
        if (diffIr > 0.05) {
            statusIr = (sitFolha === 'DEMITIDO' || irFerias > 0) ? 'alerta' : 'erro';
        }

        const textoReducao = irCalc.reducaoEfetiva > 0
            ? ` (c/ redução Lei 15.270/2025 de R$ ${irCalc.reducaoEfetiva.toFixed(2)})`
            : '';
        const textoDispensa = irBrutoCalc > 0 && irBrutoCalc <= 10.00 && irFolha === 0
            ? ` — dispensado por ser ≤ R$ 10,00 (apurado R$ ${irBrutoCalc.toFixed(2)})`
            : '';

        checks.push({
            regra: `IRRF Folha (${irCalc.modeloVencedor})`,
            status: statusIr,
            esperado: irrfEsperado,
            encontrado: irFolha,
            diferenca: round2(irFolha - irrfEsperado),
            mensagem: diffIr <= 0.05
                ? `IRRF confere (${irCalc.modeloVencedor}${textoReducao}${textoDispensa}): R$ ${irFolha.toFixed(2)}.`
                : statusIr === 'alerta'
                    ? `IRRF (${irFolha.toFixed(2)}) difere do cálculo padrão folha (${irrfEsperado.toFixed(2)}) devido a férias/rescisão.`
                    : `IRRF divergente: esperado R$ ${irrfEsperado.toFixed(2)} (${irCalc.modeloVencedor}), encontrado R$ ${irFolha.toFixed(2)}.`
        });
    }

    // 6. FGTS Mensal (D26/D27) e Rescisório (D51/D52, D56/D58)
    if (bases.D26 != null || bases.D27 != null) {
        const baseFgts = bases.D26 || 0;
        const fgtsInf = bases.D27 || 0;
        const ehAprendiz = /APRENDIZ/i.test(funcaoDesc) ||
            (baseFgts > 0 && Math.abs((fgtsInf / baseFgts) - 0.02) < 0.005);
        const aliqFgts = ehAprendiz ? 0.02 : 0.08;
        const fgtsEsp = trunc2(baseFgts * aliqFgts);
        const diffFgts = diffCentavos(fgtsEsp, fgtsInf);

        checks.push({
            regra: `FGTS Mensal (${ehAprendiz ? 'Aprendiz 2%' : 'CLT 8%'})`,
            status: diffFgts <= 0.03 ? 'ok' : 'erro',
            esperado: fgtsEsp,
            encontrado: fgtsInf,
            diferenca: round2(fgtsInf - fgtsEsp),
            mensagem: diffFgts <= 0.03
                ? `Base D26 (${baseFgts.toFixed(2)}) e FGTS D27 (${fgtsInf.toFixed(2)}) conferem (${ehAprendiz ? '2%' : '8%'}).`
                : `Divergência FGTS: esperado ${fgtsEsp.toFixed(2)} (${ehAprendiz ? '2%' : '8%'} de ${baseFgts.toFixed(2)}), encontrado ${fgtsInf.toFixed(2)}.`
        });
    }

    if ((bases.D51 || 0) > 0 || (bases.D56 || 0) > 0) {
        const fgtsRescEsp = round2(trunc2((bases.D51 || 0) * 0.08) + trunc2((bases.D56 || 0) * 0.08));
        const fgtsRescInf = round2((bases.D52 || 0) + (bases.D58 || 0));
        const diffResc = diffCentavos(fgtsRescEsp, fgtsRescInf);
        checks.push({
            regra: 'FGTS Rescisório (D51/D52 e D56/D58)',
            status: diffResc <= 0.03 ? 'ok' : 'erro',
            esperado: fgtsRescEsp,
            encontrado: fgtsRescInf,
            diferenca: round2(fgtsRescInf - fgtsRescEsp),
            mensagem: diffResc <= 0.03
                ? `FGTS rescisório confere (R$ ${fgtsRescInf.toFixed(2)}).`
                : `FGTS rescisório divergente: esperado R$ ${fgtsRescEsp.toFixed(2)}, encontrado R$ ${fgtsRescInf.toFixed(2)}.`
        });
    }

    // 7. Encargos Patronais por Filial (B67 Empresa 20%, B70 Terceiros, B73 RAT)
    const basePatronal = obterBasePatronal(col);
    if (basePatronal > 0 && (bases.B67 != null || bases.B70 != null || bases.B73 != null)) {
        const espEmp = trunc2(basePatronal * (encargosFilial.aliquotaInssEmpresa / 100));
        const espTerc = trunc2(basePatronal * (encargosFilial.aliquotaTerceiros / 100));
        const espRat = trunc2(basePatronal * (encargosFilial.aliquotaRat / 100));

        const okEmp = bases.B67 == null || diffCentavos(espEmp, bases.B67) <= 0.05;
        const okTerc = bases.B70 == null || diffCentavos(espTerc, bases.B70) <= 0.05;
        const okRat = bases.B73 == null || diffCentavos(espRat, bases.B73) <= 0.05;
        const tudoOk = okEmp && okTerc && okRat;

        const somaEspEnc = round2(espEmp + espTerc + espRat);
        const somaInfEnc = round2((bases.B67 || 0) + (bases.B70 || 0) + (bases.B73 || 0));

        checks.push({
            regra: `Encargos Patronais Filial ${col.filial} (Emp ${encargosFilial.aliquotaInssEmpresa}% / Terc ${encargosFilial.aliquotaTerceiros}% / RAT ${encargosFilial.aliquotaRat}%)`,
            status: tudoOk ? 'ok' : 'alerta',
            esperado: somaEspEnc,
            encontrado: somaInfEnc,
            diferenca: round2(somaInfEnc - somaEspEnc),
            mensagem: tudoOk
                ? `Encargos patronais conferem sobre base R$ ${basePatronal.toFixed(2)}.`
                : `Diferença em encargos Filial ${col.filial}: Emp(${bases.B67 ?? '-'} vs ${espEmp.toFixed(2)}), Terc(${bases.B70 ?? '-'} vs ${espTerc.toFixed(2)}), RAT(${bases.B73 ?? '-'} vs ${espRat.toFixed(2)}).`
        });
    }

    // 8. Alertas operacionais específicos da Folha Mensal
    if (v.insuficiencia_saldo.valor > 0) {
        const valInsuf = v.insuficiencia_saldo.valor;
        checks.push({
            regra: 'Insuficiência de Saldo (Descontos > Proventos)',
            status: 'alerta',
            esperado: 0,
            encontrado: valInsuf,
            diferenca: valInsuf,
            mensagem: `Colaborador teve insuficiência de saldo de R$ ${valInsuf.toFixed(2)} nesta competência (líquido zerado para evitar saldo negativo).`
        });
    }

    if (v.desc_insuficiencia.valor > 0) {
        const valDescInsuf = v.desc_insuficiencia.valor;
        checks.push({
            regra: 'Desconto de Insuficiência de Saldo (Mês Anterior)',
            status: 'alerta',
            esperado: valDescInsuf,
            encontrado: valDescInsuf,
            diferenca: 0,
            mensagem: `Descontado R$ ${valDescInsuf.toFixed(2)} referente a insuficiência de saldo de competência anterior.`
        });
    }

    if (v.faltas.valor > 0 || v.dsr_faltas.valor > 0) {
        const totalFaltas = round2(v.faltas.valor + v.dsr_faltas.valor);
        checks.push({
            regra: 'Desconto de Faltas / DSR',
            status: 'alerta',
            esperado: totalFaltas,
            encontrado: totalFaltas,
            diferenca: 0,
            mensagem: `Descontado R$ ${totalFaltas.toFixed(2)} de faltas/DSR (${v.faltas.ref || 0} ref) — validar com espelho de ponto.`
        });
    }

    if (sitFolha === 'DEMITIDO' || sitFolha === 'AFASTADO') {
        checks.push({
            regra: `Situação Especial (${sitFolha})`,
            status: 'alerta',
            esperado: 0,
            encontrado: 0,
            diferenca: 0,
            mensagem: sitFolha === 'DEMITIDO'
                ? 'Colaborador demitido na competência — validar batimento com TRCT.'
                : 'Colaborador afastado — validar se o benefício previdenciário / retorno está correto.'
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
        avos: refExibicao,
        avosEsperados: refExibicao,
        totalProventos: somaProventos,
        totalDescontos: somaDescontos,
        liquido: liqCalculado,
        inss: inssFolha,
        irrf: round2(irFolha + irFerias),
        fgts: round2((bases.D27 || 0) + (bases.D52 || 0) + (bases.D58 || 0)),
        deducaoMaternidade: 0,
        statusGeral,
        checks
    };
}

/**
 * Executa a auditoria completa de uma Folha Mensal (SIGA/GPER106).
 */
export function auditarGper106Mensal(dadosFolha, configUsuario = {}) {
    const colaboradores = dadosFolha?.colaboradores || [];
    const meta = dadosFolha?.meta || {};
    const autoEncargos = detectarParametrosEncargosPorFilial(colaboradores);

    const overrideUsuario = {
        aliquotaInssEmpresa: configUsuario.aliquotaInssEmpresa ?? null,
        aliquotaTerceiros: configUsuario.aliquotaTerceiros ?? null,
        aliquotaRat: configUsuario.aliquotaRat ?? null
    };

    const definicoesVerbas = obterDefinicoesVerbas(configUsuario.verbasCustom || {});

    const repousoDsr = apurarRepousoDsr(meta.competencia, configUsuario.diasRepouso);

    const resultadosColaboradores = colaboradores.map(col => {
        const baseFilial = autoEncargos.porFilial[col.filial || '01'] || autoEncargos.global;
        const encargosFilial = {
            aliquotaInssEmpresa: overrideUsuario.aliquotaInssEmpresa ?? baseFilial.aliquotaInssEmpresa,
            aliquotaTerceiros: overrideUsuario.aliquotaTerceiros ?? baseFilial.aliquotaTerceiros,
            aliquotaRat: overrideUsuario.aliquotaRat ?? baseFilial.aliquotaRat
        };
        return auditarColaboradorMensal(col, { encargosFilial, definicoesVerbas, repousoDsr });
    });

    const somaEmpresa = {
        proventos: round2(resultadosColaboradores.reduce((a, c) => a + c.totalProventos, 0)),
        descontos: round2(resultadosColaboradores.reduce((a, c) => a + c.totalDescontos, 0)),
        liquido: round2(resultadosColaboradores.reduce((a, c) => a + c.liquido, 0)),
        fgts: round2(resultadosColaboradores.reduce((a, c) => a + c.fgts, 0)),
        inss: round2(resultadosColaboradores.reduce((a, c) => a + c.inss, 0)),
        irrf: round2(resultadosColaboradores.reduce((a, c) => a + c.irrf, 0)),
        deducaoMaternidade: 0
    };

    const totEmp = dadosFolha?.totalEmpresa || {};
    const batimentoEmpresaOk =
        (!totEmp.totalProventos || diffCentavos(somaEmpresa.proventos, totEmp.totalProventos) <= 0.10) &&
        (!totEmp.totalDescontos || diffCentavos(somaEmpresa.descontos, totEmp.totalDescontos) <= 0.10) &&
        (!totEmp.liquido || diffCentavos(somaEmpresa.liquido, totEmp.liquido) <= 0.10);

    const parametrosEncargos = {
        aliquotaInssEmpresa: overrideUsuario.aliquotaInssEmpresa ?? autoEncargos.global.aliquotaInssEmpresa,
        aliquotaTerceiros: overrideUsuario.aliquotaTerceiros ?? autoEncargos.global.aliquotaTerceiros,
        aliquotaRat: overrideUsuario.aliquotaRat ?? autoEncargos.global.aliquotaRat,
        detectadoAutomaticamente: autoEncargos.global.detectadoAutomaticamente,
        porFilial: autoEncargos.porFilial
    };

    const kpis = {
        totalColaboradores: resultadosColaboradores.length,
        aprovados: resultadosColaboradores.filter(c => c.statusGeral === 'ok').length,
        comAlertas: resultadosColaboradores.filter(c => c.statusGeral === 'alerta').length,
        comErros: resultadosColaboradores.filter(c => c.statusGeral === 'erro').length,
        ausentesNaFolha: 0,
        ...somaEmpresa
    };

    return {
        modeloId: 'gper106-folha-mensal',
        meta,
        repousoDsr,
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
        ausentesNaFolha: []
    };
}
