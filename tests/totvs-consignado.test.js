import test from 'node:test';
import assert from 'node:assert/strict';
import '../js/totvs/analise-consignado-parser.js';
import '../js/totvs/analise-fgts-parser.js';
import '../js/totvs/analise-consignado-export.js';

const {
    ehRubricaConsignadoDesconto,
    parseFolhaAnaliticaTexto,
    parseFolhaAnaliticaPaginas
} = globalThis.TotvsConsignadoParser;

const {
    detectarTipoRelatorio,
    parseFgtsDigitalConsignado,
    parseFgtsDigitalFgts,
    parseReFgts,
    cruzarRelatoriosConsignadoFgts
} = globalThis.TotvsFgtsParser;

test('ehRubricaConsignadoDesconto aceita rubricas novas de consignado e exclui 876 PROV.ECONSIG e devoluções/bases', () => {
    assert.equal(ehRubricaConsignadoDesconto('ECONSIGNADO'), true);
    assert.equal(ehRubricaConsignadoDesconto('ECONSIGNADO II'), true);
    assert.equal(ehRubricaConsignadoDesconto('ECONSIGNADO XII'), true);
    assert.equal(ehRubricaConsignadoDesconto('EMPR.CONSIGNADO BCO'), true);
    assert.equal(ehRubricaConsignadoDesconto('E-CONSIGNADO'), true);

    assert.equal(ehRubricaConsignadoDesconto('PROV.ECONSIG.F'), false);
    assert.equal(ehRubricaConsignadoDesconto('DEV.PROV.ECONS'), false);
    assert.equal(ehRubricaConsignadoDesconto('CONT.PROV.ECON'), false);
    assert.equal(ehRubricaConsignadoDesconto('INSS'), false);
    assert.equal(ehRubricaConsignadoDesconto('VALE TRANSPORT'), false);
});

test('parseFolhaAnaliticaPaginas isola coluna DESCONTOS, exclui 876 PROV.ECONSIG.F e confere Total Empresa', () => {
    const paginas = [
        {
            pageNum: 1,
            items: [
                { x: 20, y: 780, str: 'Emissão: 02/12/2026' },
                { x: 200, y: 780, str: 'Período: 11/2026' },
                { x: 20, y: 750, str: 'Filial 01 Nome ANA SILVA FICTICIA Matricula 000101' },
                { x: 20, y: 735, str: 'Centro Custo 1010 Descricao ADMINISTRATIVO' },
                { x: 20, y: 720, str: 'PROVENTOS' },
                { x: 280, y: 720, str: 'DESCONTOS' },
                { x: 540, y: 720, str: 'BASES' },
                // Linha com provento de devolução (241), desconto consignado (868) e base (H17)
                { x: 20, y: 700, str: '241 DEV.PROV.ECONS 1,00 200,00' },
                { x: 280, y: 700, str: '868 ECONSIGNADO 0,00 450,25' },
                { x: 540, y: 700, str: 'H17 CONT.PROV.ECON 0,00 450,25' },
                // Segunda rubrica consignado (código inédito 950)
                { x: 280, y: 685, str: '950 EMPR.CONSIGNADO 0,00 120,00' },
                // 876 PROV.ECONSIG.F não deve entrar!
                { x: 280, y: 670, str: '876 PROV.ECONSIG.F 1,00 68,97' },
                { x: 20, y: 650, str: 'Totais Funcionário' },

                // Segundo colaborador sem consignado
                { x: 20, y: 620, str: 'Filial 01 Nome BRUNO COSTA FICTICIO Matricula 000102' },
                { x: 20, y: 605, str: 'Centro Custo 1020 Descricao VENDAS' },
                { x: 280, y: 590, str: '700 INSS 8,00 310,00' },
                { x: 20, y: 575, str: 'Totais Funcionário' },

                // Terceiro colaborador com uma rubrica consignado
                { x: 20, y: 545, str: 'Filial 01 Nome CARLA MENDES FICTICIA Matricula 000103' },
                { x: 20, y: 530, str: 'Centro Custo 1020 Descricao VENDAS' },
                { x: 280, y: 515, str: '868 ECONSIGNADO 0,00 300,00' },
                { x: 20, y: 500, str: 'Totais Funcionário' }
            ]
        },
        {
            pageNum: 2,
            items: [
                { x: 20, y: 760, str: 'Total Empresa' },
                { x: 20, y: 740, str: 'Proventos' },
                { x: 200, y: 740, str: 'Valor' },
                { x: 280, y: 740, str: 'Descontos' },
                { x: 460, y: 740, str: 'Valor' },
                { x: 20, y: 720, str: '241 DEV.PROV.ECONS: 1,00 241: 200,00' },
                { x: 280, y: 720, str: '868 ECONSIGNADO: 0,00 868: 750,25' },
                { x: 280, y: 705, str: '876 PROV.ECONSIG.F: 1,00 876: 68,97' },
                { x: 280, y: 690, str: '950 EMPR.CONSIGNADO: 0,00 950: 120,00' }
            ]
        }
    ];

    const res = parseFolhaAnaliticaPaginas(paginas);

    assert.equal(res.meta.totalColaboradoresAnalisados, 3);
    assert.equal(res.colaboradores.length, 2);
    assert.equal(res.colaboradores[0].nome, 'ANA SILVA FICTICIA');
    assert.equal(res.colaboradores[0].total, 570.25);
    assert.equal(res.colaboradores[0].descontos.length, 2);
    assert.equal(res.colaboradores[1].nome, 'CARLA MENDES FICTICIA');
    assert.equal(res.colaboradores[1].total, 300.00);

    assert.equal(res.totalGeral, 870.25);
    assert.equal(res.totalEmpresaPdf, 870.25);
    assert.equal(res.conferenciaTotalEmpresa.status, 'ok');
    assert.equal(res.conferenciaTotalEmpresa.diferencaCentavos, 0);
});

