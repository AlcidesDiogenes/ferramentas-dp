// js/totvs/analise-consignado-export.js
/**
 * Módulo de exportação (Excel .xlsx e PDF limpo via pdfMake)
 * para Análise de Consignado de Folha + Cruzamento FGTS Digital e RE do FGTS.
 */
(function (root) {
    'use strict';

    function formatarMoeda(valor) {
        return Number(valor || 0).toLocaleString('pt-BR', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function aplicarFormatacaoPlanilha(ws, aoa, colunasNumericas, opcoes = {}) {
        if (!ws || !Array.isArray(aoa) || aoa.length === 0) return;

        const maxCols = aoa.reduce((max, row) => Math.max(max, row.length), 0);
        const colWidths = [];
        const larguraMinimaNumerica = opcoes.larguraMinimaNumerica || 16;

        for (let c = 0; c < maxCols; c++) {
            const isNumCol = Array.isArray(colunasNumericas) && colunasNumericas.includes(c);
            let maxLen = isNumCol ? larguraMinimaNumerica : 12;

            for (let r = 0; r < aoa.length; r++) {
                const row = aoa[r];
                if (opcoes.ignorarLinhasUnicas && row.length <= 1) continue;
                const val = row[c];
                if (val === undefined || val === null || val === '') continue;
                const str = typeof val === 'number' ? formatarMoeda(val) : String(val);
                const tamanho = str.length + 4;
                if (tamanho > maxLen) {
                    maxLen = Math.min(tamanho, 55);
                }
            }
            colWidths.push({ wch: maxLen });
        }
        ws['!cols'] = colWidths;

        if (typeof XLSX !== 'undefined' && XLSX.utils) {
            const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
            for (let r = range.s.r; r <= range.e.r; r++) {
                for (let c = range.s.c; c <= range.e.c; c++) {
                    if (colunasNumericas && !colunasNumericas.includes(c)) continue;
                    const addr = XLSX.utils.encode_cell({ r, c });
                    const cell = ws[addr];
                    if (cell && cell.t === 'n') {
                        cell.z = '#,##0.00';
                    }
                }
            }
        }
    }

    function normalizarEstado(entrada) {
        if (!entrada) return { folha: null, fgtsConsignado: null, fgtsDigital: null, reFgts: null, cruzamentos: {} };
        if (entrada.colaboradores && !entrada.folha) {
            return { folha: entrada, fgtsConsignado: null, fgtsDigital: null, reFgts: null, cruzamentos: {} };
        }
        return {
            folha: entrada.folha || null,
            fgtsConsignado: entrada.fgtsConsignado || null,
            fgtsDigital: entrada.fgtsDigital || null,
            reFgts: entrada.reFgts || null,
            cruzamentos: entrada.cruzamentos || {}
        };
    }

    function exportarExcelConsignado(entrada) {
        if (typeof XLSX === 'undefined') {
            throw new Error('Biblioteca SheetJS (XLSX) ainda não carregada.');
        }

        const estado = normalizarEstado(entrada);
        const wb = XLSX.utils.book_new();
        const cruz = estado.cruzamentos || {};

        if (cruz.consignadoFolhaVsGuia) {
            const cc = cruz.consignadoFolhaVsGuia;
            const aoa = [
                ['CRUZAMENTO CONSIGNADO: FOLHA ANALÍTICA x FGTS DIGITAL'],
                ['Total Folha (R$)', cc.totalFolha, 'Total Guia FGTS Digital (R$)', cc.totalGuia, 'Diferença (R$)', cc.diferencaTotal],
                [],
                ['Colaborador', 'CPF', 'Matrícula Folha', 'Folha (R$)', 'Guia FGTS Digital (R$)', 'Diferença (R$)', 'Status'],
                ...cc.comparacoes.map((item) => [
                    item.nome,
                    item.cpf || '-',
                    item.matriculaFolha || '-',
                    item.folha,
                    item.guia,
                    item.diferenca,
                    item.status
                ])
            ];
            const ws = XLSX.utils.aoa_to_sheet(aoa);
            aplicarFormatacaoPlanilha(ws, aoa, [3, 4, 5], { ignorarLinhasUnicas: true });
            XLSX.utils.book_append_sheet(wb, ws, 'Cruzamento Consignado');
        }

        if (cruz.reVsFgtsDigital) {
            const rf = cruz.reVsFgtsDigital;
            const aoa = [
                ['CRUZAMENTO FGTS: RE DO FGTS x FGTS DIGITAL'],
                ['RE Total FGTS', rf.reTotalFgts, 'Desligados RE', rf.desligadosFgts, 'RE sem Desligados', rf.reSemDesligadosFgts],
                ['FGTS Digital (Guia)', rf.fgtsDigitalFgts, 'Faltantes na Guia', rf.faltantesFgts, 'Dif. Arredondamento', rf.difArredondamento],
                [],
                ['FALTANTES NO FGTS DIGITAL'],
                ['Filial', 'CNPJ', 'Colaborador', 'CPF', 'Base (R$)', 'FGTS (R$)'],
                ...rf.faltantesNoFgtsDigital.map((f) => [f.filial, f.cnpj, f.nome, f.cpf, f.base, f.fgts]),
                [],
                ['CONCILIAÇÃO POR ESTABELECIMENTO'],
                ['Filial', 'CNPJ', 'Ativos RE', 'Desligados', 'Faltantes', 'Base Conciliada (R$)', 'FGTS RE Ajustado (R$)', 'FGTS Digital (R$)', 'Dif. Arredondamento (R$)'],
                ...rf.porEstabelecimento.map((e) => [
                    e.filial, e.cnpj, e.qtdAtivosRe, e.qtdDesligadosRe, e.qtdFaltantes,
                    e.baseReAjustada, e.fgtsReAjustado, e.fgtsDigital, e.difArredondamento
                ])
            ];
            const ws = XLSX.utils.aoa_to_sheet(aoa);
            aplicarFormatacaoPlanilha(ws, aoa, [4, 5, 6, 7, 8], { ignorarLinhasUnicas: true });
            XLSX.utils.book_append_sheet(wb, ws, 'Cruzamento FGTS');
        }

        if (estado.reFgts) {
            const re = estado.reFgts;
            const aoa = [
                ['RE DO FGTS — DESLIGADOS E RESUMO'],
                ['Total Geral FGTS', re.totalFgts, 'FGTS Desligados', re.desligadosFgts, 'Total sem Desligados', re.semDesligadosFgts],
                [],
                ['TRABALHADORES DESLIGADOS'],
                ['Filial', 'Colaborador', 'CPF', 'Dt. Deslig.', 'Base Total (R$)', 'FGTS Mensal (R$)', 'FGTS 13º (R$)', 'Total FGTS (R$)'],
                ...re.desligados.map((d) => [
                    d.filial, d.nome, d.cpf, d.dtDeslig, d.totalBase,
                    d.fgtsMensalCentavos / 100, d.fgts13Centavos / 100, d.totalFgts
                ])
            ];
            const ws = XLSX.utils.aoa_to_sheet(aoa);
            aplicarFormatacaoPlanilha(ws, aoa, [4, 5, 6, 7], { ignorarLinhasUnicas: true });
            XLSX.utils.book_append_sheet(wb, ws, 'RE FGTS Desligados');
        }

        if (estado.folha) {
            const resultado = estado.folha;
            const meta = resultado.meta || {};
            const conf = resultado.conferenciaTotalEmpresa || {};

            const resumoAoA = [
                ['ANÁLISE DE CONSIGNADO DE FOLHA (TOTVS / PROTHEUS)'],
                ['Filial', meta.filial || '-', 'Emissão', meta.dataEmissao || '-'],
                ['Colaboradores analisados', meta.totalColaboradoresAnalisados || 0, 'Com consignado', resultado.colaboradores.length],
                [],
                ['CONFERÊNCIA GERAL', 'Valor (R$)'],
                ['Soma dos Colaboradores (eConsignado)', resultado.totalGeral],
                ['Total Empresa PDF (Descontos)', conf.encontrado ? conf.totalEmpresaPdf : 'Não encontrado'],
                ['Diferença', conf.encontrado ? conf.diferenca : '-'],
                [],
                ['RESUMO POR RUBRICA'],
                ['Código', 'Descrição', 'Colaboradores', 'Soma Colaboradores (R$)', 'Total Empresa PDF (R$)', 'Diferença (R$)'],
                ...resultado.resumoRubricas.map((r) => [
                    r.codigo, r.descricao, r.quantidadeColaboradores, r.totalCalculado,
                    r.totalEmpresaPdf != null ? r.totalEmpresaPdf : '-',
                    r.diferenca != null ? r.diferenca : '-'
                ])
            ];
            const wsResumo = XLSX.utils.aoa_to_sheet(resumoAoA);
            aplicarFormatacaoPlanilha(wsResumo, resumoAoA, [3, 4, 5], { ignorarLinhasUnicas: true });
            XLSX.utils.book_append_sheet(wb, wsResumo, 'Folha Resumo');

            const colabAoA = [
                ['Filial', 'Matrícula', 'Nome', 'Centro de Custo', 'Rubricas Descontadas', 'Total Consignado (R$)'],
                ...resultado.colaboradores.map((c) => [
                    c.filial,
                    c.matricula,
                    c.nome,
                    c.centroCustoCodigo ? `${c.centroCustoCodigo} - ${c.centroCustoDescricao}` : '',
                    c.descontos.map((d) => `${d.codigo} ${d.descricao}: R$ ${formatarMoeda(d.valor)}`).join(' | '),
                    c.total
                ]),
                ['', '', '', '', 'TOTAL GERAL', resultado.totalGeral]
            ];
            const wsColab = XLSX.utils.aoa_to_sheet(colabAoA);
            aplicarFormatacaoPlanilha(wsColab, colabAoA, [5]);
            XLSX.utils.book_append_sheet(wb, wsColab, 'Folha Colaboradores');
        }

        if (estado.fgtsConsignado) {
            const fc = estado.fgtsConsignado;
            const aoa = [
                ['FGTS DIGITAL — CONSIGNADO'],
                ['Colaborador', 'CPF', 'Matrícula eSocial', 'Contratos', 'Valor Consignado (R$)'],
                ...fc.trabalhadores.map((t) => [t.nome, t.cpf, t.matricula, t.qtdContratos, t.total]),
                ['', '', '', 'TOTAL', fc.total]
            ];
            const ws = XLSX.utils.aoa_to_sheet(aoa);
            aplicarFormatacaoPlanilha(ws, aoa, [4]);
            XLSX.utils.book_append_sheet(wb, ws, 'FGTS Digital Consignado');
        }

        if (wb.SheetNames.length === 0) {
            throw new Error('Nenhum relatório carregado para exportar.');
        }

        XLSX.writeFile(wb, 'analise-consignado-fgts.xlsx');
    }

    function criarLinhaDivisoria() {
        return {
            canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.5, lineColor: '#cbd5e1' }],
            margin: [0, 4, 0, 10]
        };
    }

    function exportarPdfConsignado(entrada) {
        const pdfMakeObj = root.pdfMake || (typeof pdfMake !== 'undefined' ? pdfMake : null);
        if (!pdfMakeObj || typeof pdfMakeObj.createPdf !== 'function') {
            throw new Error('Biblioteca pdfMake ainda não carregada. Tente novamente em instantes.');
        }

        const estado = normalizarEstado(entrada);
        const cruz = estado.cruzamentos || {};
        const content = [
            { text: 'Análise de Consignado de Folha & Cruzamento FGTS', style: 'titulo' },
            { text: 'Relatório consolidado gerado pelo Ferramentas DP', style: 'subtitulo' },
            criarLinhaDivisoria()
        ];

        if (cruz.consignadoFolhaVsGuia) {
            const cc = cruz.consignadoFolhaVsGuia;
            content.push({ text: 'Cruzamento Consignado (Folha Analítica × FGTS Digital)', style: 'secao' });
            content.push({
                table: {
                    headerRows: 1,
                    widths: ['*', 'auto', 'auto', 'auto', 'auto'],
                    body: [
                        [
                            { text: 'Colaborador', style: 'th' },
                            { text: 'Folha (R$)', style: 'thRight' },
                            { text: 'Guia (R$)', style: 'thRight' },
                            { text: 'Dif. (R$)', style: 'thRight' },
                            { text: 'Status', style: 'th' }
                        ],
                        ...cc.comparacoes.map((c) => [
                            c.nome,
                            { text: formatarMoeda(c.folha), alignment: 'right' },
                            { text: formatarMoeda(c.guia), alignment: 'right' },
                            { text: formatarMoeda(c.diferenca), alignment: 'right' },
                            c.status
                        ])
                    ]
                },
                layout: 'lightHorizontalLines',
                margin: [0, 0, 0, 14]
            });
        }

        if (cruz.reVsFgtsDigital) {
            const rf = cruz.reVsFgtsDigital;
            content.push({ text: 'Cruzamento FGTS (RE do FGTS × FGTS Digital)', style: 'secao' });
            content.push({
                table: {
                    headerRows: 1,
                    widths: ['*', 'auto'],
                    body: [
                        [{ text: 'Indicador', style: 'th' }, { text: 'Valor (R$)', style: 'thRight' }],
                        ['RE Total Geral FGTS', { text: formatarMoeda(rf.reTotalFgts), alignment: 'right' }],
                        [`(-) Desligados (${rf.desligadosQtd})`, { text: formatarMoeda(rf.desligadosFgts), alignment: 'right' }],
                        ['(=) RE sem Desligados', { text: formatarMoeda(rf.reSemDesligadosFgts), alignment: 'right', bold: true }],
                        ['FGTS Digital (Guia)', { text: formatarMoeda(rf.fgtsDigitalFgts), alignment: 'right', bold: true }],
                        [`Faltantes no FGTS Digital (${rf.faltantesNoFgtsDigital.length})`, { text: formatarMoeda(rf.faltantesFgts), alignment: 'right' }],
                        ['Diferença Residual (Arredondamento)', { text: formatarMoeda(rf.difArredondamento), alignment: 'right' }]
                    ]
                },
                layout: 'lightHorizontalLines',
                margin: [0, 0, 0, 14]
            });
        }

        if (estado.reFgts && estado.reFgts.desligados.length > 0) {
            content.push({ text: 'RE do FGTS — Trabalhadores Desligados', style: 'secao' });
            content.push({
                table: {
                    headerRows: 1,
                    widths: ['auto', '*', 'auto', 'auto', 'auto'],
                    body: [
                        [
                            { text: 'Filial', style: 'th' },
                            { text: 'Colaborador', style: 'th' },
                            { text: 'Dt. Deslig.', style: 'th' },
                            { text: 'Base (R$)', style: 'thRight' },
                            { text: 'FGTS (R$)', style: 'thRight' }
                        ],
                        ...estado.reFgts.desligados.map((d) => [
                            d.filial,
                            d.nome,
                            d.dtDeslig,
                            { text: formatarMoeda(d.totalBase), alignment: 'right' },
                            { text: formatarMoeda(d.totalFgts), alignment: 'right', bold: true }
                        ])
                    ]
                },
                layout: 'lightHorizontalLines',
                margin: [0, 0, 0, 14]
            });
        }

        if (estado.folha) {
            const resultado = estado.folha;
            content.push({ text: 'Folha Analítica — Detalhamento por Colaborador', style: 'secao' });
            content.push({
                table: {
                    headerRows: 1,
                    widths: ['auto', '*', '*', 'auto'],
                    body: [
                        [
                            { text: 'Matrícula', style: 'th' },
                            { text: 'Colaborador', style: 'th' },
                            { text: 'Rubricas', style: 'th' },
                            { text: 'Total (R$)', style: 'thRight' }
                        ],
                        ...resultado.colaboradores.map((c) => [
                            c.matricula,
                            c.nome,
                            c.descontos.map((d) => `${d.codigo} ${d.descricao}: ${formatarMoeda(d.valor)}`).join('\n'),
                            { text: formatarMoeda(c.total), alignment: 'right', bold: true }
                        ]),
                        [
                            { text: 'TOTAL GERAL', colSpan: 3, bold: true },
                            {},
                            {},
                            { text: formatarMoeda(resultado.totalGeral), alignment: 'right', bold: true }
                        ]
                    ]
                },
                layout: 'lightHorizontalLines'
            });
        }

        if (content.length <= 3) {
            throw new Error('Nenhum relatório carregado para exportar.');
        }

        const docDefinition = {
            pageSize: 'A4',
            pageMargins: [32, 32, 32, 32],
            defaultStyle: { fontSize: 9, color: '#1e293b' },
            styles: {
                titulo: { fontSize: 14, bold: true, color: '#0f172a', margin: [0, 0, 0, 4] },
                subtitulo: { fontSize: 8.5, color: '#475569', margin: [0, 0, 0, 6] },
                secao: { fontSize: 11, bold: true, color: '#0f172a', margin: [0, 4, 0, 6] },
                th: { bold: true, color: '#334155', fillColor: '#f8fafc' },
                thRight: { bold: true, color: '#334155', fillColor: '#f8fafc', alignment: 'right' }
            },
            content
        };

        pdfMakeObj.createPdf(docDefinition).download('analise-consignado-fgts.pdf');
    }

    root.TotvsConsignadoExport = {
        exportarExcelConsignado,
        exportarPdfConsignado
    };
}(typeof globalThis !== 'undefined' ? globalThis : this));
