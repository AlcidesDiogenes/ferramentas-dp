// tests/conferencia-totvs.test.js
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { parseGper106 } from '../js/totvs/conferencia/modelos/gper106-13-2p-parser.js';
import { parseGper080 } from '../js/totvs/conferencia/modelos/gper080-medias-parser.js';
import { auditarGper106, detectarParametrosEncargos } from '../js/totvs/conferencia/modelos/gper106-13-2p-auditor.js';
import { auditarGper106Mensal, detectarParametrosEncargosPorFilial } from '../js/totvs/conferencia/modelos/gper106-mensal-auditor.js';
import { auditarGper106Adiantamento } from '../js/totvs/conferencia/modelos/gper106-adiantamento-auditor.js';
import { auditarGper106PrimeiraParcela } from '../js/totvs/conferencia/modelos/gper106-13-1p-auditor.js';
import { obterDefinicoesVerbas, classificarVerba } from '../js/totvs/conferencia/verbas-config.js';

const AMOSTRA_GPER106 = `
Folha: 1
SIGA/GPER106/v.12 2a. Parcela do 13o. Salário - Periodo : 01/12/2026 A 31/12/2026 - Analítico - Nome Dt.Ref: 10/12/2026
Hora: 13:46:26 Emissão: 10/12/2026
Grupo de Empresa: EMPRESA FICTICIA / Filial: Matriz
Tipo de Contrato:Todos Processo:00001 - CELETISTA/ESTAGIARIO
Periodo:202612 Pagamento:01 Dt.Período:01/12/2026-31/12/2026 Dt.Pagto:20/12/2026
Filial RP Nome PESSOA FICTICIA UM Matricula 900001
Funcao 156 Descricao BORRACHEIRO
Centro Custo 140001 Descricao OFICINA (VP)
Depto. 000000003 Descricao OPERACAO
Data Admis. 03/04/2026 Cat. Func. M Sal.: 1.769,57
Dep. I.R. Dep.Sal.Fam. Hrs. Mensais 220,00
Perc.Adto.: 050
Sit. Folha NORMAL
 P R O V E N T O S D E S C O N T O S B A S E S
Cod. Descricao Ref. Valor | Cod. Descricao Ref. Valor | Cod. Descricao Valor
314 2A P.13 SALA 9,00 1.327,18 | 706 INSS 13 SALA 0,00 140,97 | B04 B.INSS ATE LIM 1.836,65
317 MED.13 SAL.V 9,00 488,99 | 946 DESC.ANT.13 0,00 879,22 | B67 INSS EMPRESA 367,33
319 MED.13 SAL.H 9,00 20,48 | B70 TERCEIROS 106,53
B73 ACID.TRABALHO 27,55
C72 BASE IR.13 SAL 1.836,65
D31 BASE FGTS 13 S 957,43
D32 FGTS 13 SALARI 76,59
E50 INSS 13.SAL.7, 121,57
E51 INSS 13.SAL.9% 19,40
J55 SALARIO BASE 1 1.769,57
J68 LIQ.13 SALARIO 816,46
Totais Funcionário RP900001
 27,00 1.836,65 0,00 1.020,19 LIQUIDO: 816,46
Filial RP Nome PESSOA FICTICIA DOIS Matricula 900002
Funcao 0152 Descricao APRENDIZ ADMINISTRAT
Centro Custo 120402 Descricao DEPARTAMENTO PESSOAL
Depto. 000000002 Descricao ADMINISTRACAO DE VEN
Data Admis. 24/11/2026 Cat. Func. H Sal.: 7,62
Dep. I.R. Dep.Sal.Fam. Hrs. Mensais 100,00
Perc.Adto.: 050
Sit. Folha NORMAL
 P R O V E N T O S D E S C O N T O S B A S E S
Cod. Descricao Ref. Valor | Cod. Descricao Ref. Valor | Cod. Descricao Valor
314 2A P.13 SALA 1,00 63,50 706 INSS 13 SALA 0,00 4,76 B04 B.INSS ATE LIM 63,50
B67 INSS EMPRESA 12,70
B70 TERCEIROS 3,68
B73 ACID.TRABALHO 0,95
D31 BASE FGTS 13 S 63,50
D32 FGTS 13 SALARI 1,27
E50 INSS 13.SAL.7, 4,76
J55 SALARIO BASE 1 762,00
J68 LIQ.13 SALARIO 58,74
Totais Funcionário RP900002
 1,00 63,50 0,00 4,76 LIQUIDO: 58,74
Filial RP Nome PESSOA FICTICIA TRES Matricula 900003
Funcao 13 Descricao ASSISTENTE ADMINISTR
Centro Custo 120202 Descricao TESOURARIA
Depto. 000000002 Descricao ADMINISTRACAO DE VEN
Data Admis. 02/05/2025 Cat. Func. M Sal.: 2.201,58
Dep. I.R. 01 Dep.Sal.Fam. 01 Hrs. Mensais 220,00
Perc.Adto.: 050
Sit. Folha NORMAL
 P R O V E N T O S D E S C O N T O S B A S E S
Cod. Descricao Ref. Valor | Cod. Descricao Ref. Valor | Cod. Descricao Valor
314 2A P.13 SALA 8,00 1.467,72 706 INSS 13 SALA 0,00 176,65 B04 B.INSS ATE LIM 2.233,05
319 MED.13 SAL.H 8,00 20,98 946 DESC.ANT.13 0,00 1.116,53 B18 B.INSS S/LIC.M 1.488,70
322 2A P.13 SAL. 4,00 733,86 B67 INSS EMPRESA 297,74
326 MED.13 MAT.HRS 4,00 10,49 B70 TERCEIROS 86,34
B73 ACID.TRABALHO 22,33
D31 BASE FGTS 13 S 1.116,52
D32 FGTS 13 SALARI 89,32
E12 DED.SAL.MAT.13 744,35
E37 DED.DEP.13 SAL 189,59
Folha: 2
SIGA/GPER106/v.12 2a. Parcela do 13o. Salário - Periodo : 01/12/2026 A 31/12/2026 - Analítico - Nome Dt.Ref: 10/12/2026
Cod. Descricao Ref. Valor | Cod. Descricao Ref. Valor | Cod. Descricao Valor
E50 INSS 13.SAL.7, 121,57
E51 INSS 13.SAL.9% 55,08
J55 SALARIO BASE 1 2.201,58
J68 LIQ.13 SALARIO 939,87
Totais Funcionário RP900003
 24,00 2.233,05 0,00 1.293,18 LIQUIDO: 939,87
Total Empresa:
 52,00 4.133,20 0,00 2.318,13 LIQUIDO: 1.815,07
`;

