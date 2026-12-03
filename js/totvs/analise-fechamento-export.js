// js/totvs/analise-fechamento-export.js
/**
 * Módulo de exportação consolidada (Excel .xlsx e PDF via pdfMake)
 * para a Análise de Fechamento (TOTVS / Protheus × DCTFWeb).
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
        const ignorarLinhasUnicas = Boolean(opcoes.ignorarLinhasUnicas);
        const larguraMinimaNumerica = opcoes.larguraMinimaNumerica || 16;

        for (let c = 0; c < maxCols; c++) {
            const isNumCol = Array.isArray(colunasNumericas) && colunasNumericas.includes(c);
            let maxLen = isNumCol ? larguraMinimaNumerica : 12;

            for (let r = 0; r < aoa.length; r++) {
                const row = aoa[r];
                if (ignorarLinhasUnicas && row.length <= 1) continue;
                const val = row[c];
                if (val === undefined || val === null || val === '') continue;
                const str = typeof val === 'number' ? formatarMoeda(val) : String(val);
                const tamanhoComFolga = str.length + 5;
                if (tamanhoComFolga > maxLen) {
                    maxLen = Math.min(tamanhoComFolga, 55);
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

    function montarConsolidadoAoA({ gps, dirf, dctfweb, cruzamento }) {
        const aoa = [
            ['RELATÓRIO CONSOLIDADO — ANÁLISE DE FECHAMENTO (TOTVS / PROTHEUS)'],
            ['Gerado em', new Date().toLocaleString('pt-BR')],
            []
        ];

        if (dctfweb && dctfweb.valido) {
            aoa.push(['IDENTIFICAÇÃO DCTFWEB']);
            aoa.push(['Contribuinte', dctfweb.metadados.contribuinte || '-', 'CNPJ', dctfweb.metadados.cnpj || '-', 'PA', dctfweb.metadados.periodoApuracao || '-']);
            aoa.push([]);
        }

        if (gps && gps.valido) {
            aoa.push(['IDENTIFICAÇÃO TOTVS / PROTHEUS (GPS)']);
            aoa.push(['Filial', gps.metadados.filial || '-', 'Dt. Ref.', gps.metadados.dtRef || '-', 'Centros de Custo', gps.centrosCusto.length]);
            aoa.push([]);
        }

        if ((gps && gps.valido) || (dirf && dirf.valido)) {
            const inssLiq = gps && gps.valido ? (gps.totalEncargos || 0) : 0;
            const irrfVal = dirf && dirf.valido ? (dirf.totais.totIr || 0) : 0;
            const totalGuia = (Math.round(inssLiq * 100) + Math.round(irrfVal * 100)) / 100;
            aoa.push(['CONSOLIDADO DA GUIA (PREVISÃO PROTHEUS: INSS + IRRF)']);
            aoa.push(['Descrição', 'Valor (R$)']);
            if (gps && gps.valido) {
                aoa.push(['INSS Bruto (Encargos)', gps.totalEncargosBruto || 0]);
                aoa.push(['(-) Abatimentos (Matern. + Sal.Fam.)', -(gps.totalAbatimentos || 0)]);
                aoa.push(['INSS Líquido', inssLiq]);
            }
            if (dirf && dirf.valido) {
                aoa.push(['(+) IRRF (Dirf Mensal)', irrfVal]);
            }
            aoa.push(['VALOR TOTAL DA GUIA (INSS + IRRF)', totalGuia]);
            aoa.push([]);
        }

        if (cruzamento) {
            aoa.push(['1. CRUZAMENTO: TOTVS / PROTHEUS × DCTFWEB']);
            aoa.push(['Item', 'Protheus (R$)', 'DCTFWeb (R$)', 'Diferença (R$)', 'Status']);
            cruzamento.itens.forEach((item) => {
                aoa.push([item.label, item.protheus, item.dctfweb, item.diferenca, item.status]);
            });
            aoa.push([
                cruzamento.temGps && cruzamento.temDirf ? 'Total Geral (Previdenciário + IRRF)' : (cruzamento.temGps ? 'Total Previdenciário' : 'Total IRRF'),
                cruzamento.totalProtheus,
                cruzamento.totalDctfweb,
                cruzamento.diferencaTotal,
                cruzamento.statusGeral
            ]);
            aoa.push([
                'Total da Diferença (Protheus → DCTFWeb)',
                null,
                null,
                cruzamento.diferencaTotal,
                cruzamento.diferencaTotal === 0 ? 'Sem diferença' : 'Divergente'
            ]);
            if (cruzamento.irrfDctfweb > 0) {
                aoa.push(['Informativo DCTFWeb — IRRF', null, cruzamento.irrfDctfweb, null, 'Sem Dirf Mensal anexada']);
            }
            aoa.push([]);
        }

        if (gps && gps.valido) {
            aoa.push(['2. RESUMO CONSOLIDADO — ENCARGOS / GPS (PROTHEUS)']);
            aoa.push(['Grupo', 'Descrição', 'Total (R$)']);
            gps.colunas.forEach((c) => {
                const grupoLabel = c.grupo === 'base' ? 'Bases' : (c.grupo === 'abatimento' ? 'Abatimentos' : 'Encargos');
                aoa.push([grupoLabel, c.label, gps.totaisGerais[c.key] || 0]);
            });
            aoa.push(['Encargos', 'Subtotal Encargos', gps.totalEncargosBruto || 0]);
            aoa.push(['Abatimentos', '(-) Total de Abatimentos', -(gps.totalAbatimentos || 0)]);
            aoa.push(['Líquido', 'Total Líquido (Encargos - Abatimentos)', gps.totalEncargos || 0]);
            aoa.push([]);
        }

        if (dirf && dirf.valido) {
            aoa.push(['3. RESUMO CONSOLIDADO — DIRF MENSAL (IRRF PROTHEUS)']);
            aoa.push(['Descrição', 'Total (R$)', 'Lançamentos']);
            aoa.push(['Base de Cálculo Total (Tot.Base)', dirf.totais.totBase, dirf.colaboradores.length]);
            aoa.push(['IRRF Total Retido (Tot.IR)', dirf.totais.totIr, dirf.colaboradores.length]);
            aoa.push([]);
        }

        return aoa;
    }

    function exportarExcelFechamento(dados) {
        if (typeof XLSX === 'undefined') {
            throw new Error('Biblioteca SheetJS (XLSX) não carregada.');
        }

        const { gps, dirf, dctfweb, cruzamento } = dados;
        const wb = XLSX.utils.book_new();

        // Aba 1: Consolidado Geral (sempre presente)
        const consolidadoAoA = montarConsolidadoAoA(dados);
        const wsConsolidado = XLSX.utils.aoa_to_sheet(consolidadoAoA);
        const mergesConsolidado = [];
        consolidadoAoA.forEach((row, idx) => {
            if (row.length === 1 && row[0]) {
                mergesConsolidado.push({ s: { r: idx, c: 0 }, e: { r: idx, c: 4 } });
            }
        });
        if (mergesConsolidado.length > 0) {
            wsConsolidado['!merges'] = mergesConsolidado;
        }
        aplicarFormatacaoPlanilha(wsConsolidado, consolidadoAoA, [1, 2, 3], {
            ignorarLinhasUnicas: true,
            larguraMinimaNumerica: 18
        });
        XLSX.utils.book_append_sheet(wb, wsConsolidado, 'Consolidado');

        // Aba 2: Por Centro de Custo (GPS)
        if (gps && gps.valido) {
            const detalheHeader = ['Filial', 'Centro Custo', 'Descrição', ...gps.colunas.map((c) => c.label)];
            const detalheRows = gps.centrosCusto.map((cc) => [
                cc.filial,
                cc.codigo,
                cc.descricao,
                ...gps.colunas.map((c) => cc.valores[c.key] || 0)
            ]);
            const detalheTotal = [
                '',
                '',
                'TOTAL GERAL',
                ...gps.colunas.map((c) => gps.totaisGerais[c.key] || 0)
            ];
            const detalheAoA = [detalheHeader, ...detalheRows, detalheTotal];
            const wsDetalhe = XLSX.utils.aoa_to_sheet(detalheAoA);
            const colsNumDetalhe = gps.colunas.map((_, idx) => idx + 3);
            aplicarFormatacaoPlanilha(wsDetalhe, detalheAoA, colsNumDetalhe);
            XLSX.utils.book_append_sheet(wb, wsDetalhe, 'Por Centro de Custo');
        }

        // Aba 3: Dirf Mensal
        if (dirf && dirf.valido) {
            const dirfAoA = [
                ['Filial', 'Centro Custo', 'Descrição', 'Matrícula', 'Nome', 'Folha Bs.', 'Folha IR', 'Férias Bs.', 'Férias IR', '13º Bs.', '13º IR', 'Tot.Base', 'Tot.IR'],
                ...dirf.colaboradores.map((c) => [
                    c.filial,
                    c.centroCusto,
                    c.descricao,
                    c.matricula,
                    c.nome,
                    c.valores.folhaBase,
                    c.valores.folhaIr,
                    c.valores.feriasBase,
                    c.valores.feriasIr,
                    c.valores.decimoBase,
                    c.valores.decimoIr,
                    c.valores.totBase,
                    c.valores.totIr
                ]),
                [
                    '', '', '', '', 'TOTAL',
                    dirf.totais.folhaBase, dirf.totais.folhaIr,
                    dirf.totais.feriasBase, dirf.totais.feriasIr,
                    dirf.totais.decimoBase, dirf.totais.decimoIr,
                    dirf.totais.totBase, dirf.totais.totIr
                ]
            ];
            const wsDirf = XLSX.utils.aoa_to_sheet(dirfAoA);
            aplicarFormatacaoPlanilha(wsDirf, dirfAoA, [5, 6, 7, 8, 9, 10, 11, 12]);
            XLSX.utils.book_append_sheet(wb, wsDirf, 'Dirf Mensal');
        }

        // Aba 4: Débitos DCTFWeb
        if (dctfweb && dctfweb.valido) {
            const dctfAoA = [
                ['Grupo', 'Código', 'Descrição', 'PA Débito', 'Valor Original (R$)', 'Sal. Família (R$)', 'Sal. Maternidade (R$)', 'Saldo a Pagar (R$)'],
                ...dctfweb.debitos.map((d) => [
                    d.grupo, d.codigo, d.descricao, d.paDebito, d.valorOriginal, d.salFam, d.matern, d.saldoPagar
                ])
            ];
            const wsDctf = XLSX.utils.aoa_to_sheet(dctfAoA);
            aplicarFormatacaoPlanilha(wsDctf, dctfAoA, [4, 5, 6, 7]);
            XLSX.utils.book_append_sheet(wb, wsDctf, 'Debitos DCTFWeb');
        }

        const sufixo =
            (gps && gps.metadados && gps.metadados.dtRef ? gps.metadados.dtRef.replace(/\//g, '-') : '') ||
            (dctfweb && dctfweb.metadados && dctfweb.metadados.periodoApuracao ? dctfweb.metadados.periodoApuracao.replace(/\//g, '-') : '') ||
            'consolidado';
        XLSX.writeFile(wb, `analise-fechamento-${sufixo}.xlsx`);
    }

    function criarLinhaDivisoria() {
        return {
            canvas: [{ type: 'line', x1: 0, y1: 0, x2: 780, y2: 0, lineWidth: 0.5, lineColor: '#cbd5e1' }],
            margin: [0, 4, 0, 10]
        };
    }

    function exportarPdfFechamento({ gps, dirf, dctfweb, cruzamento }) {
        const pdfMakeObj = root.pdfMake || (typeof pdfMake !== 'undefined' ? pdfMake : null);
        if (!pdfMakeObj || typeof pdfMakeObj.createPdf !== 'function') {
            throw new Error('Biblioteca pdfMake ainda não carregada. Aguarde alguns segundos e tente novamente.');
        }
        if (!pdfMakeObj.vfs && root.pdfMake && root.pdfMake.vfs) {
            pdfMakeObj.vfs = root.pdfMake.vfs;
        }

        const content = [
            { text: 'Relatório Consolidado — Análise de Fechamento', style: 'titulo' },
            { text: `TOTVS / Protheus × DCTFWeb  •  Gerado em ${new Date().toLocaleString('pt-BR')}`, style: 'subtitulo' },
            criarLinhaDivisoria()
        ];

        // Metadados limpos
        const infoLinhas = [];
        if (dctfweb && dctfweb.valido) {
            infoLinhas.push([
                { text: 'Contribuinte:', bold: true, fontSize: 8 },
                { text: dctfweb.metadados.contribuinte || '-', fontSize: 8 },
                { text: 'CNPJ:', bold: true, fontSize: 8 },
                { text: dctfweb.metadados.cnpj || '-', fontSize: 8 },
                { text: 'PA DCTFWeb:', bold: true, fontSize: 8 },
                { text: dctfweb.metadados.periodoApuracao || '-', fontSize: 8 }
            ]);
        }
        if (gps && gps.valido) {
            infoLinhas.push([
                { text: 'Filial Protheus:', bold: true, fontSize: 8 },
                { text: gps.metadados.filial || '-', fontSize: 8 },
                { text: 'Dt. Ref.:', bold: true, fontSize: 8 },
                { text: gps.metadados.dtRef || '-', fontSize: 8 },
                { text: 'Centros de Custo:', bold: true, fontSize: 8 },
                { text: String(gps.centrosCusto.length), fontSize: 8 }
            ]);
        }
        if (infoLinhas.length > 0) {
            content.push({
                table: { widths: ['auto', '*', 'auto', 'auto', 'auto', 'auto'], body: infoLinhas },
                layout: 'noBorders',
                margin: [0, 0, 0, 12]
            });
        }

        // Consolidado da Guia (INSS + IRRF)
        if ((gps && gps.valido) || (dirf && dirf.valido)) {
            const inssLiq = gps && gps.valido ? (gps.totalEncargos || 0) : 0;
            const irrfVal = dirf && dirf.valido ? (dirf.totais.totIr || 0) : 0;
            const totalGuia = (Math.round(inssLiq * 100) + Math.round(irrfVal * 100)) / 100;
            const bodyGuia = [[{ text: 'Consolidado da Guia (Previsão Protheus)', style: 'th' }, { text: 'Valor (R$)', style: 'th', alignment: 'right' }]];
            if (gps && gps.valido) {
                bodyGuia.push([{ text: 'INSS Bruto (Encargos)', fontSize: 8.5 }, { text: formatarMoeda(gps.totalEncargosBruto || 0), fontSize: 8.5, alignment: 'right' }]);
                bodyGuia.push([{ text: '(-) Abatimentos (Matern. + Sal.Fam.)', fontSize: 8.5 }, { text: formatarMoeda(-(gps.totalAbatimentos || 0)), fontSize: 8.5, alignment: 'right', color: '#166534' }]);
                bodyGuia.push([{ text: 'INSS Líquido', fontSize: 8.5, bold: true }, { text: formatarMoeda(inssLiq), fontSize: 8.5, bold: true, alignment: 'right' }]);
            }
            if (dirf && dirf.valido) {
                bodyGuia.push([{ text: '(+) IRRF (Dirf Mensal)', fontSize: 8.5 }, { text: formatarMoeda(irrfVal), fontSize: 8.5, alignment: 'right' }]);
            }
            bodyGuia.push([{ text: 'VALOR TOTAL DA GUIA (INSS + IRRF)', fontSize: 9, bold: true }, { text: 'R$ ' + formatarMoeda(totalGuia), fontSize: 9, bold: true, alignment: 'right' }]);

            content.push({
                table: { headerRows: 1, widths: ['*', 120], body: bodyGuia },
                layout: 'lightHorizontalLines',
                margin: [0, 0, 0, 14]
            });
        }

        // 1. Cruzamento
        if (cruzamento) {
            content.push({ text: '1. Cruzamento: TOTVS / Protheus × DCTFWeb', style: 'secao' });
            const bodyCruz = [
                [
                    { text: 'Item', style: 'th' },
                    { text: 'Protheus (R$)', style: 'th', alignment: 'right' },
                    { text: 'DCTFWeb (R$)', style: 'th', alignment: 'right' },
                    { text: 'Diferença (R$)', style: 'th', alignment: 'right' },
                    { text: 'Status', style: 'th', alignment: 'center' }
                ],
                ...cruzamento.itens.map((item) => {
                    const sinal = item.diferenca > 0 ? '+' : '';
                    const corStatus = item.status === 'Igual' ? '#166534' : '#991b1b';
                    return [
                        { text: item.label, fontSize: 8.5 },
                        { text: formatarMoeda(item.protheus), fontSize: 8.5, alignment: 'right' },
                        { text: formatarMoeda(item.dctfweb), fontSize: 8.5, alignment: 'right' },
                        { text: sinal + formatarMoeda(item.diferenca), fontSize: 8.5, alignment: 'right', color: item.diferenca === 0 ? '#475569' : '#991b1b', bold: item.diferenca !== 0 },
                        { text: item.status, fontSize: 8.5, alignment: 'center', bold: true, color: corStatus }
                    ];
                }),
                [
                    { text: cruzamento.temGps && cruzamento.temDirf ? 'Total Geral (Previdenciário + IRRF)' : (cruzamento.temGps ? 'Total Previdenciário' : 'Total IRRF'), bold: true, fontSize: 8.5 },
                    { text: formatarMoeda(cruzamento.totalProtheus), bold: true, fontSize: 8.5, alignment: 'right' },
                    { text: formatarMoeda(cruzamento.totalDctfweb), bold: true, fontSize: 8.5, alignment: 'right' },
                    { text: (cruzamento.diferencaTotal > 0 ? '+' : '') + formatarMoeda(cruzamento.diferencaTotal), bold: true, fontSize: 8.5, alignment: 'right', color: cruzamento.diferencaTotal === 0 ? '#166534' : '#991b1b' },
                    { text: cruzamento.statusGeral, bold: true, fontSize: 8.5, alignment: 'center', color: cruzamento.statusGeral === 'Igual' ? '#166534' : '#991b1b' }
                ],
                [
                    { text: 'Total da Diferença (Protheus → DCTFWeb)', colSpan: 3, bold: true, fontSize: 8.5 },
                    {},
                    {},
                    { text: 'R$ ' + (cruzamento.diferencaTotal > 0 ? '+' : '') + formatarMoeda(cruzamento.diferencaTotal), bold: true, fontSize: 8.5, alignment: 'right', color: cruzamento.diferencaTotal === 0 ? '#166534' : '#991b1b' },
                    { text: cruzamento.diferencaTotal === 0 ? 'Sem diferença' : 'Divergente', bold: true, fontSize: 8.5, alignment: 'center', color: cruzamento.diferencaTotal === 0 ? '#166534' : '#991b1b' }
                ]
            ];

            content.push({
                table: { headerRows: 1, widths: ['*', 85, 85, 85, 75], body: bodyCruz },
                layout: 'lightHorizontalLines',
                margin: [0, 0, 0, 10]
            });

            if (cruzamento.irrfDctfweb > 0) {
                content.push({
                    text: `Informativo DCTFWeb: IRRF apurado de R$ ${formatarMoeda(cruzamento.irrfDctfweb)} (Dirf Mensal não anexada).`,
                    fontSize: 8,
                    italics: true,
                    color: '#475569',
                    margin: [0, 0, 0, 12]
                });
            }
        }

        // 2. Resumo GPS (Bases, Encargos e Abatimentos lado a lado)
        if (gps && gps.valido) {
            content.push({ text: '2. Resumo Consolidado — Encargos / GPS (Protheus)', style: 'secao' });
            const bases = gps.colunas.filter((c) => c.grupo === 'base');
            const encargos = gps.colunas.filter((c) => c.grupo === 'encargo');
            const abatimentos = gps.colunas.filter((c) => c.grupo === 'abatimento');

            const bodyBases = [
                [{ text: 'Bases', style: 'th' }, { text: 'Total (R$)', style: 'th', alignment: 'right' }],
                ...bases.map((c) => [{ text: c.label, fontSize: 8.5 }, { text: formatarMoeda(gps.totaisGerais[c.key] || 0), fontSize: 8.5, alignment: 'right' }])
            ];

            const bodyEncargos = [
                [{ text: 'Encargos', style: 'th' }, { text: 'Total (R$)', style: 'th', alignment: 'right' }],
                ...encargos.map((c) => [{ text: c.label, fontSize: 8.5 }, { text: formatarMoeda(gps.totaisGerais[c.key] || 0), fontSize: 8.5, alignment: 'right' }]),
                [{ text: 'Subtotal Encargos', bold: true, fontSize: 8.5 }, { text: formatarMoeda(gps.totalEncargosBruto || 0), bold: true, fontSize: 8.5, alignment: 'right' }]
            ];

            const bodyAbatimentos = [
                [{ text: 'Abatimentos', style: 'th' }, { text: 'Total (R$)', style: 'th', alignment: 'right' }],
                ...abatimentos.map((c) => [{ text: c.label, fontSize: 8.5 }, { text: formatarMoeda(gps.totaisGerais[c.key] || 0), fontSize: 8.5, alignment: 'right' }]),
                [{ text: 'Total Abatimentos', bold: true, fontSize: 8.5 }, { text: formatarMoeda(gps.totalAbatimentos || 0), bold: true, fontSize: 8.5, alignment: 'right' }],
                [{ text: 'Total Líquido', bold: true, fontSize: 8.5 }, { text: formatarMoeda(gps.totalEncargos || 0), bold: true, fontSize: 8.5, alignment: 'right' }]
            ];

            content.push({
                columns: [
                    { width: '31%', table: { headerRows: 1, widths: ['*', 75], body: bodyBases }, layout: 'lightHorizontalLines' },
                    { width: '3%', text: '' },
                    { width: '32%', table: { headerRows: 1, widths: ['*', 75], body: bodyEncargos }, layout: 'lightHorizontalLines' },
                    { width: '3%', text: '' },
                    { width: '31%', table: { headerRows: 1, widths: ['*', 75], body: bodyAbatimentos }, layout: 'lightHorizontalLines' }
                ],
                margin: [0, 0, 0, 14]
            });
        }

        // 3. Resumo Dirf Mensal
        if (dirf && dirf.valido) {
            content.push({ text: '3. Resumo Dirf Mensal (IRRF — Protheus)', style: 'secao' });
            content.push({
                table: {
                    headerRows: 1,
                    widths: ['*', 100, 80],
                    body: [
                        [{ text: 'Descrição', style: 'th' }, { text: 'Total (R$)', style: 'th', alignment: 'right' }, { text: 'Lançamentos', style: 'th', alignment: 'right' }],
                        [{ text: 'Base de Cálculo Total (Tot.Base)', fontSize: 8.5 }, { text: formatarMoeda(dirf.totais.totBase), fontSize: 8.5, alignment: 'right' }, { text: String(dirf.colaboradores.length), fontSize: 8.5, alignment: 'right' }],
                        [{ text: 'IRRF Total Retido (Tot.IR)', fontSize: 8.5, bold: true }, { text: formatarMoeda(dirf.totais.totIr), fontSize: 8.5, bold: true, alignment: 'right' }, { text: String(dirf.colaboradores.length), fontSize: 8.5, alignment: 'right' }]
                    ]
                },
                layout: 'lightHorizontalLines',
                margin: [0, 0, 0, 14]
            });
        }

        // 4. Detalhamento por Centro de Custo
        if (gps && gps.valido && gps.centrosCusto.length > 0) {
            content.push({ text: '4. Detalhamento por Centro de Custo (Protheus)', style: 'secao', pageBreak: 'before' });
            const bodyCc = [
                [
                    { text: 'C.Custo', style: 'thSmall' },
                    { text: 'Descrição', style: 'thSmall' },
                    ...gps.colunas.map((c) => ({ text: c.label, style: 'thSmall', alignment: 'right' }))
                ],
                ...gps.centrosCusto.map((cc) => [
                    { text: cc.codigo, fontSize: 6.5 },
                    { text: cc.descricao, fontSize: 6.5 },
                    ...gps.colunas.map((c) => ({ text: formatarMoeda(cc.valores[c.key] || 0), fontSize: 6.5, alignment: 'right' }))
                ]),
                [
                    { text: 'TOTAL', colSpan: 2, bold: true, fontSize: 7 },
                    {},
                    ...gps.colunas.map((c) => ({ text: formatarMoeda(gps.totaisGerais[c.key] || 0), bold: true, fontSize: 7, alignment: 'right' }))
                ]
            ];

            const widthsCc = [36, '*', ...gps.colunas.map(() => 43)];
            content.push({
                table: { headerRows: 1, widths: widthsCc, body: bodyCc },
                layout: 'lightHorizontalLines'
            });
        }

        const docDefinition = {
            pageSize: 'A4',
            pageOrientation: 'landscape',
            pageMargins: [28, 28, 28, 28],
            defaultStyle: { font: 'Roboto' },
            content,
            styles: {
                titulo: { fontSize: 15, bold: true, color: '#0f172a', margin: [0, 0, 0, 3] },
                subtitulo: { fontSize: 9, color: '#475569', margin: [0, 0, 0, 4] },
                secao: { fontSize: 11, bold: true, color: '#0f172a', margin: [0, 6, 0, 6] },
                th: { fontSize: 8.5, bold: true, color: '#0f172a', fillColor: '#f8fafc' },
                thSmall: { fontSize: 6.5, bold: true, color: '#0f172a', fillColor: '#f8fafc' }
            }
        };

        const sufixo =
            (gps && gps.metadados && gps.metadados.dtRef ? gps.metadados.dtRef.replace(/\//g, '-') : '') ||
            (dctfweb && dctfweb.metadados && dctfweb.metadados.periodoApuracao ? dctfweb.metadados.periodoApuracao.replace(/\//g, '-') : '') ||
            'consolidado';
        pdfMakeObj.createPdf(docDefinition).download(`relatorio-fechamento-${sufixo}.pdf`);
    }

    root.TotvsFechamentoExport = {
        exportarExcelFechamento,
        exportarPdfFechamento
    };
})(typeof globalThis !== 'undefined' ? globalThis : this);