test('parseFolhaAnaliticaTexto detecta divergência quando Total Empresa do PDF difere dos colaboradores', () => {
    const texto = `
Emissão: 02/12/2026
Filial 02 Nome JOAO TESTE FICTICIO Matricula 000201
Centro Custo 2001 Descricao OPERACIONAL
869 ECONSIGNADO II 0,00 500,00
876 PROV.ECONSIG.F 1,00 68,97
Totais Funcionário
Total Empresa
869 ECONSIGNADO II: 0,00 869: 520,00
876 PROV.ECONSIG.F: 1,00 876: 68,97
`;

    const res = parseFolhaAnaliticaTexto(texto);
    assert.equal(res.colaboradores.length, 1);
    assert.equal(res.totalGeral, 500);
    assert.equal(res.totalEmpresaPdf, 520);
    assert.equal(res.conferenciaTotalEmpresa.status, 'divergente');
    assert.equal(res.conferenciaTotalEmpresa.diferenca, -20);
});

test('detectarTipoRelatorio identifica corretamente os 4 formatos de PDF', () => {
    assert.equal(detectarTipoRelatorio('Folha Analitica GPER106\nPROVENTOS DESCONTOS\nTotais Funcionário'), 'folha_analitica');
    assert.equal(detectarTipoRelatorio('Detalhe da Guia a Ser Emitida\nQtd. Trabalhadores Consignado: 10'), 'fgts_digital_consignado');
    assert.equal(detectarTipoRelatorio('Detalhe da Guia a Ser Emitida\nQtd. Trabalhadores FGTS: 20'), 'fgts_digital_fgts');
    assert.equal(detectarTipoRelatorio('Relatório Conferência de FGTS\nMatrícula eSocial CPF Categoria Dt. Deslig.'), 're_fgts');
});

test('parseFgtsDigitalConsignado agrupa contratos por trabalhador e soma total exato', () => {
    const texto = `
Detalhe da Guia a Ser Emitida
Empregador: 00.000.000 Qtd. Trabalhadores Consignado: 2
Vencimento da Guia: 18/12/2026
Total da Guia (FGTS + Consignado): 1.500,00
11/2026 18/12/2026 ANA SILVA FICTICIA 011100010120230816134052 111.111.111-11 2025001 341 1.1.00001 200,50
11/2026 18/12/2026 ANA SILVA FICTICIA 011100010120230816134052 111.111.111-11 2025002 908 1.1.00001 100,25
11/2026 18/12/2026 CARLA MENDES FICTICIA 011100010320230816134052 222.222.222-22 2025003 341 1.1.00002 300,00
Total Consignado 600,75
`;

    const res = parseFgtsDigitalConsignado(texto);
    assert.equal(res.meta.qtdTrabalhadoresCalculada, 2);
    assert.equal(res.meta.qtdContratos, 3);
    assert.equal(res.total, 600.75);
    assert.equal(res.trabalhadores[0].total, 300.75);
    assert.equal(res.trabalhadores[1].total, 300.00);
});