const AMOSTRA_GPER080 = `
| Filial: RP - Matriz |
| Funcionario....: PESSOA FICTICIA UM Cart.Trab.:0000000 - 0000 Registro: 900001 Admissao:03/04/2026 |
| Salario Base...: 1.769,57 por mes 58,99 por dia 8,04 por hora |
| *** TOTAL ADTO. - 13o Salario *** || |
| ** TOTAL 0,00 879,22 879,22 || |
| *** TOTAIS - 13o Salario *** || |
| * TOT OUTROS 271,34 5.867,88 5.867,88 || |
| * MED OUTROS 30,15 651,98 651,98 || |
| * OUTROS PGTO 22,61 488,99 488,99 || |
| * TOT H.EXT 14,59 245,79 245,79 || |
| * MED H.EXT 1,62 27,31 27,31 || |
| * H.EXT PGTO 1,22 20,48 20,48 || |
| ** TOTAL 285,93 6.113,67 6.113,67 || |
| ** MEDIA 31,77 679,29 679,29 || |
| ** MEDIA PGTO 23,83 509,47 509,47 || |
| Filial: RP - Matriz |
| Funcionario....: PESSOA FICTICIA QUATRO Cart.Trab.:0000000 - 0000 Registro: 900004 Admissao:24/06/2026 |
| Salario Base...: 3.500,00 por mes 116,67 por dia 15,91 por hora |
| *** TOTAIS - 13o Salario *** || |
| * OUTROS PGTO 0,00 0,00 0,00 || |
| * H.EXT PGTO 0,45 8,07 8,07 || |
| ** MEDIA PGTO 0,45 8,07 8,07 || |
`;

describe('Conferência TOTVS — Verbas Config', () => {
    it('classifica verbas por descrição semântica mesmo quando código varia', () => {
        const defs = obterDefinicoesVerbas({});
        assert.equal(classificarVerba({ codigo: '991', descricao: '2A P.13 SALA' }, defs), 'parcela_2_13');
        assert.equal(classificarVerba({ codigo: '992', descricao: 'INSS 13 SALA' }, defs), 'inss_13');
        assert.equal(classificarVerba({ codigo: '993', descricao: 'DESC.ANT.13' }, defs), 'desc_adiant_13');
    });

    it('prioriza código customizado configurado pelo usuário', () => {
        const defs = obterDefinicoesVerbas({ parcela_2_13: '814' });
        assert.equal(classificarVerba({ codigo: '814', descricao: 'VERBA CUSTOM' }, defs), 'parcela_2_13');
    });
});

