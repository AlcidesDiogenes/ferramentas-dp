import test from 'node:test';
import assert from 'node:assert/strict';
import '../js/totvs/analise-fgts-parser.js';
import '../js/totvs/rateio-fgts-engine.js';
import '../js/totvs/rateio-fgts-export.js';

const {
    detectarTipoRelatorio,
    parseGfdGuiaFgts,
    parseFgtsDigitalFgts,
    parseFgtsDigitalConsignado
} = globalThis.TotvsFgtsParser;

const {
    calcularRateioFgtsPorCnpj
} = globalThis.TotvsRateioFgtsEngine;

const {
    construirDadosAbasExcel,
    construirDocDefinitionPdf,
    exportarPdfRateio
} = globalThis.TotvsRateioFgtsExport;

const TEXTO_GFD_EXEMPLO = `
GFD - Guia do FGTS Digital
CPF/CNPJ do Empregador
00.000.000
Nome/Razão Social do Empregador
EMPRESA MODELO FICTICIA LTDA
Núm. de Pág.
1
Identificador
0126120999999999-1
Tag
00000000 11/2026 MENSAL
Pagar este documento até
18/12/2026
Valor a recolher
1.660,00
Composição do Documento
Informações de recolhimentos do FGTS
11/2026 3 1.010,00 0,00 0,00 0,00 1.010,00
Total FGTS: 1.010,00 0,00 0,00 0,00 1.010,00
Informações de recolhimentos do Consignado
11/2026 650,00 0,00 650,00
Total Consignado: 650,00 0,00 650,00
Total da Guia: 1.660,00
Data de geração da Guia: 09/12/2026 às 12:23:58 - Página 1/1
`;

const TEXTO_DETALHE_FGTS_EXEMPLO = `
Detalhe da Guia Emitida
Empregador: 00.000.000 Nome Empregador: EMPRESA MODELO FICTICIA LTDA Qtd. Trabalhadores FGTS: 3 Origem: Gestão de Guias
Vencimento da Guia: 18/12/2026 Total Parcelado: 0,00 Total da Guia (FGTS + Consignado): 1.660,00
Número da Guia: 0126120999999999-1 Data Emissão: 09/12/2026 12:23:58 (Brasília)
Relação de Trabalhadores
Estabelecimento: 00.000.000/0001-00
Tomador: Sem Tomador
11/2026 ANA FICTICIA MAT001 111.111.111-11 101 18/12/2026 Mensal 5.000,00 400,00 0,00 0,00 0,00 400,00
11/2026 BRUNO FICTICIO MAT002 222.222.222-22 103 18/12/2026 Mensal 1.000,00 20,00 0,00 0,00 0,00 20,00
Total do Estabelecimento 00.000.000/0001-00 6.000,00 420,00 0,00 0,00 0,00 420,00
Estabelecimento: 00.000.000/0002-81
Tomador: Sem Tomador
11/2026 CARLA FICTICIA MAT003 333.333.333-33 101 18/12/2026 Mensal 7.375,00 590,00 0,00 0,00 0,00 590,00
Total do Estabelecimento 00.000.000/0002-81 7.375,00 590,00 0,00 0,00 0,00 590,00
Relação de Estabelecimentos
11/2026 00.000.000/0001-00 2 6.000,00 420,00 0,00 0,00 0,00 0,00 0,00 0,00 420,00
11/2026 00.000.000/0002-81 1 7.375,00 590,00 0,00 0,00 0,00 0,00 0,00 0,00 590,00
Total FGTS 13.375,00 1.010,00 0,00 0,00 0,00 0,00 0,00 0,00 1.010,00
Relação de Tipos de Valor
Estabelecimento: 00.000.000/0001-00
11/2026 11 - FGTS mensal 1 4.000,00 320,00 0,00 0,00 0,00 0,00 0,00 0,00 320,00
11/2026 12 - FGTS 13° salário 1 1.000,00 80,00 0,00 0,00 0,00 0,00 0,00 0,00 80,00
11/2026 15 - FGTS mensal - Aprendiz/Contrato Verde e Amarelo 1 1.000,00 20,00 0,00 0,00 0,00 0,00 0,00 0,00 20,00
Total do Estabelecimento 00.000.000/0001-00 6.000,00 420,00 0,00 0,00 0,00 0,00 0,00 0,00 420,00
Estabelecimento: 00.000.000/0002-81
11/2026 11 - FGTS mensal 1 5.000,00 400,00 0,00 0,00 0,00 0,00 0,00 0,00 400,00
11/2026 12 - FGTS 13° salário 1 2.375,00 190,00 0,00 0,00 0,00 0,00 0,00 0,00 190,00
Total do Estabelecimento 00.000.000/0002-81 7.375,00 590,00 0,00 0,00 0,00 0,00 0,00 0,00 590,00
`;