test('parseReFgts separa desligados e calcula FGTS total sem eles', () => {
    const texto = `
Relatório Conferência de FGTS
Grupo de Empresa: EMPRESA FICTICIA Competência: 11/2026
Filial CNPJ/CPF Endereço
F4 00.000.000/0001-00 Rua Teste, 100
Trabalhador Matrícula eSocial CPF Categoria Dt. Deslig. Alíquota
MARIA ATIVA FICTICIA 01F400000120260101 111.111.111-11 101 8%
11 - FGTS mensal R$ 2.000,00 R$ 160,00
12 - FGTS 13° salário R$ 1.000,00 R$ 80,00
TOTAL R$ 3.000,00 R$ 240,00
JOAO DEMITIDO FICTICIO 01F400000220260101 222.222.222-22 101 23/11/2026 8%
11 - FGTS mensal R$ 1.000,00 R$ 80,00
12 - FGTS 13° salário R$ 500,00 R$ 40,00
TOTAL R$ 1.500,00 R$ 120,00
PEDRO FALTANTE FICTICIO 01F400000320260101 333.333.333-33 101 8%
11 - FGTS mensal R$ 1.500,00 R$ 120,00
TOTAL R$ 1.500,00 R$ 120,00
Totalizador Geral
TOTAL R$ 6.000,00 R$ 480,00
`;

    const re = parseReFgts(texto);
    assert.equal(re.meta.qtdTotal, 3);
    assert.equal(re.desligados.length, 1);
    assert.equal(re.desligados[0].nome, 'JOAO DEMITIDO FICTICIO');
    assert.equal(re.desligadosFgts, 120);
    assert.equal(re.totalFgts, 480);
    assert.equal(re.semDesligadosFgts, 360);
});

test('cruzarRelatoriosConsignadoFgts cruza RE x FGTS Digital, Folha x Guia Consignado e aceita execução parcial', () => {
    const folha = parseFolhaAnaliticaTexto(`
Filial 01 Nome ANA SILVA FICTICIA Matricula 000101
868 ECONSIGNADO 0,00 300,75
Totais Funcionário
Filial 01 Nome CARLA MENDES FICTICIA Matricula 000103
868 ECONSIGNADO 0,00 280,00
Totais Funcionário
`);

    const fgtsConsignado = parseFgtsDigitalConsignado(`
Detalhe da Guia a Ser Emitida
Qtd. Trabalhadores Consignado: 2
11/2026 18/12/2026 ANA SILVA FICTICIA 011100010120230816134052 111.111.111-11 2025001 341 1.1.00001 300,75
11/2026 18/12/2026 CARLA MENDES FICTICIA 011100010320230816134052 222.222.222-22 2025003 341 1.1.00002 300,00
Total Consignado 600,75
`);

    const reFgts = parseReFgts(`
Filial CNPJ/CPF Endereço
F4 00.000.000/0001-00 Rua Teste, 100
MARIA ATIVA FICTICIA 01F400000120260101 111.111.111-11 101 8%
11 - FGTS mensal R$ 2.000,00 R$ 160,00
TOTAL R$ 2.000,00 R$ 160,00
JOAO DEMITIDO FICTICIO 01F400000220260101 222.222.222-22 101 23/11/2026 8%
11 - FGTS mensal R$ 1.000,00 R$ 80,00
TOTAL R$ 1.000,00 R$ 80,00
PEDRO FALTANTE FICTICIO 01F400000320260101 333.333.333-33 101 8%
11 - FGTS mensal R$ 1.500,00 R$ 120,00
TOTAL R$ 1.500,00 R$ 120,00
`);

    const fgtsDigital = parseFgtsDigitalFgts(`
Detalhe da Guia a Ser Emitida
Qtd. Trabalhadores FGTS: 1
Total da Guia (FGTS + Consignado): 760,75
Estabelecimento: 00.000.000/0001-00
11/2026 MARIA ATIVA FICTICIA 01F400000120260101 111.111.111-11 101 18/12/2026 Mensal 2.000,00 159,95 0,00 0,00 0,00 159,95
Total do Estabelecimento 00.000.000/0001-00 2.000,00 159,95 0,00 0,00 0,00 159,95
Total FGTS 2.000,00 159,95 0,00 0,00 0,00 159,95
`);

    // Execução parcial (apenas 1 relatório por vez)
    const parcial = cruzarRelatoriosConsignadoFgts({ reFgts });
    assert.equal(parcial.consignadoFolhaVsGuia, null);
    assert.equal(parcial.reVsFgtsDigital, null);

    // Execução completa
    const cruz = cruzarRelatoriosConsignadoFgts({ folha, fgtsConsignado, fgtsDigital, reFgts });
    assert.equal(cruz.consignadoFolhaVsGuia.qtdOk, 1);
    assert.equal(cruz.consignadoFolhaVsGuia.qtdDivergentes, 1);
    assert.equal(cruz.consignadoFolhaVsGuia.diferencaTotal, -20);

    assert.equal(cruz.reVsFgtsDigital.desligadosQtd, 1);
    assert.equal(cruz.reVsFgtsDigital.faltantesNoFgtsDigital.length, 1);
    assert.equal(cruz.reVsFgtsDigital.faltantesNoFgtsDigital[0].nome, 'PEDRO FALTANTE FICTICIO');
    assert.equal(cruz.reVsFgtsDigital.faltantesFgts, 120);
    assert.equal(cruz.reVsFgtsDigital.difArredondamento, 0.05);
});

