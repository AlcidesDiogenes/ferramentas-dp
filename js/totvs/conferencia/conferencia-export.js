// js/totvs/conferencia/conferencia-export.js
/**
 * Exportação da Conferência de Folha TOTVS para Excel (.xlsx) e PDF minimalista (pdfMake).
 */

function fmtMoeda(v) {
    return (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function exportarConferenciaExcel(resultado, nomeModelo = '2a_Parcela_13') {
    const XLSX = window.XLSX;
    if (!XLSX) {
        throw new Error('Biblioteca SheetJS (XLSX) não carregada.');
    }

    const wb = XLSX.utils.book_new();

    // Aba 1: Resumo
    const resumoRows = [
        ['Conferência de Folha TOTVS', nomeModelo],
        ['Grupo / Filial', `${resultado.meta?.grupoEmpresa || '-'} / ${resultado.meta?.filialNome || '-'}`],
        ['Competência / Dt.Ref', `${resultado.meta?.competencia || '-'} | ${resultado.meta?.dtRef || '-'}`],
        ['Encargos Detectados/Usados', `Empresa: ${resultado.parametrosEncargos.aliquotaInssEmpresa}% | Terceiros: ${resultado.parametrosEncargos.aliquotaTerceiros}% | RAT: ${resultado.parametrosEncargos.aliquotaRat}%`],
        [],
        ['KPI', 'Valor'],
        ['Total de Colaboradores', resultado.kpis.totalColaboradores],
        ['Aprovados (100% OK)', resultado.kpis.aprovados],
        ['Com Alertas', resultado.kpis.comAlertas],
        ['Com Erros', resultado.kpis.comErros],
        ['Total Proventos (R$)', resultado.kpis.proventos],
        ['Total Descontos (R$)', resultado.kpis.descontos],
        ['Total Líquido (R$)', resultado.kpis.liquido],
        ['Total INSS (R$)', resultado.kpis.inss],
        ['Total IRRF (R$)', resultado.kpis.irrf],
        ['Total FGTS (R$)', resultado.kpis.fgts],
        ['Total Dedução Maternidade E12 (R$)', resultado.kpis.deducaoMaternidade]
    ];
    const wsResumo = XLSX.utils.aoa_to_sheet(resumoRows);
    XLSX.utils.book_append_sheet(wb, wsResumo, 'Resumo');

    // Aba 2: Colaboradores
    const colabHeader = [
        'Matrícula', 'Nome', 'Situação', 'Admissão', 'Avos / Ref.',
        'Proventos (R$)', 'Descontos (R$)', 'Líquido (R$)',
        'INSS (R$)', 'IRRF (R$)', 'FGTS (R$)', 'Adiantamento (R$)',
        'Ded. Maternidade (R$)', 'Status', 'Erros', 'Alertas'
    ];
    const colabRows = resultado.colaboradores.map(c => [
        c.matricula,
        c.nome,
        c.sitFolha || c.situacao || '-',
        c.dataAdmissao || c.admissao || '-',
        c.avos,
        c.totalProventos,
        c.totalDescontos,
        c.liquido,
        c.inss,
        c.irrf,
        c.fgts,
        c.adiantamento || 0,
        c.deducaoMaternidade || 0,
        c.statusGeral.toUpperCase(),
        c.errosCount ?? c.checks.filter(ck => ck.status === 'erro').length,
        c.alertasCount ?? c.checks.filter(ck => ck.status === 'alerta').length
    ]);
    const wsColab = XLSX.utils.aoa_to_sheet([colabHeader, ...colabRows]);
    XLSX.utils.book_append_sheet(wb, wsColab, 'Colaboradores');

    // Aba 3: Ocorrências (Erros e Alertas)
    const ocorrenciasRows = [['Matrícula', 'Nome', 'Status', 'Regra', 'Esperado', 'Encontrado', 'Diferença', 'Detalhe']];
    for (const c of resultado.colaboradores) {
        for (const ck of c.checks) {
            if (ck.status !== 'ok') {
                ocorrenciasRows.push([
                    c.matricula, c.nome, ck.status.toUpperCase(),
                    ck.regra, ck.esperado, ck.encontrado, ck.diferenca, ck.mensagem
                ]);
            }
        }
    }
    const wsOcorr = XLSX.utils.aoa_to_sheet(ocorrenciasRows);
    XLSX.utils.book_append_sheet(wb, wsOcorr, 'Erros e Alertas');

    // Aba 4: Ausentes na Folha (se houver GPER080)
    if (resultado.ausentesNaFolha?.length > 0) {
        const ausHeader = ['Matrícula', 'Nome', 'Admissão', 'Média Pgto GPER080 (R$)', 'Adiantamento GPER080 (R$)'];
        const ausRows = resultado.ausentesNaFolha.map(a => [a.matricula, a.nome, a.admissao, a.mediaTotal, a.adiantamento]);
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([ausHeader, ...ausRows]), 'Ausentes na Folha');
    }

    const comp = resultado.meta?.competencia || 'totvs';
    XLSX.writeFile(wb, `Conferencia_TOTVS_${nomeModelo}_${comp}.xlsx`);
}

/**
 * Exportação em PDF minimalista (padrão Markdown limpo, sem adornos excessivos).
 */
export function exportarConferenciaPDF(resultado, nomeModelo = '2ª Parcela do 13º Salário') {
    const pdfMake = window.pdfMake;
    if (!pdfMake) {
        throw new Error('Biblioteca pdfMake não carregada.');
    }

    const ocorrencias = [];
    for (const c of resultado.colaboradores) {
        for (const ck of c.checks) {
            if (ck.status !== 'ok') {
                ocorrencias.push([
                    { text: c.matricula, fontSize: 8 },
                    { text: c.nome, fontSize: 8 },
                    { text: ck.status.toUpperCase(), fontSize: 8, bold: true },
                    { text: ck.regra, fontSize: 8 },
                    { text: ck.mensagem, fontSize: 8 }
                ]);
            }
        }
    }

    const docDefinition = {
        pageSize: 'A4',
        pageMargins: [32, 36, 32, 36],
        defaultStyle: { font: 'Roboto', fontSize: 9, color: '#111827' },
        content: [
            { text: `Relatório de Conferência TOTVS — ${nomeModelo}`, fontSize: 14, bold: true, margin: [0, 0, 0, 4] },
            {
                text: `Grupo/Filial: ${resultado.meta?.grupoEmpresa || '-'} / ${resultado.meta?.filialNome || '-'}   |   Competência: ${resultado.meta?.competencia || '-'}   |   Dt.Ref: ${resultado.meta?.dtRef || '-'}`,
                fontSize: 8.5,
                color: '#4b5563',
                margin: [0, 0, 0, 10]
            },
            { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 530, y2: 0, lineWidth: 0.75, lineColor: '#d1d5db' }], margin: [0, 0, 0, 10] },

            { text: '1. Resumo Consolidado', fontSize: 11, bold: true, margin: [0, 0, 0, 6] },
            {
                table: {
                    widths: ['*', 'auto', '*', 'auto'],
                    body: [
                        ['Colaboradores', String(resultado.kpis.totalColaboradores), 'Aprovados (OK)', String(resultado.kpis.aprovados)],
                        ['Com Alertas', String(resultado.kpis.comAlertas), 'Com Erros', String(resultado.kpis.comErros)],
                        ['Total Proventos', `R$ ${fmtMoeda(resultado.kpis.proventos)}`, 'Total Descontos', `R$ ${fmtMoeda(resultado.kpis.descontos)}`],
                        ['Líquido Total', `R$ ${fmtMoeda(resultado.kpis.liquido)}`, 'FGTS 13º Total', `R$ ${fmtMoeda(resultado.kpis.fgts)}`],
                        ['INSS 13º Total', `R$ ${fmtMoeda(resultado.kpis.inss)}`, 'Ded. Maternidade (E12)', `R$ ${fmtMoeda(resultado.kpis.deducaoMaternidade)}`]
                    ]
                },
                layout: 'lightHorizontalLines',
                margin: [0, 0, 0, 14]
            },

            { text: `2. Ocorrências Identificadas (${ocorrencias.length})`, fontSize: 11, bold: true, margin: [0, 0, 0, 6] },
            ocorrencias.length > 0
                ? {
                    table: {
                        headerRows: 1,
                        widths: [46, 110, 42, 115, '*'],
                        body: [
                            [
                                { text: 'Matr.', bold: true, fontSize: 8.5 },
                                { text: 'Colaborador', bold: true, fontSize: 8.5 },
                                { text: 'Tipo', bold: true, fontSize: 8.5 },
                                { text: 'Regra', bold: true, fontSize: 8.5 },
                                { text: 'Observação', bold: true, fontSize: 8.5 }
                            ],
                            ...ocorrencias
                        ]
                    },
                    layout: 'lightHorizontalLines'
                }
                : { text: 'Nenhuma divergência ou alerta encontrado nesta conferência.', italics: true, color: '#4b5563' }
        ]
    };

    const comp = resultado.meta?.competencia || 'totvs';
    pdfMake.createPdf(docDefinition).download(`Conferencia_TOTVS_${comp}.pdf`);
}