const TEXTO_DETALHE_CONSIGNADO_EXEMPLO = `
Detalhe da Guia Emitida
Empregador: 00.000.000 Nome Empregador: EMPRESA MODELO FICTICIA LTDA Qtd. Trabalhadores Consignado: 2 Origem: Gestão de Guias
Vencimento da Guia: 18/12/2026 Total da Guia (FGTS + Consignado): 1.660,00
Número da Guia: 0126120999999999-1 Data Emissão: 09/12/2026 12:23:58 (Brasília)
Relação de Trabalhadores
11/2026 18/12/2026 ANA FICTICIA MAT001 111.111.111-11 CT100 341 1.1.0000000000000000001 250,00
11/2026 18/12/2026 ANA FICTICIA MAT001 111.111.111-11 CT101 908 1.1.0000000000000000001 150,00
11/2026 18/12/2026 CARLA FICTICIA MAT003 333.333.333-33 CT200 341 1.1.0000000000000000002 250,00
Total Consignado 650,00
`;

test('detectarTipoRelatorio reconhece GFD e Detalhe da Guia Emitida (FGTS e Consignado)', () => {
    assert.equal(detectarTipoRelatorio(TEXTO_GFD_EXEMPLO), 'gfd_guia_fgts');
    assert.equal(detectarTipoRelatorio(TEXTO_DETALHE_FGTS_EXEMPLO), 'fgts_digital_fgts');
    assert.equal(detectarTipoRelatorio(TEXTO_DETALHE_CONSIGNADO_EXEMPLO), 'fgts_digital_consignado');
});

test('parseGfdGuiaFgts extrai campos principais, FGTS, Consignado e Valor a Recolher', () => {
    const gfd = parseGfdGuiaFgts(TEXTO_GFD_EXEMPLO);

    assert.equal(gfd.meta.numeroGuia, '0126120999999999-1');
    assert.equal(gfd.meta.empregador, '00.000.000');
    assert.equal(gfd.meta.nomeEmpregador, 'EMPRESA MODELO FICTICIA LTDA');
    assert.equal(gfd.meta.vencimento, '18/12/2026');
    assert.equal(gfd.meta.competencia, '11/2026');
    assert.equal(gfd.totalFgts, 1010.00);
    assert.equal(gfd.totalConsignado, 650.00);
    assert.equal(gfd.valorRecolher, 1660.00);
});

test('parseFgtsDigitalFgts extrai Tipos de Valor por CNPJ e Número da Guia', () => {
    const fd = parseFgtsDigitalFgts(TEXTO_DETALHE_FGTS_EXEMPLO);

    assert.equal(fd.meta.numeroGuia, '0126120999999999-1');
    assert.equal(fd.estabelecimentos.length, 2);
    assert.equal(fd.estabelecimentos[0].tiposValor.length, 3);
    assert.equal(fd.estabelecimentos[0].tiposValor[0].tipoValor, '11 - FGTS mensal');
    assert.equal(fd.estabelecimentos[0].tiposValor[1].total, 80.00);
    assert.equal(fd.estabelecimentos[1].tiposValor.length, 2);
});