describe('Conferência TOTVS — Parser e Auditor GPER106 + GPER080', () => {
    it('faz parse do GPER106 mantendo quebras de página e detectando encargos', () => {
        const folha = parseGper106(AMOSTRA_GPER106);
        assert.equal(folha.colaboradores.length, 3);
        assert.equal(folha.colaboradores[2].matricula, '900003');
        assert.equal(folha.colaboradores[2].basesMap.E12, 744.35);
        assert.equal(folha.colaboradores[2].basesMap.J68, 939.87);

        const enc = detectarParametrosEncargos(folha.colaboradores);
        assert.equal(enc.aliquotaTerceiros, 5.8);
        assert.equal(enc.aliquotaRat, 1.5);
    });

    it('audita corretamente mensalista, aprendiz 2% FGTS, maternidade e cruza com GPER080', () => {
        const folha = parseGper106(AMOSTRA_GPER106);
        const medias = parseGper080(AMOSTRA_GPER080);
        const res = auditarGper106(folha, medias);

        assert.equal(res.kpis.totalColaboradores, 3);
        assert.equal(res.kpis.comErros, 0);
        assert.equal(res.kpis.aprovados, 3);
        assert.equal(res.batimentoEmpresa.ok, true);

        // Colaborador ausente na folha (900004 presente só no GPER080)
        assert.equal(res.ausentesNaFolha.length, 1);
        assert.equal(res.ausentesNaFolha[0].matricula, '900004');
    });

    it('detecta erro quando valor do GPER080 diverge da folha', () => {
        const folha = parseGper106(AMOSTRA_GPER106);
        const medias = parseGper080(AMOSTRA_GPER080);
        medias.porMatricula['900001'].totais.outrosPgto = 600.00; // divergir de 488,99

        const res = auditarGper106(folha, medias);
        const colab1 = res.colaboradores.find(c => c.matricula === '900001');
        assert.equal(colab1.statusGeral, 'erro');
        assert.ok(colab1.checks.some(ck => ck.status === 'erro' && ck.regra.includes('GPER080')));
    });
});

