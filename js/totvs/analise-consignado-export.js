// js/totvs/analise-consignado-export.js
/**
 * Módulo de exportação (Excel .xlsx e PDF limpo via pdfMake)
 * para Análise de Consignado de Folha (TOTVS / Protheus).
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

    function exportarExcelConsignado(resultado) {
        if (typeof XLSX === 'undefined') {
            throw new Error('Biblioteca SheetJS (XLSX) ainda não carregada.');
        }

        const wb = XLSX.utils.book_new();
        const meta = resultado.meta || {};
        const conf = resultado.conferenciaTotalEmpresa || {};

        // Aba 1: Resumo e Conferência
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
                r.codigo,
                r.descricao,
                r.quantidadeColaboradores,
                r.totalCalculado,
                r.totalEmpresaPdf != null ? r.totalEmpresaPdf : '-',
                r.diferenca != null ? r.diferenca : '-'
            ]),
            [
                'TOTAL',
                '',
                resultado.colaboradores.length,
                resultado.totalGeral,
                conf.encontrado ? conf.totalEmpresaPdf : '-',
                conf.encontrado ? conf.diferenca : '-'
            ]
        ];
        const wsResumo = XLSX.utils.aoa_to_sheet(resumoAoA);
        aplicarFormatacaoPlanilha(wsResumo, resumoAoA, [3, 4, 5], { ignorarLinhasUnicas: true });
        XLSX.utils.book_append_sheet(wb, wsResumo, 'Resumo e Conferencia');

        // Aba 2: Por Colaborador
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
        XLSX.utils.book_append_sheet(wb, wsColab, 'Por Colaborador');

        // Aba 3: Lançamentos Detalhados
        const lancAoA = [
            ['Filial', 'Matrícula', 'Nome', 'Centro de Custo', 'Código Rubrica', 'Descrição Rubrica', 'Valor (R$)']
        ];
        for (const c of resultado.colaboradores) {
            for (const d of c.descontos) {
                lancAoA.push([
                    c.filial,
                    c.matricula,
                    c.nome,
                    c.centroCustoCodigo ? `${c.centroCustoCodigo} - ${c.centroCustoDescricao}` : '',
                    d.codigo,
                    d.descricao,
                    d.valor
                ]);
            }
        }
        lancAoA.push(['', '', '', '', '', 'TOTAL GERAL', resultado.totalGeral]);
        const wsLanc = XLSX.utils.aoa_to_sheet(lancAoA);
        aplicarFormatacaoPlanilha(wsLanc, lancAoA, [6]);
        XLSX.utils.book_append_sheet(wb, wsLanc, 'Lancamentos Detalhados');

        const sufixo = meta.dataEmissao ? meta.dataEmissao.replace(/\//g, '-') : 'folha';
        XLSX.writeFile(wb, `analise-consignado-${sufixo}.xlsx`);
    }

    function criarLinhaDivisoria() {
        return {
            canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.5, lineColor: '#cbd5e1' }],
            margin: [0, 4, 0, 10]
        };
    }

    function exportarPdfConsignado(resultado) {
        const pdfMakeObj = root.pdfMake || (typeof pdfMake !== 'undefined' ? pdfMake : null);
        if (!pdfMakeObj || typeof pdfMakeObj.createPdf !== 'function') {
            throw new Error('Biblioteca pdfMake ainda não carregada. Tente novamente em instantes.');
        }

        const meta = resultado.meta || {};
        const conf = resultado.conferenciaTotalEmpresa || {};

        const content = [
            { text: 'Análise de Consignado de Folha (TOTVS / Protheus)', style: 'titulo' },
            {
                text: `Filial: ${meta.filial || '-'}   |   Emissão: ${meta.dataEmissao || '-'}   |   Colaboradores analisados: ${meta.totalColaboradoresAnalisados || 0}   |   Com consignado: ${resultado.colaboradores.length}`,
                style: 'subtitulo'
            },
            criarLinhaDivisoria(),

            { text: '1. Resumo Consolidado', style: 'secao' },
            {
                table: {
                    headerRows: 1,
                    widths: ['*', 'auto'],
                    body: [
                        [{ text: 'Indicador', style: 'th' }, { text: 'Valor (R$)', style: 'thRight' }],
                        ['Soma dos Colaboradores (eConsignado)', { text: formatarMoeda(resultado.totalGeral), alignment: 'right', bold: true }],
                        ['Total Empresa PDF (Descontos)', { text: conf.encontrado ? formatarMoeda(conf.totalEmpresaPdf) : 'Não encontrado', alignment: 'right' }],
                        ['Diferença (Colaboradores - Total Empresa)', { text: conf.encontrado ? formatarMoeda(conf.diferenca) : '-', alignment: 'right' }]
                    ]
                },
                layout: 'lightHorizontalLines',
                margin: [0, 0, 0, 14]
            },

            { text: '2. Resumo por Rubrica', style: 'secao' },
            {
                table: {
                    headerRows: 1,
                    widths: ['auto', '*', 'auto', 'auto', 'auto', 'auto'],
                    body: [
                        [
                            { text: 'Cód.', style: 'th' },
                            { text: 'Descrição', style: 'th' },
                            { text: 'Colab.', style: 'thRight' },
                            { text: 'Soma Colab.', style: 'thRight' },
                            { text: 'Total Emp.', style: 'thRight' },
                            { text: 'Dif.', style: 'thRight' }
                        ],
                        ...resultado.resumoRubricas.map((r) => [
                            r.codigo,
                            r.descricao,
                            { text: String(r.quantidadeColaboradores), alignment: 'right' },
                            { text: formatarMoeda(r.totalCalculado), alignment: 'right' },
                            { text: r.totalEmpresaPdf != null ? formatarMoeda(r.totalEmpresaPdf) : '-', alignment: 'right' },
                            { text: r.diferenca != null ? formatarMoeda(r.diferenca) : '-', alignment: 'right' }
                        ]),
                        [
                            { text: 'TOTAL', bold: true },
                            '',
                            { text: String(resultado.colaboradores.length), alignment: 'right', bold: true },
                            { text: formatarMoeda(resultado.totalGeral), alignment: 'right', bold: true },
                            { text: conf.encontrado ? formatarMoeda(conf.totalEmpresaPdf) : '-', alignment: 'right', bold: true },
                            { text: conf.encontrado ? formatarMoeda(conf.diferenca) : '-', alignment: 'right', bold: true }
                        ]
                    ]
                },
                layout: 'lightHorizontalLines',
                margin: [0, 0, 0, 14]
            },

            { text: '3. Detalhamento por Colaborador', style: 'secao' },
            {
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
            }
        ];

        const docDefinition = {
            pageSize: 'A4',
            pageMargins: [32, 32, 32, 32],
            defaultStyle: {
                fontSize: 9,
                color: '#1e293b'
            },
            styles: {
                titulo: { fontSize: 14, bold: true, color: '#0f172a', margin: [0, 0, 0, 4] },
                subtitulo: { fontSize: 8.5, color: '#475569', margin: [0, 0, 0, 6] },
                secao: { fontSize: 11, bold: true, color: '#0f172a', margin: [0, 4, 0, 6] },
                th: { bold: true, color: '#334155', fillColor: '#f8fafc' },
                thRight: { bold: true, color: '#334155', fillColor: '#f8fafc', alignment: 'right' }
            },
            content
        };

        const sufixo = meta.dataEmissao ? meta.dataEmissao.replace(/\//g, '-') : 'folha';
        pdfMakeObj.createPdf(docDefinition).download(`analise-consignado-${sufixo}.pdf`);
    }

    root.TotvsConsignadoExport = {
        exportarExcelConsignado,
        exportarPdfConsignado
    };
}(typeof globalThis !== 'undefined' ? globalThis : this));
