import test from 'node:test';
import assert from 'node:assert/strict';
import '../js/totvs/analise-fechamento-parser.js';

const {
    COLUNAS_FECHAMENTO,
    parseParaCentavos,
    parseFechamentoRows
} = globalThis.TotvsFechamentoParser;

function parseCsvSimples(csvText) {
    return csvText
        .trim()
        .split(/\r?\n/)
        .map((line) => line.split(','));
}

test('parseParaCentavos converte formatos americanos, brasileiros e números', () => {
    assert.equal(parseParaCentavos('2486.05'), 248605);
    assert.equal(parseParaCentavos('2.486,05'), 248605);
    assert.equal(parseParaCentavos('199,42'), 19942);
    assert.equal(parseParaCentavos(0), 0);
    assert.equal(parseParaCentavos(''), 0);
    assert.equal(parseParaCentavos(null), 0);
});

test('parseFechamentoRows lê exatamente o relatório de exemplo do TOTVS Protheus e soma as 12 colunas', () => {
    const csvExemplo = `Dt.Ref: 03/12/2026,,,,,,,,,,,,,,,,,,
Hora: 11:08:00,,,,,,,,,,,,,,,,,,
Emissão: 03/12/2026,,,,,,,,,,,,,,,,,,
Dados da Filial,,,,,,,,,,,,,,,,,,
Filial,,,,,,,,,,,,,,,,,,
RP,,,,,,,,,,,,,,,,,,
Dados do Centro de Custo,,,,,,,,,,,,,,,,,,
Filial,Centro Custo,Descricao C. Custo,,,,,,,,,,,,,,,,
RP,120202,TESOURARIA,,,,,,,,,,,,,,,,
Tp.Cont.Trab,Verba,Descr.,Sal.C.Ate,Sal.C.Aci.,Aut/Pro,Aut/Pro 20%,Des.INSS,Empresa,Ac.Trab.,Tercei.,Matern.,Sal.Fam.,Devoluc.,Dissid.,,,,
Total dos Encargos do Centro de Custo,,,,,,,,,,,,,,,,,,
,,,2486.05,0,0,0,199.42,497.21,37.29,144.19,0,0,0,0,,,,
Dados do Centro de Custo,,,,,,,,,,,,,,,,,,
Filial,Centro Custo,Descricao C. Custo,,,,,,,,,,,,,,,,
RP,120301,ADMINISTRACAO DE VENDAS,,,,,,,,,,,,,,,,
Tp.Cont.Trab,Verba,Descr.,Sal.C.Ate,Sal.C.Aci.,Aut/Pro,Aut/Pro 20%,Des.INSS,Empresa,Ac.Trab.,Tercei.,Matern.,Sal.Fam.,Devoluc.,Dissid.,,,,
Total dos Encargos do Centro de Custo,,,,,,,,,,,,,,,,,,
,,,1935.76,0,0,0,149.89,387.15,29.04,112.27,0,0,0,0,,,,
Dados do Centro de Custo,,,,,,,,,,,,,,,,,,
Filial,Centro Custo,Descricao C. Custo,,,,,,,,,,,,,,,,
RP,120402,DEPARTAMENTO PESSOAL,,,,,,,,,,,,,,,,
Tp.Cont.Trab,Verba,Descr.,Sal.C.Ate,Sal.C.Aci.,Aut/Pro,Aut/Pro 20%,Des.INSS,Empresa,Ac.Trab.,Tercei.,Matern.,Sal.Fam.,Devoluc.,Dissid.,,,,
Total dos Encargos do Centro de Custo,,,,,,,,,,,,,,,,,,
,,,914.4,0,0,0,68.58,182.88,13.72,53.04,0,0,0,0,,,,
Dados do Centro de Custo,,,,,,,,,,,,,,,,,,
Filial,Centro Custo,Descricao C. Custo,,,,,,,,,,,,,,,,
RP,120603,ESTOQUE / ARMAZEM,,,,,,,,,,,,,,,,
Tp.Cont.Trab,Verba,Descr.,Sal.C.Ate,Sal.C.Aci.,Aut/Pro,Aut/Pro 20%,Des.INSS,Empresa,Ac.Trab.,Tercei.,Matern.,Sal.Fam.,Devoluc.,Dissid.,,,,
Total dos Encargos do Centro de Custo,,,,,,,,,,,,,,,,,,
,,,2235.45,0,0,0,176.87,447.09,33.53,129.66,0,0,0,0,,,,
Dados do Centro de Custo,,,,,,,,,,,,,,,,,,
Filial,Centro Custo,Descricao C. Custo,,,,,,,,,,,,,,,,
RP,140001,OFICINA (VP),,,,,,,,,,,,,,,,
Tp.Cont.Trab,Verba,Descr.,Sal.C.Ate,Sal.C.Aci.,Aut/Pro,Aut/Pro 20%,Des.INSS,Empresa,Ac.Trab.,Tercei.,Matern.,Sal.Fam.,Devoluc.,Dissid.,,,,
Total dos Encargos do Centro de Custo,,,,,,,,,,,,,,,,,,
,,,9128.1,0,0,0,766.97,1825.61,136.92,529.43,0,0,0,0,,,,
Dados do Centro de Custo,,,,,,,,,,,,,,,,,,
Filial,Centro Custo,Descricao C. Custo,,,,,,,,,,,,,,,,
RP,140099,VENDAS (VP),,,,,,,,,,,,,,,,
Tp.Cont.Trab,Verba,Descr.,Sal.C.Ate,Sal.C.Aci.,Aut/Pro,Aut/Pro 20%,Des.INSS,Empresa,Ac.Trab.,Tercei.,Matern.,Sal.Fam.,Devoluc.,Dissid.,,,,
Total dos Encargos do Centro de Custo,,,,,,,,,,,,,,,,,,
,,,42544.11,16049.29,0,0,4783.47,11718.68,878.9,3398.41,0,0,0,0,,,,
Dados do Centro de Custo,,,,,,,,,,,,,,,,,,
Filial,Centro Custo,Descricao C. Custo,,,,,,,,,,,,,,,,
RP,140401,SERVICOS EM GERAL (VP),,,,,,,,,,,,,,,,
Tp.Cont.Trab,Verba,Descr.,Sal.C.Ate,Sal.C.Aci.,Aut/Pro,Aut/Pro 20%,Des.INSS,Empresa,Ac.Trab.,Tercei.,Matern.,Sal.Fam.,Devoluc.,Dissid.,,,,
Total dos Encargos do Centro de Custo,,,,,,,,,,,,,,,,,,
,,,44605.23,0,0,0,3929.45,8921.03,669.09,2587.07,0,0,0,0,,,,`;

    const resultado = parseFechamentoRows(parseCsvSimples(csvExemplo));

    assert.equal(resultado.valido, true);
    assert.equal(COLUNAS_FECHAMENTO.length, 12);
    assert.equal(resultado.metadados.dtRef, '03/12/2026');
    assert.equal(resultado.metadados.hora, '11:08:00');
    assert.equal(resultado.metadados.emissao, '03/12/2026');
    assert.equal(resultado.metadados.filial, 'RP');
    assert.equal(resultado.centrosCusto.length, 7);
    assert.equal(resultado.centrosCusto[0].codigo, '120202');
    assert.equal(resultado.centrosCusto[0].descricao, 'TESOURARIA');

    // Soma exata em centavos para as 7 linhas do exemplo:
    assert.equal(resultado.totaisGerais.salCAte, 103849.10);
    assert.equal(resultado.totaisGerais.salCAci, 16049.29);
    assert.equal(resultado.totaisGerais.autPro, 0);
    assert.equal(resultado.totaisGerais.autPro20, 0);
    assert.equal(resultado.totaisGerais.desInss, 10074.65);
    assert.equal(resultado.totaisGerais.empresa, 23979.65);
    assert.equal(resultado.totaisGerais.acTrab, 1798.49);
    assert.equal(resultado.totaisGerais.tercei, 6954.07);
    assert.equal(resultado.totaisGerais.matern, 0);
    assert.equal(resultado.totaisGerais.salFam, 0);
    assert.equal(resultado.totaisGerais.devoluc, 0);
    assert.equal(resultado.totaisGerais.dissid, 0);

    // Soma dos 9 encargos: 0 + 10074.65 + 23979.65 + 1798.49 + 6954.07 + 0 + 0 + 0 + 0 = 42806.86
    assert.equal(resultado.totalEncargos, 42806.86);
});

test('parseFechamentoRows retorna erro amigável para planilha vazia ou inválida', () => {
    const vazio = parseFechamentoRows([]);
    assert.equal(vazio.valido, false);
    assert.ok(vazio.erro.length > 0);

    const invalido = parseFechamentoRows([['Coluna A', 'Coluna B'], ['1', '2']]);
    assert.equal(invalido.valido, false);
    assert.ok(invalido.erro.includes('Total dos Encargos do Centro de Custo'));
});