describe('Conferência TOTVS — Auditor Folha Mensal (SIGA/GPER106)', () => {
    it('detecta alíquotas de RAT distintas por filial (multi-filial)', () => {
        const colaboradores = [
            {
                filial: '11',
                matricula: '000001',
                basesMap: { B00: 2000, B70: 116.00, B73: 40.00 }
            },
            {
                filial: 'F2',
                matricula: '000002',
                basesMap: { B00: 2000, B70: 116.00, B73: 20.00 }
            },
            {
                filial: 'F7',
                matricula: '000003',
                basesMap: { B00: 2000, B70: 116.00, B73: 65.40 }
            }
        ];

        const enc = detectarParametrosEncargosPorFilial(colaboradores);
        assert.equal(enc.porFilial['11'].aliquotaRat, 2);
        assert.equal(enc.porFilial['F2'].aliquotaRat, 1);
        assert.equal(enc.porFilial['F7'].aliquotaRat, 3.27);
        assert.equal(enc.porFilial['11'].aliquotaTerceiros, 5.8);
    });

    it('audita mensalista (INSS + IRRF + FGTS 8%), aprendiz horista (2% + faltas), afastado (insuficiência) e demitido (FGTS rescisório)', () => {
        const dadosFolha = {
            meta: {
                grupoEmpresa: 'GRUPO TESTE',
                filialNome: 'Matriz',
                competencia: '202611',
                dtRef: '30/11/2026',
                dtPagto: '04/12/2026'
            },
            colaboradores: [
                // 1) Mensalista normal: Salário 5500, Adto 2200, INSS 588.32, IRRF (base 5500 - 588.32 = 4911.68 -> imposto 400.78 - red 0? Let's use 5500!)
                {
                    filial: '11',
                    matricula: '000100',
                    nome: 'COLABORADOR MENSALISTA',
                    funcao: 'ANALISTA',
                    situacao: 'NORMAL',
                    salario: 3000.00,
                    hrsMensais: 220,
                    percAdto: 40,
                    depIR: 0,
                    proventos: [
                        { codigo: '001', descricao: 'SALARIO MENSAL', ref: 30, valor: 3000.00 }
                    ],
                    descontos: [
                        { codigo: '758', descricao: 'ADIANT. QUINZ.', ref: 0, valor: 1200.00 },
                        { codigo: '700', descricao: 'INSS', ref: 0, valor: 248.60 }
                    ],
                    basesMap: {
                        B00: 3000.00,
                        C51: 3000.00,
                        D05: 2751.40,
                        D26: 3000.00,
                        D27: 240.00,
                        B67: 600.00,
                        B70: 174.00,
                        B73: 60.00,
                        J80: 1551.40
                    },
                    totaisInformados: { totalProventos: 3000.00, totalDescontos: 1448.60, liquido: 1551.40 }
                },
                // 2) Aprendiz horista com 2% FGTS e falta
                {
                    filial: 'F2',
                    matricula: '000200',
                    nome: 'JOVEM APRENDIZ',
                    funcao: 'MENOR APRENDIZ',
                    situacao: 'NORMAL',
                    salario: 7.62,
                    hrsMensais: 100,
                    percAdto: 0,
                    depIR: 0,
                    proventos: [
                        { codigo: '004', descricao: 'SAL.HORA NORM', ref: 80, valor: 609.60 },
                        { codigo: '007', descricao: 'DSR HORISTA', ref: 20, valor: 152.40 }
                    ],
                    descontos: [
                        { codigo: '791', descricao: 'FALTAS (HORAS)', ref: 4, valor: 30.48 },
                        { codigo: '700', descricao: 'INSS', ref: 0, valor: 54.86 }
                    ],
                    basesMap: {
                        B00: 731.52,
                        D26: 731.52,
                        D27: 14.63,
                        B67: 146.30,
                        B70: 42.42,
                        B73: 7.31,
                        J80: 676.66
                    },
                    totaisInformados: { totalProventos: 762.00, totalDescontos: 85.34, liquido: 676.66 }
                },
                // 3) Afastado com insuficiência de saldo
                {
                    filial: '11',
                    matricula: '000300',
                    nome: 'COLABORADOR AFASTADO',
                    funcao: 'OPERADOR',
                    situacao: 'AFASTADO',
                    salario: 2000.00,
                    hrsMensais: 220,
                    percAdto: 40,
                    depIR: 0,
                    proventos: [
                        { codigo: '246', descricao: 'INSUFIC.SALD', ref: 0, valor: 150.00 }
                    ],
                    descontos: [
                        { codigo: '936', descricao: 'DESC.INSUF.S', ref: 0, valor: 150.00 }
                    ],
                    basesMap: { J80: 0.00 },
                    totaisInformados: { totalProventos: 150.00, totalDescontos: 150.00, liquido: 0.00 }
                },
                // 4) Demitido com FGTS rescisório
                {
                    filial: 'F7',
                    matricula: '000400',
                    nome: 'COLABORADOR DEMITIDO',
                    funcao: 'MOTORISTA',
                    situacao: 'DEMITIDO',
                    salario: 2500.00,
                    hrsMensais: 220,
                    percAdto: 40,
                    depIR: 0,
                    proventos: [
                        { codigo: '001', descricao: 'SALARIO MENSAL', ref: 10, valor: 833.33 }
                    ],
                    descontos: [
                        { codigo: '700', descricao: 'INSS', ref: 0, valor: 62.50 }
                    ],
                    basesMap: {
                        B00: 833.33,
                        D51: 833.33,
                        D52: 66.66,
                        B67: 166.66,
                        B70: 48.33,
                        B73: 27.24,
                        J80: 770.83
                    },
                    totaisInformados: { totalProventos: 833.33, totalDescontos: 62.50, liquido: 770.83 }
                }
            ],
            totalEmpresa: {
                totalProventos: 4745.33,
                totalDescontos: 1746.44,
                liquido: 2998.89
            }
        };

        const res = auditarGper106Mensal(dadosFolha);
        assert.equal(res.kpis.totalColaboradores, 4);
        assert.equal(res.kpis.comErros, 0);
        assert.equal(res.batimentoEmpresa.ok, true);

        const mensalista = res.colaboradores.find(c => c.matricula === '000100');
        assert.equal(mensalista.statusGeral, 'ok');

        const aprendiz = res.colaboradores.find(c => c.matricula === '000200');
        assert.equal(aprendiz.statusGeral, 'alerta');
        assert.ok(aprendiz.checks.some(ck => ck.regra.includes('Faltas') && ck.status === 'alerta'));
        assert.ok(aprendiz.checks.some(ck => ck.regra.includes('Aprendiz 2%') && ck.status === 'ok'));

        const afastado = res.colaboradores.find(c => c.matricula === '000300');
        assert.equal(afastado.statusGeral, 'alerta');
        assert.ok(afastado.checks.some(ck => ck.regra.includes('Insuficiência de Saldo')));

        const demitido = res.colaboradores.find(c => c.matricula === '000400');
        assert.equal(demitido.statusGeral, 'alerta');
        assert.ok(demitido.checks.some(ck => ck.regra.includes('FGTS Rescisório') && ck.status === 'ok'));
    });

    it('dispensa retenção de IRRF quando valor apurado é <= R$ 10,00', () => {
        // Base 5.015,00 (com INSS 509,79) gera IRRF ~ R$ 1,12 (<= 10,00) -> não desconta na folha
        const dadosFolha = {
            meta: { competencia: '202611' },
            colaboradores: [
                {
                    filial: '11',
                    matricula: '000500',
                    nome: 'IRRF MENOR QUE 10',
                    funcao: 'ANALISTA',
                    situacao: 'NORMAL',
                    salario: 5015.00,
                    hrsMensais: 220,
                    percAdto: 0,
                    depIR: 0,
                    proventos: [{ codigo: '001', descricao: 'SALARIO MENSAL', ref: 30, valor: 5015.00 }],
                    descontos: [{ codigo: '700', descricao: 'INSS', ref: 0, valor: 503.61 }],
                    basesMap: { B00: 5015.00, C51: 5015.00, D05: 4511.39, D26: 5015.00, D27: 401.20, J80: 4511.39 },
                    totaisInformados: { totalProventos: 5015.00, totalDescontos: 503.61, liquido: 4511.39 }
                }
            ],
            totalEmpresa: { totalProventos: 5015.00, totalDescontos: 503.61, liquido: 4511.39 }
        };

        const res = auditarGper106Mensal(dadosFolha);
        const col = res.colaboradores[0];
        assert.equal(col.statusGeral, 'ok');
        assert.ok(col.checks.some(ck => ck.regra.includes('IRRF') && ck.status === 'ok' && ck.mensagem.includes('10,00')));
    });

    it('não duplica dedução de pensão alimentícia quando C51 já vem líquido de INSS e pensão', () => {
        const dadosFolha = {
            meta: { competencia: '202611' },
            colaboradores: [
                {
                    filial: 'F2',
                    matricula: '900008',
                    nome: 'COLABORADOR PENSAO ALIMENTICIA',
                    funcao: 'GERENTE',
                    situacao: 'NORMAL',
                    salario: 5727.98,
                    hrsMensais: 220,
                    percAdto: 50,
                    depIR: 1,
                    proventos: [
                        { codigo: '001', descricao: 'SALARIO', ref: 30, valor: 5727.98 },
                        { codigo: '050', descricao: 'COMISSOES', ref: 0, valor: 1925.67 }
                    ],
                    descontos: [
                        { codigo: '700', descricao: 'INSS', ref: 0, valor: 873.01 },
                        { codigo: '728', descricao: 'IR', ref: 27.5, valor: 561.77 },
                        { codigo: '905', descricao: 'PENS.ALIMENT', ref: 20, valor: 1243.77 }
                    ],
                    basesMap: {
                        B00: 7653.65,
                        C51: 5536.87,
                        D05: 7653.65,
                        D26: 7653.65,
                        D27: 612.29,
                        J80: 4975.10
                    },
                    totaisInformados: { totalProventos: 7653.65, totalDescontos: 2678.55, liquido: 4975.10 }
                }
            ],
            totalEmpresa: { totalProventos: 7653.65, totalDescontos: 2678.55, liquido: 4975.10 }
        };

        const res = auditarGper106Mensal(dadosFolha);
        const col = res.colaboradores[0];
        // A fixture tem comissão sem a verba de DSR, que a conferência de DSR acusa; aqui interessa o resto.
        assert.deepEqual(col.checks.filter(ck => ck.status !== 'ok').map(ck => ck.regra), ['DSR sobre Comissão']);
        assert.ok(col.checks.some(ck => ck.regra.includes('IRRF') && ck.status === 'ok' && ck.esperado === 561.77));
    });
});

