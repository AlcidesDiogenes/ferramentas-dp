// js/totvs/analise-consignado-export.js
/**
 * Módulo de exportação (Excel .xlsx e PDF limpo via pdfMake)
 * para Análise de FGTS e Consignado — Sistema (TOTVS Protheus) × Portal FGTS Digital.
 */
(function (root) {
    'use strict';

    function formatarMoeda(valor) {
        return Number(valor || 0).toLocaleString('pt-BR', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function traduzirStatus(status) {
        const mapa = {
            ok: 'Conferido',
            divergente: 'Divergência de valor',
            so_folha: 'Só no Sistema (Folha)',
            so_guia: 'Só no FGTS Digital (Guia)'
        };
        return mapa[status] || status || '-';
    }

    function adicionarAbaSegura(wb, ws, nomeDesejado) {
        const base = String(nomeDesejado || 'Planilha')
            .replace(/[\\/?*[\]:]/g, ' ')
            .trim()
            .slice(0, 31) || 'Planilha';

        let final = base;
        let idx = 2;
        while (wb.SheetNames.includes(final)) {
            const sufixo = ` ${idx}`;
            final = `${base.slice(0, 31 - sufixo.length)}${sufixo}`;
            idx += 1;
        }
        XLSX.utils.book_append_sheet(wb, ws, final);
        return final;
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
                ['CRUZAMENTO CONSIGNADO: SISTEMA (FOLHA GPER106) x FGTS DIGITAL (GUIA)'],
                ['Sistema Folha (R$)', cc.totalFolha, 'FGTS Digital Guia (R$)', cc.totalGuia, 'Diferença (R$)', cc.diferencaTotal],
                [],
                ['Colaborador', 'CPF', 'Matrícula (Sistema)', 'Folha Sistema (R$)', 'Guia FGTS Digital (R$)', 'Diferença (R$)', 'Status'],
                ...cc.comparacoes.map((item) => [
                    item.nome,
                    item.cpf || '-',
                    item.matriculaFolha || '-',
                    item.folha,
                    item.guia,
                    item.diferenca,
                    traduzirStatus(item.status)
                ])
            ];
            const ws = XLSX.utils.aoa_to_sheet(aoa);
            aplicarFormatacaoPlanilha(ws, aoa, [3, 4, 5], { ignorarLinhasUnicas: true });
            adicionarAbaSegura(wb, ws, 'Cruz. Consig (Sis x Dig)');
        }

        if (cruz.reVsFgtsDigital) {
            const rf = cruz.reVsFgtsDigital;
            const aoa = [
                ['CRUZAMENTO FGTS: SISTEMA (RE PROTHEUS) x FGTS DIGITAL (GUIA)'],
                ['Sistema RE Total FGTS', rf.reTotalFgts, 'Sistema Desligados RE', rf.desligadosFgts, 'Sistema RE sem Desligados', rf.reSemDesligadosFgts],
                ['FGTS Digital (Guia)', rf.fgtsDigitalFgts, 'Ausentes na Guia', rf.faltantesFgts, 'Dif. Residual (Sistema - Guia)', rf.difArredondamento],
                [],
                ['ATIVOS NO SISTEMA (RE) AUSENTES NO FGTS DIGITAL'],
                ['Filial (Sistema)', 'CNPJ', 'Colaborador', 'CPF', 'Base Sistema (R$)', 'FGTS Sistema (R$)'],
                ...rf.faltantesNoFgtsDigital.map((f) => [f.filial, f.cnpj, f.nome, f.cpf, f.base, f.fgts]),
                [],
                ['CONCILIAÇÃO POR ESTABELECIMENTO (SISTEMA RE x FGTS DIGITAL)'],
                ['Filial (Sistema)', 'CNPJ', 'Ativos (RE)', 'Deslig. (RE)', 'Ausentes Guia', 'Só na Guia', 'Base Sistema Ajustada (R$)', 'FGTS Sistema Ajustado (R$)', 'FGTS Digital Guia (R$)', 'Dif. Residual (R$)'],
                ...rf.porEstabelecimento.map((e) => [
                    e.filial, e.cnpj, e.qtdAtivosRe, e.qtdDesligadosRe, e.qtdFaltantes, e.qtdSobras || 0,
                    e.baseReAjustada, e.fgtsReAjustado, e.fgtsDigital, e.difArredondamento
                ])
            ];
            if (Array.isArray(rf.sobrandoNoFgtsDigital) && rf.sobrandoNoFgtsDigital.length > 0) {
                aoa.push(
                    [],
                    ['NO FGTS DIGITAL AUSENTES NOS ATIVOS DO SISTEMA (RE)'],
                    ['Estabelecimento (CNPJ)', 'Colaborador', 'CPF', 'Matrícula eSocial', 'Base FGTS Digital (R$)', 'FGTS Digital (R$)'],
                    ...rf.sobrandoNoFgtsDigital.map((s) => [s.estabelecimento || '-', s.nome, s.cpf, s.matricula || '-', s.base, s.fgts])
                );
            }
            if (Array.isArray(rf.divergentesValor) && rf.divergentesValor.length > 0) {
                aoa.push(
                    [],
                    ['DIVERGÊNCIAS DE BASE OU FGTS ENTRE SISTEMA (RE) E FGTS DIGITAL'],
                    ['Filial (Sistema)', 'Colaborador', 'CPF', 'Base Sistema (R$)', 'Base Guia (R$)', 'FGTS Sistema (R$)', 'FGTS Guia (R$)'],
                    ...rf.divergentesValor.map((d) => [d.filial || '-', d.nome, d.cpf, d.baseRe, d.baseGuia, d.fgtsRe, d.fgtsGuia])
                );
            }
            const ws = XLSX.utils.aoa_to_sheet(aoa);
            aplicarFormatacaoPlanilha(ws, aoa, [4, 5, 6, 7, 8, 9], { ignorarLinhasUnicas: true });
            adicionarAbaSegura(wb, ws, 'Cruz. FGTS (Sis x Dig)');
        }

        if (estado.reFgts) {
            const re = estado.reFgts;
            const aoa = [
                ['SISTEMA (TOTVS PROTHEUS) — CONFERÊNCIA DE FGTS (RE) E DESLIGADOS'],
                ['Sistema (RE) Total FGTS', re.totalFgts, 'Sistema (RE) Desligados', re.desligadosFgts, 'Sistema (RE) sem Desligados', re.semDesligadosFgts],
                [],
                ['TRABALHADORES DESLIGADOS IDENTIFICADOS NO RE'],
                ['Filial', 'Colaborador', 'CPF', 'Dt. Deslig.', 'Base Total (R$)', 'FGTS Mensal (R$)', 'FGTS 13º (R$)', 'Total FGTS (R$)'],
                ...re.desligados.map((d) => [
                    d.filial, d.nome, d.cpf, d.dtDeslig, d.totalBase,
                    d.fgtsMensalCentavos / 100, d.fgts13Centavos / 100, d.totalFgts
                ])
            ];
            const ws = XLSX.utils.aoa_to_sheet(aoa);
            aplicarFormatacaoPlanilha(ws, aoa, [4, 5, 6, 7], { ignorarLinhasUnicas: true });
            adicionarAbaSegura(wb, ws, 'Sistema - RE Desligados');
        }

        if (estado.folha) {
            const resultado = estado.folha;
            const meta = resultado.meta || {};
            const conf = resultado.conferenciaTotalEmpresa || {};

            const resumoAoA = [
                ['SISTEMA (TOTVS PROTHEUS) — FOLHA ANALÍTICA (GPER106): eCONSIGNADO'],
                ['Filial', meta.filial || '-', 'Emissão', meta.dataEmissao || '-'],
                ['Colaboradores analisados', meta.totalColaboradoresAnalisados || 0, 'Com consignado', resultado.colaboradores.length],
                [],
                ['CONFERÊNCIA GERAL', 'Valor (R$)'],
                ['Soma dos Colaboradores (Folha GPER106)', resultado.totalGeral],
                ['Quadro Total Empresa do PDF (Descontos)', conf.encontrado ? conf.totalEmpresaPdf : 'Não encontrado'],
                ['Diferença', conf.encontrado ? conf.diferenca : '-'],
                [],
                ['RESUMO POR RUBRICA'],
                ['Código', 'Descrição', 'Colaboradores', 'Soma Colaboradores (R$)', 'Quadro Total Empresa (R$)', 'Diferença (R$)', 'Conferência'],
                ...resultado.resumoRubricas.map((r) => [
                    r.codigo,
                    r.descricao,
                    r.quantidadeColaboradores,
                    r.totalCalculado,
                    r.totalEmpresaPdf != null ? r.totalEmpresaPdf : '-',
                    r.diferenca != null ? r.diferenca : '-',
                    r.totalEmpresaPdf != null ? (r.diferencaCentavos === 0 ? 'Conferido' : 'Divergente') : '-'
                ])
            ];
            const wsResumo = XLSX.utils.aoa_to_sheet(resumoAoA);
            aplicarFormatacaoPlanilha(wsResumo, resumoAoA, [3, 4, 5], { ignorarLinhasUnicas: true });
            adicionarAbaSegura(wb, wsResumo, 'Sistema - Folha Resumo');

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
            adicionarAbaSegura(wb, wsColab, 'Sistema - Folha Colab.');
        }

        if (estado.fgtsDigital) {
            const fd = estado.fgtsDigital;
            const aoa = [
                ['PORTAL FGTS DIGITAL — DETALHE DA GUIA (FGTS)'],
                ['Empregador', fd.meta?.empregador || '-', 'Vencimento', fd.meta?.vencimento || '-'],
                ['Total FGTS na Guia (R$)', fd.totalFgts, 'Base Total (R$)', fd.totalBase, 'Total da Guia (FGTS+Consig.)', fd.meta?.totalGuia || 0],
                [],
                ['Estabelecimento (CNPJ)', 'Trabalhadores', 'Base Remuneração (R$)', 'FGTS na Guia (R$)'],
                ...fd.estabelecimentos.map((e) => [e.estabelecimento, e.qtdTrabalhadores, e.base, e.fgts]),
                ['TOTAL', fd.meta?.qtdTrabalhadoresCalculada || 0, fd.totalBase, fd.totalFgts]
            ];
            const ws = XLSX.utils.aoa_to_sheet(aoa);
            aplicarFormatacaoPlanilha(ws, aoa, [2, 3], { ignorarLinhasUnicas: true });
            adicionarAbaSegura(wb, ws, 'FGTS Digital - Guia FGTS');
        }

        if (estado.fgtsConsignado) {
            const fc = estado.fgtsConsignado;
            const aoa = [
                ['PORTAL FGTS DIGITAL — DETALHE DA GUIA (CONSIGNADO)'],
                ['Colaborador', 'CPF', 'Matrícula eSocial', 'Contratos', 'Valor Consignado na Guia (R$)'],
                ...fc.trabalhadores.map((t) => [t.nome, t.cpf, t.matricula, t.qtdContratos, t.total]),
                ['', '', '', 'TOTAL', fc.total]
            ];
            const ws = XLSX.utils.aoa_to_sheet(aoa);
            aplicarFormatacaoPlanilha(ws, aoa, [4]);
            adicionarAbaSegura(wb, ws, 'FGTS Digital - Consignado');
        }

        if (wb.SheetNames.length === 0) {
            throw new Error('Nenhum relatório carregado para exportar.');
        }

        XLSX.writeFile(wb, 'analise-fgts-consignado.xlsx');
    }

    function criarLinhaDivisoria() {
        return {
            canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.5, lineColor: '#cbd5e1' }],
            margin: [0, 4, 0, 10]
        };
    }

    function construirDocDefinitionPdf(entrada) {
        const estado = normalizarEstado(entrada);
        const cruz = estado.cruzamentos || {};
        const content = [
            { text: 'Análise de FGTS e Consignado — Sistema (TOTVS Protheus) × FGTS Digital', style: 'titulo' },
            { text: 'Relatório consolidado gerado pelo Ferramentas DP', style: 'subtitulo' },
            criarLinhaDivisoria()
        ];

        if (cruz.consignadoFolhaVsGuia) {
            const cc = cruz.consignadoFolhaVsGuia;
            content.push({ text: '1. Cruzamento Consignado — Sistema (Folha GPER106) × FGTS Digital (Guia)', style: 'secao' });
            content.push({
                table: {
                    headerRows: 1,
                    widths: ['*', 'auto', 'auto', 'auto', 'auto'],
                    body: [
                        [
                            { text: 'Colaborador', style: 'th' },
                            { text: 'Folha Sistema (R$)', style: 'thRight' },
                            { text: 'FGTS Digital (R$)', style: 'thRight' },
                            { text: 'Dif. (R$)', style: 'thRight' },
                            { text: 'Status', style: 'th' }
                        ],
                        ...cc.comparacoes.map((c) => [
                            c.nome,
                            { text: formatarMoeda(c.folha), alignment: 'right' },
                            { text: formatarMoeda(c.guia), alignment: 'right' },
                            { text: formatarMoeda(c.diferenca), alignment: 'right' },
                            traduzirStatus(c.status)
                        ])
                    ]
                },
                layout: 'lightHorizontalLines',
                margin: [0, 0, 0, 14]
            });
        }

        if (cruz.reVsFgtsDigital) {
            const rf = cruz.reVsFgtsDigital;
            content.push({ text: '1. Cruzamento FGTS — Sistema (RE Protheus) × FGTS Digital (Guia)', style: 'secao' });
            content.push({
                table: {
                    headerRows: 1,
                    widths: ['*', 'auto'],
                    body: [
                        [{ text: 'Indicador', style: 'th' }, { text: 'Valor (R$)', style: 'thRight' }],
                        ['Sistema (RE) — Total Geral FGTS', { text: formatarMoeda(rf.reTotalFgts), alignment: 'right' }],
                        [`(-) Desligados no Sistema (${rf.desligadosQtd})`, { text: formatarMoeda(rf.desligadosFgts), alignment: 'right' }],
                        ['(=) Sistema (RE) sem Desligados', { text: formatarMoeda(rf.reSemDesligadosFgts), alignment: 'right', bold: true }],
                        ['Portal FGTS Digital — Guia FGTS', { text: formatarMoeda(rf.fgtsDigitalFgts), alignment: 'right', bold: true }],
                        [`Ativos no Sistema Ausentes na Guia (${rf.faltantesNoFgtsDigital.length})`, { text: formatarMoeda(rf.faltantesFgts), alignment: 'right' }],
                        [`Só no FGTS Digital Ausentes nos Ativos RE (${rf.sobrandoNoFgtsDigital.length})`, { text: formatarMoeda(rf.sobrandoFgts), alignment: 'right' }],
                        ['Diferença Residual (Sistema − Guia)', { text: formatarMoeda(rf.difArredondamento), alignment: 'right' }]
                    ]
                },
                layout: 'lightHorizontalLines',
                margin: [0, 0, 0, 14]
            });
        }

        if (estado.reFgts) {
            const re = estado.reFgts;
            content.push({ text: '2. Sistema (TOTVS Protheus) — Conferência de FGTS (RE)', style: 'secao' });
            content.push({
                table: {
                    headerRows: 1,
                    widths: ['*', 'auto', 'auto'],
                    body: [
                        [{ text: 'Resumo do RE (Sistema)', style: 'th' }, { text: 'Trabalhadores', style: 'thRight' }, { text: 'FGTS (R$)', style: 'thRight' }],
                        ['Total Geral no Sistema (RE)', { text: String(re.meta?.qtdTotal || 0), alignment: 'right' }, { text: formatarMoeda(re.totalFgts), alignment: 'right' }],
                        ['Desligados no Sistema (RE)', { text: String(re.desligados.length), alignment: 'right' }, { text: formatarMoeda(re.desligadosFgts), alignment: 'right' }],
                        ['Ativos sem Desligados (RE)', { text: String(re.meta?.qtdAtivos || 0), alignment: 'right' }, { text: formatarMoeda(re.semDesligadosFgts), alignment: 'right', bold: true }]
                    ]
                },
                layout: 'lightHorizontalLines',
                margin: [0, 0, 0, 10]
            });
            if (re.desligados.length > 0) {
                content.push({
                    table: {
                        headerRows: 1,
                        widths: ['auto', '*', 'auto', 'auto', 'auto'],
                        body: [
                            [
                                { text: 'Filial', style: 'th' },
                                { text: 'Colaborador Desligado', style: 'th' },
                                { text: 'Dt. Deslig.', style: 'th' },
                                { text: 'Base (R$)', style: 'thRight' },
                                { text: 'FGTS (R$)', style: 'thRight' }
                            ],
                            ...re.desligados.map((d) => [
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
        }

        if (estado.folha) {
            const resultado = estado.folha;
            content.push({ text: '2. Sistema (TOTVS Protheus) — Folha Analítica (GPER106): eConsignado', style: 'secao' });
            if (Array.isArray(resultado.resumoRubricas) && resultado.resumoRubricas.length > 0) {
                content.push({
                    table: {
                        headerRows: 1,
                        widths: ['auto', '*', 'auto', 'auto', 'auto', 'auto'],
                        body: [
                            [
                                { text: 'Cód.', style: 'th' },
                                { text: 'Rubrica', style: 'th' },
                                { text: 'Colab.', style: 'thRight' },
                                { text: 'Colaboradores (R$)', style: 'thRight' },
                                { text: 'Total Empresa (R$)', style: 'thRight' },
                                { text: 'Dif. (R$)', style: 'thRight' }
                            ],
                            ...resultado.resumoRubricas.map((r) => [
                                r.codigo,
                                r.descricao,
                                { text: String(r.quantidadeColaboradores), alignment: 'right' },
                                { text: formatarMoeda(r.totalCalculado), alignment: 'right' },
                                { text: r.totalEmpresaPdf != null ? formatarMoeda(r.totalEmpresaPdf) : '-', alignment: 'right' },
                                { text: r.diferenca != null ? formatarMoeda(r.diferenca) : '-', alignment: 'right' }
                            ])
                        ]
                    },
                    layout: 'lightHorizontalLines',
                    margin: [0, 0, 0, 10]
                });
            }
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
                layout: 'lightHorizontalLines',
                margin: [0, 0, 0, 14]
            });
        }

        if (estado.fgtsDigital) {
            const fd = estado.fgtsDigital;
            content.push({ text: '3. Portal FGTS Digital — Detalhe da Guia (FGTS)', style: 'secao' });
            content.push({
                table: {
                    headerRows: 1,
                    widths: ['*', 'auto', 'auto', 'auto'],
                    body: [
                        [
                            { text: 'Estabelecimento (CNPJ)', style: 'th' },
                            { text: 'Trab.', style: 'thRight' },
                            { text: 'Base Remuneração (R$)', style: 'thRight' },
                            { text: 'FGTS na Guia (R$)', style: 'thRight' }
                        ],
                        ...fd.estabelecimentos.map((e) => [
                            e.estabelecimento,
                            { text: String(e.qtdTrabalhadores), alignment: 'right' },
                            { text: formatarMoeda(e.base), alignment: 'right' },
                            { text: formatarMoeda(e.fgts), alignment: 'right', bold: true }
                        ]),
                        [
                            { text: 'TOTAL FGTS NA GUIA', bold: true },
                            { text: String(fd.meta?.qtdTrabalhadoresCalculada || 0), alignment: 'right', bold: true },
                            { text: formatarMoeda(fd.totalBase), alignment: 'right', bold: true },
                            { text: formatarMoeda(fd.totalFgts), alignment: 'right', bold: true }
                        ]
                    ]
                },
                layout: 'lightHorizontalLines',
                margin: [0, 0, 0, 14]
            });
        }

        if (estado.fgtsConsignado) {
            const fc = estado.fgtsConsignado;
            content.push({ text: '3. Portal FGTS Digital — Detalhe da Guia (Consignado)', style: 'secao' });
            content.push({
                table: {
                    headerRows: 1,
                    widths: ['*', 'auto', 'auto', 'auto'],
                    body: [
                        [
                            { text: 'Colaborador', style: 'th' },
                            { text: 'CPF', style: 'th' },
                            { text: 'Contratos', style: 'thRight' },
                            { text: 'Consignado na Guia (R$)', style: 'thRight' }
                        ],
                        ...fc.trabalhadores.map((t) => [
                            t.nome,
                            t.cpf,
                            { text: String(t.qtdContratos), alignment: 'right' },
                            { text: formatarMoeda(t.total), alignment: 'right', bold: true }
                        ]),
                        [
                            { text: 'TOTAL CONSIGNADO NA GUIA', colSpan: 3, bold: true },
                            {},
                            {},
                            { text: formatarMoeda(fc.total), alignment: 'right', bold: true }
                        ]
                    ]
                },
                layout: 'lightHorizontalLines',
                margin: [0, 0, 0, 14]
            });
        }

        if (content.length <= 3) {
            throw new Error('Nenhum relatório carregado para exportar.');
        }

        return {
            pageSize: 'A4',
            pageMargins: [32, 32, 32, 32],
            defaultStyle: { fontSize: 9, color: '#1e293b' },
            styles: {
                titulo: { fontSize: 13.5, bold: true, color: '#0f172a', margin: [0, 0, 0, 4] },
                subtitulo: { fontSize: 8.5, color: '#475569', margin: [0, 0, 0, 6] },
                secao: { fontSize: 11, bold: true, color: '#0f172a', margin: [0, 4, 0, 6] },
                th: { bold: true, color: '#334155', fillColor: '#f8fafc' },
                thRight: { bold: true, color: '#334155', fillColor: '#f8fafc', alignment: 'right' }
            },
            content
        };
    }

    function exportarPdfConsignado(entrada) {
        const pdfMakeObj = root.pdfMake || (typeof pdfMake !== 'undefined' ? pdfMake : null);
        if (!pdfMakeObj || typeof pdfMakeObj.createPdf !== 'function') {
            throw new Error('Biblioteca pdfMake ainda não carregada. Tente novamente em instantes.');
        }

        const docDefinition = construirDocDefinitionPdf(entrada);
        pdfMakeObj.createPdf(docDefinition).download('analise-fgts-consignado.pdf');
    }

    root.TotvsConsignadoExport = {
        traduzirStatus,
        adicionarAbaSegura,
        construirDocDefinitionPdf,
        exportarExcelConsignado,
        exportarPdfConsignado
    };
})(typeof window !== 'undefined' ? window : globalThis);