test('calcularRateioFgtsPorCnpj cruza os 3 relatórios e fecha 100% com a GFD por CNPJ', () => {
    const gfd = parseGfdGuiaFgts(TEXTO_GFD_EXEMPLO);
    const fgtsDigital = parseFgtsDigitalFgts(TEXTO_DETALHE_FGTS_EXEMPLO);
    const fgtsConsignado = parseFgtsDigitalConsignado(TEXTO_DETALHE_CONSIGNADO_EXEMPLO);

    const rateio = calcularRateioFgtsPorCnpj({ gfd, fgtsDigital, fgtsConsignado });

    assert.equal(rateio.conferencia.status, 'conferido');
    assert.equal(rateio.conferencia.diferencaGuiaCentavos, 0);
    assert.equal(rateio.pendenciasConsignado.length, 0);
    assert.equal(rateio.estabelecimentos.length, 2);

    // CNPJ 0001-00: FGTS 420,00 + Consignado 400,00 = 820,00
    const e1 = rateio.estabelecimentos[0];
    assert.equal(e1.cnpj, '00.000.000/0001-00');
    assert.equal(e1.totalFgts, 420.00);
    assert.equal(e1.totalConsignado, 400.00);
    assert.equal(e1.totalRateado, 820.00);
    assert.equal(e1.qtdTrabalhadoresConsignado, 1);
    assert.equal(e1.qtdContratosConsignado, 2);

    // CNPJ 0002-81: FGTS 590,00 + Consignado 250,00 = 840,00
    const e2 = rateio.estabelecimentos[1];
    assert.equal(e2.cnpj, '00.000.000/0002-81');
    assert.equal(e2.totalFgts, 590.00);
    assert.equal(e2.totalConsignado, 250.00);
    assert.equal(e2.totalRateado, 840.00);

    assert.equal(rateio.totais.geralRateado, 1660.00);
});

test('calcularRateioFgtsPorCnpj isola pendência quando trabalhador tem múltiplos CNPJs sem matrícula ou não está no FGTS e aceita alocação manual', () => {
    const fgtsDigital = parseFgtsDigitalFgts(`
Detalhe da Guia Emitida
Número da Guia: 0126120999999999-2
Relação de Trabalhadores
Estabelecimento: 00.000.000/0001-00
11/2026 JOAO MULTIPLO MAT_A 444.444.444-44 101 18/12/2026 Mensal 1.000,00 80,00 0,00 0,00 0,00 80,00
Estabelecimento: 00.000.000/0002-81
11/2026 JOAO MULTIPLO MAT_B 444.444.444-44 101 18/12/2026 Mensal 2.000,00 160,00 0,00 0,00 0,00 160,00
Total FGTS 3.000,00 240,00 0,00 0,00 0,00 240,00
`);

    const fgtsConsignado = parseFgtsDigitalConsignado(`
Detalhe da Guia Emitida
Número da Guia: 0126120999999999-2
Relação de Trabalhadores
11/2026 18/12/2026 JOAO MULTIPLO MAT_DIFERENTE 444.444.444-44 CT1 341 1.1.0001 100,00
11/2026 18/12/2026 MARIA AUSENTE MAT_X 555.555.555-55 CT2 341 1.1.0002 50,00
Total Consignado 150,00
`);

    const pendente = calcularRateioFgtsPorCnpj({ fgtsDigital, fgtsConsignado });
    assert.equal(pendente.conferencia.status, 'pendente_alocacao');
    assert.equal(pendente.pendenciasConsignado.length, 2);
    assert.equal(pendente.pendenciasConsignado[0].motivo, 'multiplos_cnpjs');
    assert.equal(pendente.pendenciasConsignado[1].motivo, 'nao_encontrado_fgts');
    assert.equal(pendente.totais.consignadoPendente, 150.00);

    const resolvido = calcularRateioFgtsPorCnpj({
        fgtsDigital,
        fgtsConsignado,
        alocacoesManuais: {
            '44444444444': '00.000.000/0002-81',
            '55555555555': '00.000.000/0001-00'
        }
    });
    assert.equal(resolvido.pendenciasConsignado.length, 0);
    assert.equal(resolvido.conferencia.status, 'conferido');
    assert.equal(resolvido.estabelecimentos[0].totalConsignado, 50.00);
    assert.equal(resolvido.estabelecimentos[1].totalConsignado, 100.00);
});