describe('Conferência TOTVS — Auditor Adiantamento Salarial (SIGA/GPER106)', () => {
    it('audita adiantamento integral, férias >= 15d (OK) e emite aviso quando colaborador tem < 15 dias trabalhados no mês', () => {
        const dadosAdto = {
            meta: { competencia: '202611', dtRef: '12/11/2026', dtPagto: '13/11/2026' },
            colaboradores: [
                // 1) Normal integral com desconto 877 PROV.ECONSIG
                {
                    filial: '11',
                    matricula: '000065',
                    nome: 'COLABORADOR INTEGRAL',
                    dataAdmissao: '18/12/2020',
                    catFunc: 'M',
                    salario: 2690.47,
                    hrsMensais: 220,
                    percAdto: 50,
                    sitFolha: 'NORMAL',
                    sitPeriodo: '',
                    proventos: [{ codigo: '240', descricao: 'ADIANTAMENTO', ref: 0, valor: 1345.24 }],
                    descontos: [{ codigo: '877', descricao: 'PROV.ECONSIG', ref: 50, valor: 470.83 }],
                    basesMap: { J62: 874.41 },
                    totaisInformados: { totalProventos: 1345.24, totalDescontos: 470.83, liquido: 874.41 }
                },
                // 2) Férias 15/10 a 13/11 (17 dias trabalhados em nov >= 15 -> OK)
                {
                    filial: 'F5',
                    matricula: '000054',
                    nome: 'FERIAS 17 DIAS TRAB',
                    dataAdmissao: '15/09/2025',
                    catFunc: 'M',
                    salario: 1769.57,
                    hrsMensais: 220,
                    percAdto: 50,
                    sitFolha: 'FERIAS',
                    sitPeriodo: '15/10/2026 A 13/11/2026',
                    proventos: [{ codigo: '240', descricao: 'ADIANTAMENTO', ref: 0, valor: 501.38 }],
                    descontos: [],
                    basesMap: { J62: 501.38 },
                    totaisInformados: { totalProventos: 501.38, totalDescontos: 0, liquido: 501.38 }
                },
                // 3) Admissão tardia 20/11/2026 (11 dias no mês < 15 -> ALERTA)
                {
                    filial: 'F5',
                    matricula: '002395',
                    nome: 'ADMISSAO TARDIA',
                    dataAdmissao: '20/11/2026',
                    catFunc: 'M',
                    salario: 2000.00,
                    hrsMensais: 220,
                    percAdto: 50,
                    sitFolha: 'NORMAL',
                    sitPeriodo: '',
                    proventos: [{ codigo: '240', descricao: 'ADIANTAMENTO', ref: 0, valor: 366.67 }],
                    descontos: [],
                    basesMap: { J62: 366.67 },
                    totaisInformados: { totalProventos: 366.67, totalDescontos: 0, liquido: 366.67 }
                },
                // 4) Afastado o mês inteiro (0 dias < 15 -> ALERTA)
                {
                    filial: 'F5',
                    matricula: '002194',
                    nome: 'AFASTADA INTEGRAL',
                    dataAdmissao: '17/06/2024',
                    catFunc: 'M',
                    salario: 3967.92,
                    hrsMensais: 220,
                    percAdto: 50,
                    sitFolha: 'AFASTADO',
                    sitPeriodo: '26/10/2026 A 22/02/2027',
                    proventos: [{ codigo: '240', descricao: 'ADIANTAMENTO', ref: 0, valor: 1983.96 }],
                    descontos: [],
                    basesMap: { J62: 1983.96 },
                    totaisInformados: { totalProventos: 1983.96, totalDescontos: 0, liquido: 1983.96 }
                }
            ],
            totalEmpresa: { totalProventos: 4197.25, totalDescontos: 470.83, liquido: 3726.42 }
        };

        const res = auditarGper106Adiantamento(dadosAdto);
        assert.equal(res.kpis.totalColaboradores, 4);
        assert.equal(res.kpis.comErros, 0);
        assert.equal(res.batimentoEmpresa.ok, true);

        const integral = res.colaboradores.find(c => c.matricula === '000065');
        assert.equal(integral.statusGeral, 'ok');

        const ferias17 = res.colaboradores.find(c => c.matricula === '000054');
        assert.equal(ferias17.statusGeral, 'ok');

        const admTardia = res.colaboradores.find(c => c.matricula === '002395');
        assert.equal(admTardia.statusGeral, 'alerta');
        assert.ok(admTardia.checks.some(ck => ck.status === 'alerta' && ck.mensagem.includes('menos de 15 dias')));

        const afastada = res.colaboradores.find(c => c.matricula === '002194');
        assert.equal(afastada.statusGeral, 'alerta');
        assert.ok(afastada.checks.some(ck => ck.status === 'alerta' && ck.mensagem.includes('menos de 15 dias')));
    });

    it('faz parse de adiantamento sem descontos mantendo 240 ADIANTAMENTO como provento', () => {
        const textoPdf = [
            'SIGA/GPER106/v.12 Adiantamento - Periodo : 01/11/2026 A 30/11/2026 - Analítico - Nome Dt.Ref: 11/11/2026',
            'Grupo de Empresa: EMPRESA FICTICIA / Filial: MATRIZ',
            'Periodo:202611 Pagamento:01 Dt.Período:01/11/2026-30/11/2026 Dt.Pagto:13/11/2026',
            'Filial 01 Nome PESSOA FICTICIA CINCO Matricula 900005',
            'Data Admis. 07/04/2017 Cat. Func. M Sal.: 2.273,98',
            'Perc.Adto.: 050',
            'Sit. Folha NORMAL',
            '240 ADIANTAMENTO 0,00 1.136,99 | J62 LIQ.ADIANTAMEN 1.136,99',
            'Totais Funcionário 01900005',
            '0,00 1.136,99 0,00 0,00 LIQUIDO: 1.136,99',
            'Total Empresa:',
            '0,00 1.136,99 0,00 0,00 LIQUIDO: 1.136,99'
        ].join('\n');

        const parsed = parseGper106(textoPdf);
        const res = auditarGper106Adiantamento(parsed);
        assert.equal(res.kpis.totalColaboradores, 1);
        assert.equal(res.kpis.comErros, 0);
        assert.equal(res.colaboradores[0].totalProventos, 1136.99);
        assert.equal(res.colaboradores[0].totalDescontos, 0);
        assert.equal(res.colaboradores[0].liquido, 1136.99);
    });
});

