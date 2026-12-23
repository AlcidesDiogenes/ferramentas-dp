// tests/estabilidade-provisoria.test.js
//
// Testes do módulo de cálculo de indenização por estabilidade provisória.
// Executa com: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import {
    calcularIndenizacaoEstabilidade,
    calcularMesesEstabilidade,
    calcularAvosFeriasAcumulados,
    calcularMemoriaAquisitivaFerias,
    arredondarMoeda
} from '../js/simuladores/calculo-estabilidade.js';

test('dataAdmissao ajusta avos de férias conforme período aquisitivo real', () => {
    // Admissão em 20/01/2026, rescisão em 28/12/2026, fim em 05/10/2027:
    // Até rescisão: 11 avos; até fim estabilidade: 21 avos -> diferença de 10/12 de férias (13º segue 9/12).
    assert.equal(calcularAvosFeriasAcumulados(new Date(2026, 0, 20), new Date(2026, 11, 28)), 11);
    assert.equal(calcularAvosFeriasAcumulados(new Date(2026, 0, 20), new Date(2027, 9, 5)), 21);

    const res = calcularIndenizacaoEstabilidade({
        salarioMensal: 1769.57,
        dataAdmissao: '2026-01-20',
        dataRescisao: '2026-12-28',
        dataFimEstabilidade: '2027-10-05'
    });

    assert.equal(res.valido, true);
    assert.equal(res.avos13, 9);
    assert.equal(res.avosFerias, 10);
    assert.equal(res.avosFeriasRescisao, 11);
    assert.equal(res.avosFeriasFim, 21);
    assert.equal(res.corridos.decimoTerceiro, 1327.18);
    assert.equal(res.corridos.ferias, 1474.64);
    assert.equal(res.corridos.tercoFerias, 491.55);

    const memoria = calcularMemoriaAquisitivaFerias(new Date(2026, 0, 20), new Date(2026, 11, 28), new Date(2027, 9, 5));
    assert.equal(memoria.length, 2);
    assert.equal(memoria[0].avosNaRescisao, 11);
    assert.equal(memoria[0].avosNoFim, 12);
    assert.equal(memoria[0].avosIndenizados, 1);
    assert.equal(memoria[1].avosNaRescisao, 0);
    assert.equal(memoria[1].avosNoFim, 9);
    assert.equal(memoria[1].avosIndenizados, 9);

    // Data de admissão posterior à rescisão deve ser rejeitada
    assert.equal(calcularIndenizacaoEstabilidade({
        salarioMensal: 1769.57,
        dataAdmissao: '2027-01-01',
        dataRescisao: '2026-12-28',
        dataFimEstabilidade: '2027-10-05'
    }).valido, false);
});

test('calcularIndenizacaoEstabilidade - exemplo base da documentação', () => {
    const res = calcularIndenizacaoEstabilidade({
        salarioMensal: 1769.57,
        dataRescisao: '2026-12-28',
        dataInicioEstabilidade: '2026-10-06',
        dataFimEstabilidade: '2027-10-05',
        tipoAvisoPrevio: 'indenizado',
        incluirReflexos: true,
        incluirFgts: true
    });

    assert.equal(res.valido, true);
    assert.equal(res.semPeriodoRestante, false);
    assert.equal(res.avosTotais, 9);
    assert.equal(res.parametros.valorDiarioArredondado, 58.99);

    // Base Comercial (277 dias)
    assert.equal(res.comercial.dias, 277);
    assert.equal(res.comercial.salarios, 16339.03);
    assert.equal(res.comercial.decimoTerceiro, 1327.18);
    assert.equal(res.comercial.ferias, 1327.18);
    assert.equal(res.comercial.tercoFerias, 442.39);
    assert.equal(res.comercial.subtotalIndenizacao, 19435.78);
    assert.equal(res.comercial.fgts, 1413.30);
    assert.equal(res.comercial.multa40, 565.32);
    assert.equal(res.comercial.totalGeral, 21414.40);

    // Dias Corridos (281 dias)
    assert.equal(res.corridos.dias, 281);
    assert.equal(res.corridos.salarios, 16574.97);
    assert.equal(res.corridos.decimoTerceiro, 1327.18);
    assert.equal(res.corridos.ferias, 1327.18);
    assert.equal(res.corridos.tercoFerias, 442.39);
    assert.equal(res.corridos.subtotalIndenizacao, 19671.72);
    assert.equal(res.corridos.fgts, 1432.17);
    assert.equal(res.corridos.multa40, 572.87);
    assert.equal(res.corridos.totalGeral, 21676.76);

    // Prazo de pagamento: 10 dias corridos após 28/12/2026 = 07/01/2027
    assert.equal(res.parametros.prazoPagamento.getFullYear(), 2027);
    assert.equal(res.parametros.prazoPagamento.getMonth(), 0);
    assert.equal(res.parametros.prazoPagamento.getDate(), 7);
});