test('calcularRateioFgtsPorCnpj alerta quando há divergência de Número da Guia entre PDFs', () => {
    const gfd = parseGfdGuiaFgts(TEXTO_GFD_EXEMPLO);
    const fgtsDigital = parseFgtsDigitalFgts(TEXTO_DETALHE_FGTS_EXEMPLO.replace('0126120999999999-1', '0126120000000000-9'));
    const rateio = calcularRateioFgtsPorCnpj({ gfd, fgtsDigital });

    assert.ok(rateio.alertas.some((a) => a.tipo === 'guia_divergente'));
});

test('TotvsRateioFgtsExport constrói dados de Excel e definição de PDF limpo sem erros', () => {
    const gfd = parseGfdGuiaFgts(TEXTO_GFD_EXEMPLO);
    const fgtsDigital = parseFgtsDigitalFgts(TEXTO_DETALHE_FGTS_EXEMPLO);
    const fgtsConsignado = parseFgtsDigitalConsignado(TEXTO_DETALHE_CONSIGNADO_EXEMPLO);
    const rateio = calcularRateioFgtsPorCnpj({ gfd, fgtsDigital, fgtsConsignado });

    const abas = construirDadosAbasExcel(rateio);
    assert.ok(abas.abaRateio.length >= 6);
    assert.ok(abas.abaTiposValor.length >= 8);
    assert.ok(abas.abaTrabsFgts.length >= 6);
    assert.ok(abas.abaConsignado.length >= 5);
    assert.ok(abas.abaContratos.length >= 6);

    const doc = construirDocDefinitionPdf(rateio);
    assert.equal(doc.pageOrientation, 'landscape');
    assert.ok(Array.isArray(doc.content) && doc.content.length > 5);
});

test('parseGfdGuiaFgts não confunde data de vencimento com nome do empregador quando PDF junta cabeçalhos', () => {
    const gfdComDataPerto = `
GFD - Guia do FGTS Digital
CPF/CNPJ do Empregador Nome/Razão Social do Empregador Pagar este documento até
18/12/2026
00.000.000 EMPRESA MODELO FICTICIA LTDA às 21:59:59 (Brasília)
Identificador
0126120999999999-1
Valor a recolher
1.660,00
Total FGTS: 1.010,00 0,00 0,00 0,00 1.010,00
Total Consignado: 650,00 0,00 650,00
`;
    const gfd = parseGfdGuiaFgts(gfdComDataPerto);
    assert.equal(gfd.meta.empregador, '00.000.000');
    assert.equal(gfd.meta.vencimento, '18/12/2026');
    assert.equal(gfd.meta.nomeEmpregador, 'EMPRESA MODELO FICTICIA LTDA');
});

test('exportarPdfRateio executa sem ReferenceError e aciona download do pdfMake', async () => {
    const gfd = parseGfdGuiaFgts(TEXTO_GFD_EXEMPLO);
    const fgtsDigital = parseFgtsDigitalFgts(TEXTO_DETALHE_FGTS_EXEMPLO);
    const fgtsConsignado = parseFgtsDigitalConsignado(TEXTO_DETALHE_CONSIGNADO_EXEMPLO);
    const rateio = calcularRateioFgtsPorCnpj({ gfd, fgtsDigital, fgtsConsignado });

    let nomeBaixado = '';
    const originalPdfMake = globalThis.pdfMake;
    globalThis.pdfMake = {
        vfs: { 'Roboto-Regular.ttf': 'ok' },
        createPdf: () => ({
            download: (nome) => { nomeBaixado = nome; }
        })
    };

    try {
        await exportarPdfRateio(rateio);
        assert.equal(nomeBaixado, 'rateio_fgts_cnpj_0126120999999999-1.pdf');
    } finally {
        if (originalPdfMake === undefined) {
            delete globalThis.pdfMake;
        } else {
            globalThis.pdfMake = originalPdfMake;
        }
    }
});
