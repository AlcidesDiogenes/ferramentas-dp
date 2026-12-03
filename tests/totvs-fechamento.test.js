import test from 'node:test';
import assert from 'node:assert/strict';
import '../js/totvs/analise-fechamento-parser.js';

const {
    COLUNAS_FECHAMENTO,
    parseParaCentavos,
    parseFechamentoRows,
    parseDctfwebTexto,
    parseDirfMensalRows,
    cruzarProtheusDctfweb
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

test('parseDctfwebTexto e cruzarProtheusDctfweb identificam valores iguais e divergências de centavos', () => {
    const textoDctfweb = `
MINISTÉRIO DA FAZENDA
SECRETARIA ESPECIAL DA RECEITA FEDERAL DO BRASIL
RELATÓRIO DE DÉBITOS - DCTFWeb
Nome do Contribuinte EMPRESA EXEMPLO LTDA CNPJ 00.000.000/0001-00
Período de Apuração 11/2026 Número do Recibo
Grupo: CONTRIBUIÇÃO PREVIDENCIÁRIA SEGURADOS
1082-01 CP SEGURADOS - EMPREGADOS/AVULSO 11/2026 10.074,65 0,00 0,00 0,00 0,00 0,00 0,00 0,00 0,00 10.074,65
Grupo: CONTRIBUIÇÃO PREVIDENCIÁRIA PATRONAL
1138-01 CP PATRONAL - EMPREGADOS/AVULSOS 11/2026 23.979,67 0,00 0,00 0,00 0,00 0,00 0,00 0,00 0,00 23.979,67
1646-01 CP PATRONAL - GILRAT AJUSTADO 11/2026 1.798,47 0,00 0,00 0,00 0,00 0,00 0,00 0,00 0,00 1.798,47
Grupo: CONTRIBUIÇÃO PARA OUTRAS ENTIDADES E FUNDOS
1170-01 CP TERCEIROS - SALÁRIO EDUCAÇÃO 11/2026 2.997,45 0,00 0,00 0,00 0,00 0,00 0,00 0,00 0,00 2.997,45
1176-01 CP TERCEIROS - INCRA 11/2026 239,79 0,00 0,00 0,00 0,00 0,00 0,00 0,00 0,00 239,79
1181-01 CP TERCEIROS - SENAI 11/2026 1.198,98 0,00 0,00 0,00 0,00 0,00 0,00 0,00 0,00 1.198,98
1184-01 CP TERCEIROS - SESI 11/2026 1.798,47 0,00 0,00 0,00 0,00 0,00 0,00 0,00 0,00 1.798,47
1200-01 CP TERCEIROS - SEBRAE 11/2026 719,39 0,00 0,00 0,00 0,00 0,00 0,00 0,00 0,00 719,39
Grupo: IRRF
0561-07 IRRF - RD TRB ASSAL PAÍS/AUS NO EXT A SERV PAÍS 11/2026 7.617,35 0,00 0,00 0,00 0,00 0,00 0,00 0,00 0,00 7.617,35
`;

    const dctf = parseDctfwebTexto(textoDctfweb);
    assert.equal(dctf.valido, true);
    assert.equal(dctf.metadados.periodoApuracao, '11/2026');
    assert.equal(dctf.resumo.desInss, 10074.65);
    assert.equal(dctf.resumo.empresa, 23979.67);
    assert.equal(dctf.resumo.acTrab, 1798.47);
    assert.equal(dctf.resumo.tercei, 6954.08);
    assert.equal(dctf.resumo.irrf, 7617.35);
    assert.equal(dctf.resumo.totalPrevidenciario, 42806.87);

    const protheusMock = {
        valido: true,
        totaisGerais: {
            desInss: 10074.65,
            empresa: 23979.65,
            autPro20: 0,
            acTrab: 1798.49,
            tercei: 6954.07,
            salFam: 0,
            matern: 0
        }
    };

    const cruzamento = cruzarProtheusDctfweb(protheusMock, dctf);
    assert.equal(cruzamento.statusGeral, 'Divergente');
    assert.equal(cruzamento.qtdDivergencias, 3);
    assert.equal(cruzamento.totalProtheus, 42806.86);
    assert.equal(cruzamento.totalDctfweb, 42806.87);
    assert.equal(cruzamento.diferencaTotal, 0.01);
    assert.equal(cruzamento.irrfDctfweb, 7617.35);
    assert.equal(cruzamento.itens.find((i) => i.key === 'desInss').status, 'Igual');
    assert.equal(cruzamento.itens.find((i) => i.key === 'empresa').diferenca, 0.02);
    assert.equal(cruzamento.itens.find((i) => i.key === 'acTrab').diferenca, -0.02);
    assert.equal(cruzamento.itens.find((i) => i.key === 'tercei').diferenca, 0.01);
});

test('parseDirfMensalRows lê Dirf Mensal e cruza IRRF com DCTFWeb (mesmo sem GPS)', () => {
    const csvDirf = `Dirf Mensal,,,,,,,,,,,,,,,,
Fil.,C.Custo,Descricao,Matr.,Nome,Folha Bs.,Folha IR,Adiant.Bs.,Adiant.IR,Fer.Base,Fer.IR,13.Sal.Bs.,13.Sal.IR,PLR Bs.,PLR IR,Tot.Base,Tot.IR
RP,140099,VENDAS (VP),000001,COLABORADOR TESTE 1,10251.2,1806.07,0,0,0,0,0,0,0,0,10251.2,1806.07
RP,140099,VENDAS (VP),000002,COLABORADOR TESTE 2,14206.81,2998.14,0,0,0,0,0,0,0,0,14206.81,2998.14
RP,140099,VENDAS (VP),000003,COLABORADOR TESTE 3,8468.86,1420.2,0,0,0,0,0,0,0,0,8468.86,1420.2
RP,140099,VENDAS (VP),000004,COLABORADOR TESTE 4,8748.91,1392.94,0,0,0,0,0,0,0,0,8748.91,1392.94
,,,,,,,,,,,,,,,41675.78,7617.35`;

    const dirf = parseDirfMensalRows(parseCsvSimples(csvDirf));
    assert.equal(dirf.valido, true);
    assert.equal(dirf.colaboradores.length, 4);
    assert.equal(dirf.totais.totBase, 41675.78);
    assert.equal(dirf.totais.totIr, 7617.35);

    const dctfMock = {
        valido: true,
        resumo: {
            desInss: 0,
            empresa: 0,
            autPro20: 0,
            acTrab: 0,
            tercei: 0,
            salFam: 0,
            matern: 0,
            irrf: 7617.35
        }
    };

    const cruzamentoSoDirf = cruzarProtheusDctfweb(null, dctfMock, dirf);
    assert.equal(cruzamentoSoDirf.statusGeral, 'Igual');
    assert.equal(cruzamentoSoDirf.totalProtheus, 7617.35);
    assert.equal(cruzamentoSoDirf.totalDctfweb, 7617.35);
    assert.equal(cruzamentoSoDirf.diferencaTotal, 0);
});

test('cruzarProtheusDctfweb abate Matern. e Sal.Fam. do total (conferência real)', () => {
    const gpsMock = {
        valido: true,
        totaisGerais: {
            desInss: 59981.02,
            empresa: 127693.26,
            autPro20: 0,
            acTrab: 8082.05,
            tercei: 36937.05,
            matern: 3967.92,
            salFam: 837.49
        }
    };
    const dirfMock = {
        valido: true,
        totais: { totBase: 0, totIr: 17981.94 }
    };
    const dctfMock = {
        valido: true,
        resumo: {
            desInss: 59981.02,
            empresa: 127693.24,
            autPro20: 0,
            acTrab: 8081.75,
            tercei: 36936.86,
            matern: 3967.92,
            salFam: 837.49,
            irrf: 17981.94
        }
    };

    const cruz = cruzarProtheusDctfweb(gpsMock, dctfMock, dirfMock);
    assert.equal(cruz.totalProtheus, 245869.91);
    assert.equal(cruz.totalDctfweb, 245869.40);
    assert.equal(cruz.diferencaTotal, -0.51);
    const ded = cruz.itens.find((i) => i.key === 'deducoes');
    assert.equal(ded.protheus, -4805.41);
    assert.equal(ded.dctfweb, -4805.41);
    assert.equal(ded.status, 'Igual');
});