test('parseFgtsDigitalFgts reconstrói nomes quebrados em 2 linhas e lê Relação de Estabelecimentos', () => {
    const texto = `
Detalhe da Guia a Ser Emitida
Empregador: 00.000.000
Nome Empregador: EMPRESA FICTICIA LTDA Qtd. Trabalhadores FGTS: 3
Total da Guia (FGTS + Consignado): 1.500,00
Estabelecimento: 00.000.000/0001-00
11/2026 ANTONIO LUCAS FLORENTINO
CAMURCA GUIMARAES
11/2026 010100000120230101 111.111.111-11 101 18/12/2026 Mensal 3.000,00 240,00 0,00 0,00 0,00 240,00
FRANCISCO CARLOS CAVALCANTE
11/2026 010100000220230101 222.222.222-22 101 18/12/2026 Mensal 2.000,00 160,00 0,00 0,00 0,00 160,00
DO NASCIMENTO
11/2026 MARIA TESTE SIMPLES 010100000320230101 333.333.333-33 101 18/12/2026 Mensal 1.000,00 80,00 0,00 0,00 0,00 80,00
Total do Estabelecimento 00.000.000/0001-00 6.000,00 480,00 0,00 0,00 0,00 480,00
Relação de Estabelecimentos
11/2026 00.000.000/0001-00 3 6.000,00 480,00
Total FGTS 6.000,00 480,00
`;

    assert.equal(detectarTipoRelatorio(texto), 'fgts_digital_fgts');
    const res = parseFgtsDigitalFgts(texto);
    assert.equal(res.trabalhadores.length, 3);
    assert.equal(res.trabalhadores[0].nome, 'ANTONIO LUCAS FLORENTINO CAMURCA GUIMARAES');
    assert.equal(res.trabalhadores[1].nome, 'FRANCISCO CARLOS CAVALCANTE DO NASCIMENTO');
    assert.equal(res.trabalhadores[2].nome, 'MARIA TESTE SIMPLES');
    assert.equal(res.estabelecimentos.length, 1);
    assert.equal(res.estabelecimentos[0].qtdTrabalhadores, 3);
    assert.equal(res.totalFgts, 480);
});

