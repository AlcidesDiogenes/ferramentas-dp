// js/totvs/rateio-fgts-export.js
/**
 * Módulo de exportação (Excel .xlsx e PDF limpo via pdfMake)
 * para Rateio de FGTS Digital por CNPJ (GFD + Detalhe FGTS + Detalhe Consignado).
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.TotvsRateioFgtsExport = factory();
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    function formatarMoeda(valor) {
        return Number(valor || 0).toLocaleString('pt-BR', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function traduzirOrigemVinculo(origem) {
        const mapa = {
            cpf_matricula: 'CPF + Matrícula',
            cpf: 'CPF (único)',
            manual: 'Ajuste manual'
        };
        return mapa[origem] || origem || '-';
    }

    function traduzirMotivoPendencia(motivo) {
        const mapa = {
            multiplos_cnpjs: 'CPF em mais de 1 CNPJ no FGTS',
            nao_encontrado_fgts: 'Não localizado no Detalhe FGTS',
            sem_detalhe_fgts: 'Aguardando Detalhe FGTS'
        };
        return mapa[motivo] || motivo || '-';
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

    function aplicarFormatacaoPlanilha(ws, aoa, colunasNumericas, colunasPercentual = []) {
        if (!ws || !Array.isArray(aoa) || aoa.length === 0) return;

        const maxCols = aoa.reduce((max, row) => Math.max(max, row.length), 0);
        const colWidths = [];

        for (let c = 0; c < maxCols; c++) {
            const isNum = Array.isArray(colunasNumericas) && colunasNumericas.includes(c);
            let maxLen = isNum ? 15 : 12;

            for (let r = 0; r < aoa.length; r++) {
                const row = aoa[r];
                if (!row || row.length <= 1) continue;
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
                    const addr = XLSX.utils.encode_cell({ r, c });
                    const cell = ws[addr];
                    if (!cell || cell.t !== 'n') continue;
                    if (colunasPercentual.includes(c)) {
                        cell.z = '0.00"%"';
                    } else if (colunasNumericas && colunasNumericas.includes(c)) {
                        cell.z = '#,##0.00';
                    }
                }
            }
        }
    }

    function construirDadosAbasExcel(rateio) {
        if (!rateio || !Array.isArray(rateio.estabelecimentos)) {
            throw new Error('Nenhum dado de rateio disponível para exportação.');
        }

        const meta = rateio.meta || {};
        const tot = rateio.totais || {};
        const conf = rateio.conferencia || {};

        // Aba 1: Rateio por CNPJ
        const abaRateio = [
            ['RATEIO DO FGTS DIGITAL POR CNPJ'],
            [
                `Empregador: ${meta.empregador || '-'} - ${meta.nomeEmpregador || '-'}`,
                '',
                `Guia: ${meta.numeroGuia || '-'}`,
                `Competência: ${meta.competencia || '-'}`,
                `Vencimento: ${meta.vencimento || '-'}`
            ],
            [],
            [
                'CNPJ Estabelecimento',
                'Trab. FGTS',
                'Base FGTS (R$)',
                'FGTS Mensal (R$)',
                'FGTS Rescisório (R$)',
                'Ind. Compensatória (R$)',
                'Proc. Trabalhista (R$)',
                'Encargos FGTS (R$)',
                'Total FGTS (R$)',
                'Trab. Consig.',
                'Contratos Consig.',
                'Consignado (R$)',
                'Total CNPJ (R$)',
                '% do Total'
            ]
        ];

        for (const e of rateio.estabelecimentos) {
            abaRateio.push([
                e.cnpj,
                e.qtdTrabalhadoresFgts,
                e.baseFgts,
                e.fgtsMensal,
                e.fgtsRescisorio,
                e.indCompensatoria,
                e.fgtsProcesso,
                e.encargosFgts,
                e.totalFgts,
                e.qtdTrabalhadoresConsignado,
                e.qtdContratosConsignado,
                e.totalConsignado,
                e.totalRateado,
                e.percentualTotal
            ]);
        }

        abaRateio.push([
            'TOTAL RATEADO',
            tot.qtdTrabalhadoresFgts,
            tot.baseFgts,
            tot.fgtsMensal,
            tot.fgtsRescisorio,
            tot.indCompensatoria,
            tot.fgtsProcesso,
            tot.encargosFgts,
            tot.fgtsRateado,
            tot.qtdTrabalhadoresConsignadoAlocados,
            tot.qtdContratosConsignadoAlocados,
            tot.consignadoAlocado,
            tot.geralRateado,
            100
        ]);

        if (conf.guiaReferencia > 0 || conf.fgtsReferencia > 0) {
            abaRateio.push([]);
            abaRateio.push(['CONFERÊNCIA COM A GUIA (GFD)']);
            abaRateio.push(['Item', 'Valor Referência Guia (R$)', 'Valor Rateado (R$)', 'Diferença (R$)']);
            abaRateio.push(['FGTS', conf.fgtsReferencia, tot.fgtsRateado, conf.diferencaFgts]);
            abaRateio.push(['Consignado', conf.consignadoReferencia, tot.consignadoAlocado, conf.diferencaConsignado]);
            abaRateio.push(['Total da Guia', conf.guiaReferencia, tot.geralRateado, conf.diferencaGuia]);
        }

        // Aba 2: Tipos de Valor por CNPJ
        const abaTiposValor = [
            ['DETALHAMENTO DE TIPOS DE VALOR DO FGTS POR CNPJ'],
            [],
            [
                'CNPJ Estabelecimento',
                'Competência',
                'Tipo de Valor',
                'Qtd. Trabalhadores',
                'Base Remuneração (R$)',
                'FGTS Mensal (R$)',
                'FGTS Rescisório (R$)',
                'Ind. Compensatória (R$)',
                'Proc. Trabalhista (R$)',
                'Encargos (R$)',
                'Total (R$)'
            ]
        ];
        for (const e of rateio.estabelecimentos) {
            for (const tv of e.tiposValor || []) {
                abaTiposValor.push([
                    e.cnpj,
                    tv.competencia || meta.competencia || '',
                    tv.tipoValor,
                    tv.qtdTrabalhadores,
                    tv.base,
                    tv.fgtsMensal,
                    tv.fgtsRescisorio,
                    tv.indCompensatoria,
                    tv.fgtsProcesso,
                    tv.encargos,
                    tv.total
                ]);
            }
        }

        // Aba 3: Trabalhadores FGTS por CNPJ
        const abaTrabsFgts = [
            ['RELAÇÃO DE TRABALHADORES — FGTS POR CNPJ'],
            [],
            [
                'CNPJ Estabelecimento',
                'Competência',
                'Nome Trabalhador',
                'Matrícula',
                'CPF',
                'Categoria',
                'Tipo Depósito',
                'Base Remuneração (R$)',
                'FGTS na Guia (R$)',
                'Encargos (R$)',
                'Total (R$)'
            ]
        ];
        for (const e of rateio.estabelecimentos) {
            for (const tf of e.trabalhadoresFgts || []) {
                abaTrabsFgts.push([
                    e.cnpj,
                    tf.competencia || '',
                    tf.nome,
                    tf.matricula,
                    tf.cpf,
                    tf.categoria,
                    tf.tipoDeposito,
                    tf.base,
                    tf.fgts,
                    tf.encargos || 0,
                    tf.totalLinha ?? tf.fgts
                ]);
            }
        }

        // Aba 4: Consignado por CNPJ (Trabalhadores + Contratos)
        const abaConsignado = [
            ['RELAÇÃO DE CONSIGNADO RATEADO POR CNPJ'],
            [],
            [
                'CNPJ Vinculado',
                'Origem Vínculo',
                'Nome Trabalhador',
                'CPF',
                'Matrícula',
                'Qtd. Contratos',
                'Contratos (Detalhe)',
                'Valor Consignado (R$)'
            ]
        ];
        for (const e of rateio.estabelecimentos) {
            for (const tc of e.trabalhadoresConsignado || []) {
                const resumoContratos = (tc.contratos || [])
                    .map((c) => `${c.numeroContrato} (Bco ${c.instituicaoFinanceira}): R$ ${formatarMoeda(c.valor)}`)
                    .join(' | ');
                abaConsignado.push([
                    e.cnpj,
                    traduzirOrigemVinculo(tc.origemVinculo),
                    tc.nome,
                    tc.cpf,
                    tc.matricula,
                    tc.qtdContratos,
                    resumoContratos,
                    tc.total
                ]);
            }
        }

        // Aba 5: Contratos de Consignado (linha a linha)
        const abaContratos = [
            ['CONTRATOS DE CONSIGNADO POR CNPJ'],
            [],
            [
                'CNPJ Vinculado',
                'Origem Vínculo',
                'Nome Trabalhador',
                'CPF',
                'Matrícula',
                'Número do Contrato',
                'Instituição Financeira',
                'Nº Recibo eSocial',
                'Valor Consignado (R$)'
            ]
        ];
        for (const e of rateio.estabelecimentos) {
            for (const tc of e.trabalhadoresConsignado || []) {
                for (const ct of tc.contratos || []) {
                    abaContratos.push([
                        e.cnpj,
                        traduzirOrigemVinculo(tc.origemVinculo),
                        tc.nome,
                        tc.cpf,
                        tc.matricula,
                        ct.numeroContrato,
                        ct.instituicaoFinanceira,
                        ct.reciboEsocial,
                        ct.valor
                    ]);
                }
            }
        }

        // Aba 6 (se houver): Pendências
        const abaPendencias = [];
        if (Array.isArray(rateio.pendenciasConsignado) && rateio.pendenciasConsignado.length > 0) {
            abaPendencias.push(['CONSIGNADO PENDENTE DE DEFINIÇÃO DE CNPJ']);
            abaPendencias.push([]);
            abaPendencias.push(['Nome Trabalhador', 'CPF', 'Matrícula', 'Qtd. Contratos', 'Valor (R$)', 'Motivo', 'CNPJs Candidatos']);
            for (const p of rateio.pendenciasConsignado) {
                abaPendencias.push([
                    p.nome,
                    p.cpf,
                    p.matricula,
                    p.qtdContratos,
                    p.total,
                    traduzirMotivoPendencia(p.motivo),
                    (p.cnpjsCandidatos || []).join(', ')
                ]);
            }
        }

        return {
            abaRateio,
            abaTiposValor,
            abaTrabsFgts,
            abaConsignado,
            abaContratos,
            abaPendencias
        };
    }

    function exportarExcelRateio(rateio) {
        if (typeof XLSX === 'undefined') {
            throw new Error('Biblioteca SheetJS (XLSX) ainda não carregada.');
        }

        const dados = construirDadosAbasExcel(rateio);
        const wb = XLSX.utils.book_new();

        const ws1 = XLSX.utils.aoa_to_sheet(dados.abaRateio);
        aplicarFormatacaoPlanilha(ws1, dados.abaRateio, [2, 3, 4, 5, 6, 7, 8, 11, 12], [13]);
        adicionarAbaSegura(wb, ws1, 'Rateio por CNPJ');

        if (dados.abaTiposValor.length > 3) {
            const ws2 = XLSX.utils.aoa_to_sheet(dados.abaTiposValor);
            aplicarFormatacaoPlanilha(ws2, dados.abaTiposValor, [4, 5, 6, 7, 8, 9, 10]);
            adicionarAbaSegura(wb, ws2, 'Tipos de Valor CNPJ');
        }

        if (dados.abaTrabsFgts.length > 3) {
            const ws3 = XLSX.utils.aoa_to_sheet(dados.abaTrabsFgts);
            aplicarFormatacaoPlanilha(ws3, dados.abaTrabsFgts, [7, 8, 9, 10]);
            adicionarAbaSegura(wb, ws3, 'FGTS Trabalhadores');
        }

        if (dados.abaConsignado.length > 3) {
            const ws4 = XLSX.utils.aoa_to_sheet(dados.abaConsignado);
            aplicarFormatacaoPlanilha(ws4, dados.abaConsignado, [7]);
            adicionarAbaSegura(wb, ws4, 'Consignado por CNPJ');
        }

        if (dados.abaContratos.length > 3) {
            const ws5 = XLSX.utils.aoa_to_sheet(dados.abaContratos);
            aplicarFormatacaoPlanilha(ws5, dados.abaContratos, [8]);
            adicionarAbaSegura(wb, ws5, 'Contratos Consignado');
        }

        if (dados.abaPendencias.length > 0) {
            const ws6 = XLSX.utils.aoa_to_sheet(dados.abaPendencias);
            aplicarFormatacaoPlanilha(ws6, dados.abaPendencias, [4]);
            adicionarAbaSegura(wb, ws6, 'Pendências CNPJ');
        }

        const numGuia = rateio.meta?.numeroGuia ? `_${rateio.meta.numeroGuia}` : '';
        XLSX.writeFile(wb, `rateio_fgts_cnpj${numGuia}.xlsx`);
    }

    function descreverCategoriaFgts(codigo) {
        const mapa = {
            '101': '101 - Empregado Geral (CLT)',
            '102': '102 - Trabalhador Rural',
            '103': '103 - Aprendiz',
            '104': '104 - Doméstico',
            '105': '105 - Contrato a Termo',
            '106': '106 - Trabalhador Temporário',
            '111': '111 - Contrato Intermitente',
            '721': '721 - Diretor não Empregado (c/ FGTS)'
        };
        return mapa[String(codigo || '')] || (codigo ? `Categoria ${codigo}` : '-');
    }

    function traduzirStatusConferencia(status) {
        const mapa = {
            conferido: 'Conferido 100% com a Guia',
            parcial_fgts_ok: 'FGTS Conferido (sem Consignado)',
            pendente_alocacao: 'Pendente de definição de CNPJ',
            divergente: 'Divergência de valores com a Guia',
            parcial: 'Rateio parcial'
        };
        return mapa[status] || status || '-';
    }

    function criarLayoutTabelaLimpo() {
        return {
            hLineWidth: (i, node) => (i === 0 || i === 1 || i === node.table.body.length ? 0.75 : 0.4),
            vLineWidth: () => 0,
            hLineColor: (i) => (i <= 1 ? '#94a3b8' : '#e2e8f0'),
            paddingLeft: () => 4,
            paddingRight: () => 4,
            paddingTop: () => 3.5,
            paddingBottom: () => 3.5
        };
    }

    function construirDocDefinitionPdf(rateio) {
        if (!rateio || !Array.isArray(rateio.estabelecimentos)) {
            throw new Error('Nenhum dado de rateio disponível para gerar PDF.');
        }

        const meta = rateio.meta || {};
        const tot = rateio.totais || {};
        const conf = rateio.conferencia || {};
        const geradoEm = new Date().toLocaleString('pt-BR');
        const layoutTabela = criarLayoutTabelaLimpo();

        const linhaDivisoria = (largura = 778, margem = [0, 6, 0, 10]) => ({
            canvas: [{ type: 'line', x1: 0, y1: 0, x2: largura, y2: 0, lineWidth: 0.6, lineColor: '#cbd5e1' }],
            margin: margem
        });

        const arquivosCarregados = [
            meta.temGfd ? 'GFD' : null,
            meta.temDetalheFgts ? 'Detalhe FGTS' : null,
            meta.temDetalheConsignado ? 'Detalhe Consignado' : null
        ].filter(Boolean).join(' + ') || '-';

        const content = [
            { text: 'Rateio do FGTS Digital por CNPJ', style: 'titulo' },
            {
                text: `Relatório analítico e consolidado por estabelecimento (CNPJ) • Gerado em ${geradoEm}`,
                style: 'subtitulo'
            },
            linhaDivisoria(778, [0, 2, 0, 8]),
            {
                table: {
                    widths: ['auto', '*', 'auto', '*'],
                    body: [
                        [
                            { text: 'Empregador:', style: 'metaLabel' },
                            { text: `${meta.empregador || '-'} — ${meta.nomeEmpregador || '-'}`, style: 'metaValor' },
                            { text: 'Número da Guia:', style: 'metaLabel' },
                            { text: String(meta.numeroGuia || '-'), style: 'metaValor', bold: true }
                        ],
                        [
                            { text: 'Competência:', style: 'metaLabel' },
                            { text: `${meta.competencia || '-'}${meta.tag ? ` (${meta.tag})` : ''}`, style: 'metaValor' },
                            { text: 'Vencimento:', style: 'metaLabel' },
                            { text: String(meta.vencimento || '-'), style: 'metaValor' }
                        ],
                        [
                            { text: 'Documentos Lidos:', style: 'metaLabel' },
                            { text: arquivosCarregados, style: 'metaValor' },
                            { text: 'Status Conferência:', style: 'metaLabel' },
                            { text: traduzirStatusConferencia(conf.status), style: 'metaValor', bold: true }
                        ]
                    ]
                },
                layout: 'noBorders',
                margin: [0, 0, 0, 10]
            }
        ];

        // 1. Quadro de Conferência Detalhada com a Guia (GFD)
        if (conf.guiaReferencia > 0 || conf.fgtsReferencia > 0) {
            content.push({ text: '1. Conferência Geral com a Guia (GFD)', style: 'secao' });
            content.push({
                table: {
                    headerRows: 1,
                    dontBreakRows: true,
                    widths: ['*', 'auto', 'auto', 'auto'],
                    body: [
                        [
                            { text: 'Componente da Guia', style: 'th' },
                            { text: 'Referência Guia (R$)', style: 'thRight' },
                            { text: 'Total Rateado (R$)', style: 'thRight' },
                            { text: 'Diferença (R$)', style: 'thRight' }
                        ],
                        [
                            { text: 'FGTS (Mensal + 13º + Rescisório + Ind. Compensatória + Encargos)', fontSize: 8 },
                            { text: formatarMoeda(conf.fgtsReferencia), alignment: 'right', fontSize: 8 },
                            { text: formatarMoeda(tot.fgtsRateado), alignment: 'right', fontSize: 8 },
                            { text: formatarMoeda(conf.diferencaFgts), alignment: 'right', fontSize: 8 }
                        ],
                        [
                            { text: 'Consignado (eConsignado na Guia)', fontSize: 8 },
                            { text: formatarMoeda(conf.consignadoReferencia), alignment: 'right', fontSize: 8 },
                            { text: formatarMoeda(tot.consignadoAlocado), alignment: 'right', fontSize: 8 },
                            { text: formatarMoeda(conf.diferencaConsignado), alignment: 'right', fontSize: 8 }
                        ],
                        [
                            { text: 'TOTAL GERAL DA GUIA', bold: true, fontSize: 8.5 },
                            { text: formatarMoeda(conf.guiaReferencia), alignment: 'right', bold: true, fontSize: 8.5 },
                            { text: formatarMoeda(tot.geralRateado), alignment: 'right', bold: true, fontSize: 8.5 },
                            { text: formatarMoeda(conf.diferencaGuia), alignment: 'right', bold: true, fontSize: 8.5 }
                        ]
                    ]
                },
                layout: layoutTabela,
                margin: [0, 0, 0, 12]
            });
        }

        // 2. Quadro Consolidado do Rateio por CNPJ
        content.push({ text: '2. Quadro Consolidado do Rateio por CNPJ (Estabelecimento)', style: 'secao' });
        const totalRescIndGeral = (tot.fgtsRescisorio || 0) + (tot.indCompensatoria || 0) + (tot.fgtsProcesso || 0);
        content.push({
            table: {
                headerRows: 1,
                dontBreakRows: true,
                widths: [95, 32, 64, 62, 54, 48, 62, 56, 62, 68, 36],
                body: [
                    [
                        { text: 'CNPJ Estabelecimento', style: 'thSmall' },
                        { text: 'Trab.', style: 'thSmallRight' },
                        { text: 'Base FGTS (R$)', style: 'thSmallRight' },
                        { text: 'FGTS Mensal (R$)', style: 'thSmallRight' },
                        { text: 'Resc./Ind. (R$)', style: 'thSmallRight' },
                        { text: 'Encargos (R$)', style: 'thSmallRight' },
                        { text: 'Total FGTS (R$)', style: 'thSmallRight' },
                        { text: 'Consig. (Trab/Ctr)', style: 'thSmallRight' },
                        { text: 'Consignado (R$)', style: 'thSmallRight' },
                        { text: 'Total CNPJ (R$)', style: 'thSmallRight' },
                        { text: '%', style: 'thSmallRight' }
                    ],
                    ...rateio.estabelecimentos.map((e) => {
                        const rescInd = (e.fgtsRescisorio || 0) + (e.indCompensatoria || 0) + (e.fgtsProcesso || 0);
                        return [
                            { text: String(e.cnpj || '-'), fontSize: 7.5, bold: true },
                            { text: String(e.qtdTrabalhadoresFgts ?? 0), alignment: 'right', fontSize: 7.5 },
                            { text: formatarMoeda(e.baseFgts), alignment: 'right', fontSize: 7.5 },
                            { text: formatarMoeda(e.fgtsMensal), alignment: 'right', fontSize: 7.5 },
                            { text: formatarMoeda(rescInd), alignment: 'right', fontSize: 7.5 },
                            { text: formatarMoeda(e.encargosFgts), alignment: 'right', fontSize: 7.5 },
                            { text: formatarMoeda(e.totalFgts), alignment: 'right', fontSize: 7.5, bold: true },
                            { text: `${e.qtdTrabalhadoresConsignado ?? 0} / ${e.qtdContratosConsignado ?? 0}`, alignment: 'right', fontSize: 7.5 },
                            { text: formatarMoeda(e.totalConsignado), alignment: 'right', fontSize: 7.5, bold: true },
                            { text: formatarMoeda(e.totalRateado), alignment: 'right', fontSize: 7.5, bold: true },
                            { text: `${Number(e.percentualTotal || 0).toFixed(2)}%`, alignment: 'right', fontSize: 7.5 }
                        ];
                    }),
                    [
                        { text: `TOTAL (${tot.qtdEstabelecimentos || 0} CNPJs)`, bold: true, fontSize: 8 },
                        { text: String(tot.qtdTrabalhadoresFgts ?? 0), alignment: 'right', bold: true, fontSize: 8 },
                        { text: formatarMoeda(tot.baseFgts), alignment: 'right', bold: true, fontSize: 8 },
                        { text: formatarMoeda(tot.fgtsMensal), alignment: 'right', bold: true, fontSize: 8 },
                        { text: formatarMoeda(totalRescIndGeral), alignment: 'right', bold: true, fontSize: 8 },
                        { text: formatarMoeda(tot.encargosFgts), alignment: 'right', bold: true, fontSize: 8 },
                        { text: formatarMoeda(tot.fgtsRateado), alignment: 'right', bold: true, fontSize: 8 },
                        { text: `${tot.qtdTrabalhadoresConsignadoAlocados ?? 0} / ${tot.qtdContratosConsignadoAlocados ?? 0}`, alignment: 'right', bold: true, fontSize: 8 },
                        { text: formatarMoeda(tot.consignadoAlocado), alignment: 'right', bold: true, fontSize: 8 },
                        { text: formatarMoeda(tot.geralRateado), alignment: 'right', bold: true, fontSize: 8 },
                        { text: '100,00%', alignment: 'right', bold: true, fontSize: 8 }
                    ]
                ]
            },
            layout: layoutTabela,
            margin: [0, 0, 0, 14]
        });

        // 3. Detalhamento Completo por CNPJ (Composição FGTS + Categorias + Consignado com Contratos + Trabalhadores FGTS)
        content.push({ text: '3. Detalhamento Analítico por CNPJ', style: 'secao', pageBreak: 'before' });

        rateio.estabelecimentos.forEach((e, idxEstab) => {
            if (idxEstab > 0) {
                content.push(linhaDivisoria(778, [0, 8, 0, 10]));
            }

            content.push({
                text: `Estabelecimento ${String(e.cnpj || '-')} — Total a Pagar: R$ ${formatarMoeda(e.totalRateado)} (${Number(e.percentualTotal || 0).toFixed(2)}% da guia)`,
                style: 'subsecao'
            });
            content.push({
                text: `Base FGTS: R$ ${formatarMoeda(e.baseFgts)}  |  FGTS na Guia: R$ ${formatarMoeda(e.totalFgts)} (${e.qtdTrabalhadoresFgts ?? 0} trab.)  |  Consignado: R$ ${formatarMoeda(e.totalConsignado)} (${e.qtdTrabalhadoresConsignado ?? 0} trab., ${e.qtdContratosConsignado ?? 0} contratos)`,
                style: 'resumoLinha'
            });

            // 3.1 Tipos de Valor do FGTS
            if (Array.isArray(e.tiposValor) && e.tiposValor.length > 0) {
                content.push({ text: 'Composição do FGTS por Tipo de Valor', style: 'rotuloTabela' });
                content.push({
                    table: {
                        headerRows: 1,
                        dontBreakRows: true,
                        widths: ['*', 38, 72, 72, 64, 58, 56, 72],
                        body: [
                            [
                                { text: 'Tipo de Valor (FGTS)', style: 'thSmall' },
                                { text: 'Trab.', style: 'thSmallRight' },
                                { text: 'Base (R$)', style: 'thSmallRight' },
                                { text: 'FGTS Mensal (R$)', style: 'thSmallRight' },
                                { text: 'Rescisório (R$)', style: 'thSmallRight' },
                                { text: 'Ind. Comp. (R$)', style: 'thSmallRight' },
                                { text: 'Encargos (R$)', style: 'thSmallRight' },
                                { text: 'Total FGTS (R$)', style: 'thSmallRight' }
                            ],
                            ...e.tiposValor.map((tv) => [
                                { text: String(tv.tipoValor || '-'), fontSize: 7.5 },
                                { text: String(tv.qtdTrabalhadores ?? 0), alignment: 'right', fontSize: 7.5 },
                                { text: formatarMoeda(tv.base), alignment: 'right', fontSize: 7.5 },
                                { text: formatarMoeda(tv.fgtsMensal), alignment: 'right', fontSize: 7.5 },
                                { text: formatarMoeda(tv.fgtsRescisorio), alignment: 'right', fontSize: 7.5 },
                                { text: formatarMoeda(tv.indCompensatoria), alignment: 'right', fontSize: 7.5 },
                                { text: formatarMoeda(tv.encargos), alignment: 'right', fontSize: 7.5 },
                                { text: formatarMoeda(tv.total), alignment: 'right', bold: true, fontSize: 7.5 }
                            ])
                        ]
                    },
                    layout: layoutTabela,
                    margin: [0, 0, 0, 8]
                });
            }

            // 3.2 Relação de Categorias (quando presente no PDF)
            if (Array.isArray(e.categorias) && e.categorias.length > 0) {
                content.push({ text: 'Distribuição por Categoria eSocial', style: 'rotuloTabela' });
                content.push({
                    table: {
                        headerRows: 1,
                        dontBreakRows: true,
                        widths: ['*', 50, 85, 85],
                        body: [
                            [
                                { text: 'Categoria', style: 'thSmall' },
                                { text: 'Trab.', style: 'thSmallRight' },
                                { text: 'Base Remuneração (R$)', style: 'thSmallRight' },
                                { text: 'Total FGTS (R$)', style: 'thSmallRight' }
                            ],
                            ...e.categorias.map((cat) => [
                                { text: descreverCategoriaFgts(cat.categoria), fontSize: 7.5 },
                                { text: String(cat.qtdTrabalhadores ?? 0), alignment: 'right', fontSize: 7.5 },
                                { text: formatarMoeda(cat.base), alignment: 'right', fontSize: 7.5 },
                                { text: formatarMoeda(cat.total), alignment: 'right', bold: true, fontSize: 7.5 }
                            ])
                        ]
                    },
                    layout: layoutTabela,
                    margin: [0, 0, 0, 8]
                });
            }

            // 3.3 Trabalhadores e Contratos de Consignado vinculados ao CNPJ
            if (Array.isArray(e.trabalhadoresConsignado) && e.trabalhadoresConsignado.length > 0) {
                content.push({
                    text: `Trabalhadores com Consignado neste CNPJ (${e.trabalhadoresConsignado.length} trab. • ${e.qtdContratosConsignado ?? 0} contratos)`,
                    style: 'rotuloTabela'
                });
                content.push({
                    table: {
                        headerRows: 1,
                        dontBreakRows: true,
                        widths: [145, 70, 62, '*', 64],
                        body: [
                            [
                                { text: 'Trabalhador', style: 'thSmall' },
                                { text: 'CPF', style: 'thSmall' },
                                { text: 'Vínculo', style: 'thSmall' },
                                { text: 'Contratos (Nº / Banco / Valor)', style: 'thSmall' },
                                { text: 'Consignado (R$)', style: 'thSmallRight' }
                            ],
                            ...e.trabalhadoresConsignado.map((tc) => {
                                const contratosTxt = (tc.contratos || [])
                                    .map((ct) => `${ct.numeroContrato} (Bco ${ct.instituicaoFinanceira}: R$ ${formatarMoeda(ct.valor)})`)
                                    .join(' | ');
                                return [
                                    { text: String(tc.nome || '-'), fontSize: 7.5 },
                                    { text: String(tc.cpf || '-'), fontSize: 7.5 },
                                    { text: String(traduzirOrigemVinculo(tc.origemVinculo) || '-'), fontSize: 7.5 },
                                    { text: contratosTxt || `${tc.qtdContratos ?? 0} contrato(s)`, fontSize: 7, color: '#475569' },
                                    { text: formatarMoeda(tc.total), alignment: 'right', bold: true, fontSize: 7.5 }
                                ];
                            }),
                            [
                                { text: 'SUBTOTAL CONSIGNADO DO ESTABELECIMENTO', colSpan: 4, bold: true, fontSize: 7.5 },
                                {}, {}, {},
                                { text: formatarMoeda(e.totalConsignado), alignment: 'right', bold: true, fontSize: 7.5 }
                            ]
                        ]
                    },
                    layout: layoutTabela,
                    margin: [0, 0, 0, 8]
                });
            }

            // 3.4 Relação de Trabalhadores FGTS deste CNPJ
            if (Array.isArray(e.trabalhadoresFgts) && e.trabalhadoresFgts.length > 0) {
                content.push({
                    text: `Relação de Trabalhadores — FGTS neste CNPJ (${e.trabalhadoresFgts.length})`,
                    style: 'rotuloTabela'
                });
                content.push({
                    table: {
                        headerRows: 1,
                        dontBreakRows: true,
                        widths: ['*', 105, 68, 28, 46, 62, 56, 48, 56],
                        body: [
                            [
                                { text: 'Trabalhador', style: 'thSmall' },
                                { text: 'Matrícula', style: 'thSmall' },
                                { text: 'CPF', style: 'thSmall' },
                                { text: 'Cat.', style: 'thSmall' },
                                { text: 'Tipo', style: 'thSmall' },
                                { text: 'Base (R$)', style: 'thSmallRight' },
                                { text: 'FGTS (R$)', style: 'thSmallRight' },
                                { text: 'Encargos', style: 'thSmallRight' },
                                { text: 'Total (R$)', style: 'thSmallRight' }
                            ],
                            ...e.trabalhadoresFgts.map((tf) => [
                                { text: String(tf.nome || '-'), fontSize: 7 },
                                { text: String(tf.matricula || '-'), fontSize: 6.5, color: '#475569' },
                                { text: String(tf.cpf || '-'), fontSize: 7 },
                                { text: String(tf.categoria || '-'), fontSize: 7 },
                                { text: String(tf.tipoDeposito || '-'), fontSize: 7 },
                                { text: formatarMoeda(tf.base), alignment: 'right', fontSize: 7 },
                                { text: formatarMoeda(tf.fgts), alignment: 'right', fontSize: 7 },
                                { text: formatarMoeda(tf.encargos || 0), alignment: 'right', fontSize: 7 },
                                { text: formatarMoeda(tf.totalLinha ?? tf.fgts), alignment: 'right', bold: true, fontSize: 7 }
                            ]),
                            [
                                { text: 'SUBTOTAL FGTS DO ESTABELECIMENTO', colSpan: 5, bold: true, fontSize: 7.5 },
                                {}, {}, {}, {},
                                { text: formatarMoeda(e.baseFgts), alignment: 'right', bold: true, fontSize: 7.5 },
                                { text: formatarMoeda(e.totalFgts - e.encargosFgts), alignment: 'right', bold: true, fontSize: 7.5 },
                                { text: formatarMoeda(e.encargosFgts), alignment: 'right', bold: true, fontSize: 7.5 },
                                { text: formatarMoeda(e.totalFgts), alignment: 'right', bold: true, fontSize: 7.5 }
                            ]
                        ]
                    },
                    layout: layoutTabela,
                    margin: [0, 0, 0, 10]
                });
            }
        });

        if (Array.isArray(rateio.pendenciasConsignado) && rateio.pendenciasConsignado.length > 0) {
            content.push({ text: '4. Pendências de Consignado (Sem CNPJ Definido)', style: 'secao', pageBreak: 'before' });
            content.push({
                table: {
                    headerRows: 1,
                    dontBreakRows: true,
                    widths: ['*', 75, 45, '*', 70],
                    body: [
                        [
                            { text: 'Trabalhador', style: 'thSmall' },
                            { text: 'CPF', style: 'thSmall' },
                            { text: 'Contratos', style: 'thSmallRight' },
                            { text: 'Motivo', style: 'thSmall' },
                            { text: 'Valor (R$)', style: 'thSmallRight' }
                        ],
                        ...rateio.pendenciasConsignado.map((p) => [
                            { text: String(p.nome || '-'), fontSize: 7.5 },
                            { text: String(p.cpf || '-'), fontSize: 7.5 },
                            { text: String(p.qtdContratos ?? 0), alignment: 'right', fontSize: 7.5 },
                            { text: String(traduzirMotivoPendencia(p.motivo) || '-'), fontSize: 7.5 },
                            { text: formatarMoeda(p.total), alignment: 'right', bold: true, fontSize: 7.5 }
                        ])
                    ]
                },
                layout: layoutTabela,
                margin: [0, 0, 0, 12]
            });
        }

        return {
            pageSize: 'A4',
            pageOrientation: 'landscape',
            pageMargins: [32, 28, 32, 34],
            defaultStyle: { fontSize: 8.5, color: '#1e293b' },
            footer: (currentPage, pageCount) => ({
                columns: [
                    {
                        text: `Guia ${meta.numeroGuia || '-'} • ${meta.nomeEmpregador || meta.empregador || ''}`,
                        fontSize: 7.5,
                        color: '#64748b'
                    },
                    {
                        text: `Página ${currentPage} de ${pageCount}`,
                        alignment: 'right',
                        fontSize: 7.5,
                        color: '#64748b'
                    }
                ],
                margin: [32, 8, 32, 0]
            }),
            styles: {
                titulo: { fontSize: 14, bold: true, color: '#0f172a', margin: [0, 0, 0, 2] },
                subtitulo: { fontSize: 8.5, color: '#475569', margin: [0, 0, 0, 4] },
                metaLabel: { fontSize: 8, bold: true, color: '#475569', margin: [0, 1, 6, 1] },
                metaValor: { fontSize: 8, color: '#0f172a', margin: [0, 1, 10, 1] },
                secao: { fontSize: 11, bold: true, color: '#0f172a', margin: [0, 4, 0, 6] },
                subsecao: { fontSize: 10, bold: true, color: '#0f172a', margin: [0, 4, 0, 2] },
                resumoLinha: { fontSize: 8, color: '#475569', margin: [0, 0, 0, 6] },
                rotuloTabela: { fontSize: 8.2, bold: true, color: '#334155', margin: [0, 2, 0, 3] },
                th: { bold: true, fontSize: 8, color: '#334155', fillColor: '#f8fafc' },
                thRight: { bold: true, fontSize: 8, color: '#334155', fillColor: '#f8fafc', alignment: 'right' },
                thSmall: { bold: true, fontSize: 7.2, color: '#334155', fillColor: '#f8fafc' },
                thSmallRight: { bold: true, fontSize: 7.2, color: '#334155', fillColor: '#f8fafc', alignment: 'right' }
            },
            content
        };
    }

    function obterPdfMakeGlobal() {
        const g = typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : {});
        const pdfMakeObj = g.pdfMake || (typeof pdfMake !== 'undefined' ? pdfMake : null);
        if (pdfMakeObj && (!pdfMakeObj.vfs || Object.keys(pdfMakeObj.vfs).length === 0)) {
            const vfsFallback = g.pdfFonts && g.pdfFonts.pdfMake && g.pdfFonts.pdfMake.vfs;
            if (vfsFallback) {
                pdfMakeObj.vfs = vfsFallback;
            }
        }
        return pdfMakeObj;
    }

    function dispararDownloadBlob(blob, nomeArquivo) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = nomeArquivo;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        setTimeout(() => {
            if (link.parentNode) {
                link.parentNode.removeChild(link);
            }
            URL.revokeObjectURL(url);
        }, 1500);
    }

    async function exportarPdfRateio(rateio) {
        const pdfMakeObj = obterPdfMakeGlobal();
        if (!pdfMakeObj || typeof pdfMakeObj.createPdf !== 'function') {
            throw new Error('Biblioteca pdfMake ainda não carregada. Tente novamente em instantes.');
        }

        const numGuia = rateio.meta?.numeroGuia ? `_${rateio.meta.numeroGuia}` : '';
        const nomeArquivo = `rateio_fgts_cnpj${numGuia}.pdf`;
        const docDefinition = construirDocDefinitionPdf(rateio);
        const pdfDoc = pdfMakeObj.createPdf(docDefinition);

        if (typeof document !== 'undefined' && typeof pdfDoc.getBlob === 'function') {
            await new Promise((resolve, reject) => {
                try {
                    pdfDoc.getBlob((blob) => {
                        try {
                            dispararDownloadBlob(blob, nomeArquivo);
                            resolve();
                        } catch (err) {
                            reject(err);
                        }
                    });
                } catch (err) {
                    reject(err);
                }
            });
            return;
        }

        pdfDoc.download(nomeArquivo);
    }

    return {
        traduzirOrigemVinculo,
        traduzirMotivoPendencia,
        construirDadosAbasExcel,
        construirDocDefinitionPdf,
        exportarExcelRateio,
        exportarPdfRateio
    };
}));
