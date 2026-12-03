import test from 'node:test';
import assert from 'node:assert/strict';
import '../js/totvs/analise-consignado-parser.js';

const {
    ehRubricaConsignadoDesconto,
    parseFolhaAnaliticaTexto,
    parseFolhaAnaliticaPaginas
} = globalThis.TotvsConsignadoParser;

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