test('parseFgtsDigitalConsignado lê cabeçalho quebrado, contratos alfanuméricos e nomes em 2 linhas', () => {
    const texto = `
Detalhe da Guia a Ser Emitida
Qtd. Trabalhadores Consignado:
Empregador: 00.000.000 2
Total da Guia (FGTS + Consignado): 950,50
11/2026 18/12/2026 ANA PAULA OLIVEIRA
11/2026 18/12/2026 01010001 111.111.111-11 ABC12345 341 1.1.00001 250,25
DA SILVA
11/2026 18/12/2026 01010001 111.111.111-11 DEF98765 104 1.1.00002 200,25
11/2026 18/12/2026 BRUNO FICTICIO 999 222.222.222-22 2025009 237 1.1.00003 500,00
Total Consignado 950,50
`;

    assert.equal(detectarTipoRelatorio(texto), 'fgts_digital_consignado');
    const res = parseFgtsDigitalConsignado(texto);
    assert.equal(res.meta.qtdTrabalhadoresDeclarada, 2);
    assert.equal(res.contratos.length, 3);
    assert.equal(res.trabalhadores.length, 2);
    assert.equal(res.total, 950.5);
    assert.equal(res.trabalhadores[0].qtdContratos, 2);
    assert.equal(res.trabalhadores[0].total, 450.5);
});

test('parseReFgts mantém trabalhador dividido entre páginas e separa desligados', () => {
    const paginas = [
        {
            pageNum: 1,
            items: [
                { x: 20, y: 780, str: 'Relatório Conferência de FGTS' },
                { x: 20, y: 760, str: 'Grupo de Empresa: 01 - TESTE Competência: 11/2026' },
                { x: 20, y: 740, str: 'Filial CNPJ/CPF Endereço' },
                { x: 20, y: 720, str: '01 00.000.000/0001-00 RUA TESTE, 100' },
                { x: 20, y: 700, str: 'CARLA ATIVA FICTICIA 01010001 111.111.111-11 101 8%' }
            ]
        },
        {
            pageNum: 2,
            items: [
                { x: 20, y: 760, str: '11 - FGTS mensal R$ 2.500,00 R$ 200,00' },
                { x: 20, y: 745, str: 'TOTAL R$ 2.500,00 R$ 200,00' },
                { x: 20, y: 720, str: 'MARCOS DESLIGADO FICTICIO 01010002 222.222.222-22 101 25/11/2026 8%' },
                { x: 20, y: 705, str: '15 - FGTS mensal rescisório R$ 1.000,00 R$ 80,00' },
                { x: 20, y: 690, str: 'TOTAL R$ 1.000,00 R$ 80,00' },
                { x: 20, y: 660, str: 'Totalizador Geral' },
                { x: 20, y: 645, str: 'TOTAL R$ 3.500,00 R$ 280,00' }
            ]
        }
    ];

    assert.equal(detectarTipoRelatorio(paginas), 're_fgts');
    const re = parseReFgts(paginas);
    assert.equal(re.meta.qtdTotal, 2);
    assert.equal(re.ativos.length, 1);
    assert.equal(re.desligados.length, 1);
    assert.equal(re.ativos[0].totalFgts, 200);
    assert.equal(re.desligadosFgts, 80);
    assert.equal(re.semDesligadosFgts, 200);
});

test('parseFgtsDigitalFgts desconta encargos (juros/multa) antes de calcular parcela não-FGTS (C1)', () => {
    const res = parseFgtsDigitalFgts(`
Detalhe da Guia a Ser Emitida
Qtd. Trabalhadores FGTS: 1
Total da Guia (FGTS + Consignado): 100,00
Estabelecimento: 00.000.000/0001-00
11/2026 JOAO ATRASO FICTICIO 01010001 111.111.111-11 101 18/12/2026 Mensal 1.000,00 80,00 10,00 2,00 8,00 100,00
Total do Estabelecimento 00.000.000/0001-00 1.000,00 80,00 10,00 2,00 8,00 100,00
Total FGTS 1.000,00 80,00 10,00 2,00 8,00 100,00
`);

    assert.equal(res.totalFgts, 80);
    assert.equal(res.meta.totalEncargos, 20);
    assert.equal(res.meta.consignadoImplicito, 0);
});