test('opções de CCT: sem reflexos e com médias adicionais', () => {
    const semReflexos = calcularIndenizacaoEstabilidade({
        salarioMensal: 3000,
        mediasAdicionais: 0,
        dataRescisao: '2026-06-30',
        dataFimEstabilidade: '2026-09-30',
        incluirReflexos: false,
        incluirFgts: true
    });

    assert.equal(semReflexos.valido, true);
    assert.equal(semReflexos.corridos.decimoTerceiro, 0);
    assert.equal(semReflexos.corridos.ferias, 0);
    assert.equal(semReflexos.corridos.tercoFerias, 0);
    assert.equal(semReflexos.corridos.subtotalIndenizacao, semReflexos.corridos.salarios);
    assert.equal(semReflexos.corridos.fgts, arredondarMoeda(semReflexos.corridos.salarios * 0.08));

    const comMedias = calcularIndenizacaoEstabilidade({
        salarioMensal: 2000,
        mediasAdicionais: 500,
        dataRescisao: '2026-01-31',
        dataFimEstabilidade: '2026-02-28',
        incluirReflexos: true,
        incluirFgts: false
    });

    assert.equal(comMedias.parametros.baseSalarial, 2500);
    assert.equal(comMedias.corridos.fgts, 0);
    assert.equal(comMedias.corridos.multa40, 0);
    assert.equal(comMedias.corridos.avos, 1);
});

test('rescisão após o fim da estabilidade retorna período zerado', () => {
    const res = calcularIndenizacaoEstabilidade({
        salarioMensal: 2500,
        dataRescisao: '2027-10-10',
        dataFimEstabilidade: '2027-10-05'
    });

    assert.equal(res.valido, true);
    assert.equal(res.semPeriodoRestante, true);
    assert.equal(res.corridos.totalGeral, 0);
    assert.equal(res.comercial.totalGeral, 0);
});

test('mesmo mês de rescisão e término da estabilidade', () => {
    const meses = calcularMesesEstabilidade(new Date(2026, 4, 10), new Date(2026, 4, 25));
    assert.equal(meses.length, 1);
    assert.equal(meses[0].diasCorridos, 15);
    assert.equal(meses[0].diasComerciais, 15);
    assert.equal(meses[0].avo, 1);
});

test('validações de entrada inválidas', () => {
    assert.equal(calcularIndenizacaoEstabilidade({
        salarioMensal: 0,
        dataRescisao: '2026-12-28',
        dataFimEstabilidade: '2027-10-05'
    }).valido, false);

    assert.equal(calcularIndenizacaoEstabilidade({
        salarioMensal: 1500,
        dataRescisao: '0026-12-28',
        dataFimEstabilidade: '2027-10-05'
    }).valido, false);

    assert.equal(calcularIndenizacaoEstabilidade({
        salarioMensal: 1500,
        dataRescisao: '2026-12-28',
        dataInicioEstabilidade: '2027-10-06',
        dataFimEstabilidade: '2027-10-05'
    }).valido, false);
});