describe('Conferência TOTVS — Auditor 1ª Parcela 13º (SIGA/GPER106)', () => {
    it('audita 1ª parcela integral (6,00), admissão no ano (4,50), médias GPER080 e FGTS D31/D32', () => {
        const texto1p = [
            'SIGA/GPER106/v.12 1a. Parcela do 13o. Salário - Periodo : 01/11/2026 A 30/11/2026 - Analítico - Nome Dt.Ref: 16/11/2026',
            'Grupo de Empresa: EMPRESA FICTICIA / Filial: MATRIZ',
            'Periodo:202611 Pagamento:01 Dt.Período:01/11/2026-30/11/2026 Dt.Pagto:23/11/2026',
            'Filial 01 Nome PESSOA FICTICIA SEIS Matricula 900006',
            'Funcao 0168 Descricao VENDEDOR III',
            'Data Admis. 04/10/2018 Cat. Func. M Sal.: 2.691,31',
            'Perc.Adto.: 050',
            'Sit. Folha NORMAL',
            '263 1A P.13 SALA 6,00 1.345,66 | D31 BASE FGTS 13 S 4.763,11',
            '266 MED.1A.P.13 6,00 3.252,62 | D32 FGTS 13 SALARI 381,04',
            '268 MED.1A.P.13 6,00 164,83 | J65 LIQ.1A PARC.13 4.763,11',
            'Totais Funcionário 01900006',
            '18,00 4.763,11 0,00 0,00 LIQUIDO: 4.763,11',
            'Filial 01 Nome PESSOA FICTICIA SETE Matricula 900007',
            'Funcao 111 Descricao GERENTE FINANCEIRO',
            'Data Admis. 10/04/2026 Cat. Func. M Sal.: 4.000,00',
            'Perc.Adto.: 050',
            'Sit. Folha NORMAL',
            '263 1A P.13 SALA 4,50 1.500,00 | D31 BASE FGTS 13 S 1.500,00',
            'D32 FGTS 13 SALARI 120,00',
            'J65 LIQ.1A PARC.13 1.500,00',
            'Totais Funcionário 01900007',
            '4,50 1.500,00 0,00 0,00 LIQUIDO: 1.500,00',
            'Total Empresa:',
            '22,50 6.263,11 0,00 0,00 LIQUIDO: 6.263,11'
        ].join('\n');

        const parsed = parseGper106(texto1p);
        const dadosMedias = {
            porMatricula: {
                '900006': {
                    matricula: '900006',
                    totais: { outrosPgto: 6505.23, hExtPgto: 329.66, mediaPgtoGeral: 6834.89 }
                }
            },
            colaboradores: []
        };

        const res = auditarGper106PrimeiraParcela(parsed, dadosMedias);
        assert.equal(res.kpis.totalColaboradores, 2);
        assert.equal(res.kpis.aprovados, 2);
        assert.equal(res.kpis.comErros, 0);
        assert.equal(res.batimentoEmpresa.ok, true);

        const colab2 = res.colaboradores.find(c => c.matricula === '900006');
        assert.equal(colab2.statusGeral, 'ok');
        assert.equal(colab2.avosCalculados, 12);
        assert.equal(colab2.avosFolha, 6);
        assert.equal(colab2.fgts, 381.04);

        const colab3 = res.colaboradores.find(c => c.matricula === '900007');
        assert.equal(colab3.statusGeral, 'ok');
        assert.equal(colab3.avosCalculados, 9);
        assert.equal(colab3.avosFolha, 4.5);
    });

    it('emite alerta quando há desconto na 1ª parcela do 13º', () => {
        const dados = {
            meta: { dtRef: '16/11/2026' },
            colaboradores: [
                {
                    filial: '01',
                    matricula: '000999',
                    nome: 'COLABORADOR TESTE',
                    dataAdmissao: '01/01/2020',
                    catFunc: 'M',
                    sitFolha: 'NORMAL',
                    salario: 2400,
                    percAdto: 50,
                    proventos: [{ codigo: '263', descricao: '1A P.13 SALA', ref: 6, valor: 1200 }],
                    descontos: [{ codigo: '706', descricao: 'INSS 13 SAL', ref: 0, valor: 90 }],
                    basesMap: { D31: 1200, D32: 96, J65: 1110 },
                    totaisInformados: { totalProventos: 1200, totalDescontos: 90, liquido: 1110 }
                }
            ],
            totalEmpresa: { totalProventos: 1200, totalDescontos: 90, liquido: 1110 }
        };

        const res = auditarGper106PrimeiraParcela(dados);
        assert.equal(res.kpis.comErros, 0);
        assert.equal(res.kpis.comAlertas, 1);
        assert.ok(res.colaboradores[0].checks.some(ck => ck.id === 'sem_inss_irrf_1p' && ck.status === 'alerta'));
    });
});