test('cruzarRelatoriosConsignadoFgts fecha estabelecimentos com sobras exclusivas e divergência de alíquota (C2)', () => {
    const reFgts = parseReFgts(`
Filial CNPJ/CPF Endereço
01 00.000.000/0001-00 RUA A
JOAO FICTICIO A 01010001 111.111.111-11 103 2%
11 - FGTS mensal R$ 1.000,00 R$ 20,00
TOTAL R$ 1.000,00 R$ 20,00
`);

    const fgtsDigital = parseFgtsDigitalFgts(`
Detalhe da Guia a Ser Emitida
Qtd. Trabalhadores FGTS: 2
Estabelecimento: 00.000.000/0001-00
11/2026 JOAO FICTICIO A 01010001 111.111.111-11 101 18/12/2026 Mensal 1.000,00 80,00 0,00 0,00 0,00 80,00
Total do Estabelecimento 00.000.000/0001-00 1.000,00 80,00 0,00 0,00 0,00 80,00
Estabelecimento: 00.000.000/0002-00
11/2026 MARIA EXTRA FICTICIA 01010002 222.222.222-22 101 18/12/2026 Mensal 500,00 40,00 0,00 0,00 0,00 40,00
Total do Estabelecimento 00.000.000/0002-00 500,00 40,00 0,00 0,00 0,00 40,00
Total FGTS 1.500,00 120,00 0,00 0,00 0,00 120,00
`);

    const { reVsFgtsDigital: rf } = cruzarRelatoriosConsignadoFgts({ reFgts, fgtsDigital });
    assert.equal(rf.divergentesValor.length, 1);
    assert.equal(rf.sobrandoNoFgtsDigital.length, 1);
    assert.equal(rf.porEstabelecimento.length, 2);

    const somaEstabCentavos = rf.porEstabelecimento.reduce((acc, e) => acc + e.difArredondamentoCentavos, 0);
    assert.equal(somaEstabCentavos, rf.difArredondamentoCentavos);
});

test('TotvsConsignadoExport exporta todos os 4 slots isolados, traduz status e respeita limite de 31 chars (C3)', () => {
    const exp = globalThis.TotvsConsignadoExport;
    assert.equal(exp.traduzirStatus('ok'), 'Conferido');
    assert.equal(exp.traduzirStatus('so_folha'), 'Só no Sistema (Folha)');
    assert.equal(exp.traduzirStatus('so_guia'), 'Só no FGTS Digital (Guia)');

    const folha = parseFolhaAnaliticaTexto(`
Filial 01 Nome ANA FICTICIA Matricula 000101
868 ECONSIGNADO 0,00 300,00
Totais Funcionário
`);
    const reSemDesligados = parseReFgts(`
Filial CNPJ/CPF Endereço
01 00.000.000/0001-00 RUA A
ANA FICTICIA 01010001 111.111.111-11 101 8%
11 - FGTS mensal R$ 1.000,00 R$ 80,00
TOTAL R$ 1.000,00 R$ 80,00
`);
    const fgtsDigital = parseFgtsDigitalFgts(`
Detalhe da Guia a Ser Emitida
Estabelecimento: 00.000.000/0001-00
11/2026 ANA FICTICIA 01010001 111.111.111-11 101 18/12/2026 Mensal 1.000,00 80,00 0,00 0,00 0,00 80,00
Total FGTS 1.000,00 80,00 0,00 0,00 0,00 80,00
`);
    const fgtsConsignado = parseFgtsDigitalConsignado(`
Detalhe da Guia a Ser Emitida
11/2026 18/12/2026 ANA FICTICIA 01010001 111.111.111-11 123 341 1.1.0001 300,00
Total Consignado 300,00
`);

    // Mock leve de XLSX em globalThis
    const sheetNamesWritten = [];
    globalThis.XLSX = {
        utils: {
            book_new: () => ({ SheetNames: [], Sheets: {} }),
            aoa_to_sheet: (aoa) => ({ '!ref': `A1:F${aoa.length}` }),
            decode_range: () => ({ s: { r: 0, c: 0 }, e: { r: 0, c: 0 } }),
            encode_cell: () => 'A1',
            book_append_sheet: (wb, ws, name) => {
                assert.ok(name.length <= 31, `Aba > 31 chars: ${name}`);
                wb.SheetNames.push(name);
                sheetNamesWritten.push(name);
            }
        },
        writeFile: () => {}
    };

    try {
        for (const entradaIsolada of [
            { folha },
            { reFgts: reSemDesligados },
            { fgtsDigital },
            { fgtsConsignado }
        ]) {
            assert.doesNotThrow(() => exp.exportarExcelConsignado(entradaIsolada));
            assert.doesNotThrow(() => exp.construirDocDefinitionPdf(entradaIsolada));
        }
        assert.ok(sheetNamesWritten.length >= 5);
    } finally {
        delete globalThis.XLSX;
    }
});