describe('Conferência TOTVS — Hora extra e DSR sobre variáveis (folha mensal)', () => {
    const verba = (codigo, descricao, ref, valor) => ({ codigo, descricao, ref, valor });
    const auditar = (proventos, extra = {}, config = {}, meta = { competencia: '202612' }) => auditarGper106Mensal({
        meta,
        colaboradores: [{
            filial: '01', matricula: '900001', nome: 'COLABORADOR FICTICIO', situacao: 'NORMAL',
            salario: 2200, hrsMensais: 210, percAdto: 0, depIR: 0,
            proventos: [verba('001', 'SALARIO', 30, 2200), ...proventos],
            descontos: [], basesMap: {}, ...extra
        }]
    }, config);
    const COM = verba('050', 'COMISSOES', 0, 1260);
    const DSR_COM = (v) => verba('054', 'DSR COMISSAO', 35, v);
    const HE = (v, desc = 'H.EXTRA 55%') => verba('181', desc, 4, v);
    const DSR_HE = (v) => verba('209', 'DSR HORA EXT', 1.03, v);
    const check = (res, prefixo) => res.colaboradores[0].checks.find(c => c.regra.startsWith(prefixo));

    it('aceita pago igual ou a mais', () => {
        const res = auditar([COM, DSR_COM(242.31), HE(102.15), DSR_HE(19.64)]);
        assert.equal(check(res, 'Hora Extra').status, 'ok');
        assert.equal(check(res, 'DSR sobre Comissão').status, 'ok');
        assert.equal(check(res, 'DSR sobre Hora Extra').status, 'ok');
        assert.deepEqual(res.repousoDsr, { repousos: 5, diasUteis: 26, origem: 'calendário' });
    });

    it('acusa DSR pago como 1/6 quando o calendário pede mais', () => {
        const res = auditar([COM, DSR_COM(210), HE(102.15), DSR_HE(17.03)]);
        assert.equal(check(res, 'DSR sobre Comissão').status, 'erro');
        assert.equal(check(res, 'DSR sobre Comissão').esperado, 242.31);
        assert.equal(check(res, 'DSR sobre Hora Extra').status, 'erro');
        assert.equal(check(res, 'DSR sobre Hora Extra').esperado, 19.64);
    });

    it('acusa variável sem a verba de DSR', () => {
        const res = auditar([COM]);
        assert.equal(check(res, 'DSR sobre Comissão').status, 'erro');
        assert.equal(check(res, 'DSR sobre Comissão').encontrado, 0);
    });

    it('hora extra: erro só abaixo do piso legal', () => {
        assert.equal(check(auditar([COM, HE(80)]), 'Hora Extra').status, 'ok');
        const baixo = check(auditar([COM, HE(70)]), 'Hora Extra');
        assert.equal(baixo.status, 'erro');
        assert.equal(baixo.esperado, 77.91);
        assert.match(baixo.mensagem, /102\.15/);
    });

    it('hora extra sem percentual ou sem horas mensais vira alerta', () => {
        assert.equal(check(auditar([HE(70, 'H.EXTRA')]), 'Hora Extra').status, 'alerta');
        assert.equal(check(auditar([HE(70)], { hrsMensais: 0 }), 'Hora Extra').status, 'alerta');
    });

    it('sem competência e sem campo, alerta em vez de supor o calendário', () => {
        const res = auditar([COM, DSR_COM(210)], {}, {}, {});
        assert.equal(check(res, 'DSR sobre Comissão').status, 'alerta');
        assert.equal(res.repousoDsr, null);
    });

    it('campo de repousos substitui o calendário e é recusado quando passa do mês', () => {
        const res = auditar([COM, DSR_COM(242.31)], {}, { diasRepouso: 7 });
        assert.equal(check(res, 'DSR sobre Comissão').esperado, 367.5);
        assert.equal(res.repousoDsr.origem, 'informado');
        assert.equal(auditar([COM, DSR_COM(210)], {}, { diasRepouso: 31 }).repousoDsr, null);
    });

    it('horista: parte fixa usa o salário-hora do cadastro', () => {
        const res = auditar([HE(62)], { salario: 10, hrsMensais: 100 });
        assert.equal(check(res, 'Hora Extra').esperado, 62);
    });

    it('não confunde média de hora extra nem DSR com a verba principal', () => {
        const res = auditar([verba('421', 'MED.HORA EXT', 30, 100)]);
        assert.equal(check(res, 'Hora Extra'), undefined);
        assert.equal(check(res, 'DSR sobre Hora Extra'), undefined);
    });

    it('reconhece abreviações de hora extra e DSR sem o código padrão', () => {
        for (const [he, dsr] of [['HORAS EXTRAS 55%', 'DSR HORAS EXT'], ['H.EXT 55%', 'D.S.R. H.EXTRA'], ['HRS EXTRAS 55%', 'DSR HE'], ['HR EXTRA 55%', 'DSR SOBRE H.EXT']]) {
            const res = auditar([verba('900', he, 4, 102.15), verba('901', dsr, 0, 19.64)]);
            assert.equal(check(res, 'DSR sobre Hora Extra').status, 'ok', dsr);
        }
        const res = auditar([COM, verba('902', 'D.S.R. COMISSAO', 0, 242.31)]);
        assert.equal(check(res, 'DSR sobre Comissão').status, 'ok');
    });

    it('DSR com descrição não reconhecida vira alerta, não erro', () => {
        const res = auditar([COM, verba('903', 'DSR S/VARIAVEIS', 0, 242.31)]);
        assert.equal(check(res, 'DSR sobre Comissão').status, 'alerta');
    });

    it('não soma desconto como comissão', () => {
        const res = auditar([COM, DSR_COM(242.31)], { descontos: [verba('950', 'COMISSAO ADIANT', 0, 500)] });
        assert.equal(check(res, 'DSR sobre Comissão').status, 'ok');
    });

    it('sem verba de salário, hora extra abaixo do piso vira alerta', () => {
        const res = auditar([COM, HE(50)], { proventos: [COM, HE(50)] });
        assert.equal(check(res, 'Hora Extra').status, 'alerta');
    });
});
