// js/pdf-generators/estabilidade-pdf.js
//
// Relatório PDF minimalista (padrão Markdown limpo: fundo branco, tipografia neutra,
// bordas finas, sem adornos visuais excessivos) via pdfMake.

export function gerarPDFEstabilidade(resultado, opcoes = {}) {
    const moeda = (v) => `R$ ${(Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const dataBR = (d) => d ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : 'Não informada';

    const p = resultado.parametros;
    const ehComercial = p.criterioPadrao === 'comercial';
    const sel = ehComercial ? resultado.comercial : resultado.corridos;
    const labelCriterio = ehComercial ? 'Base Comercial' : 'Dias Corridos';

    const linhasMeses = resultado.meses.map((m) => [
        m.label,
        `${String(m.diaInicio).padStart(2, '0')} a ${String(m.diaFim).padStart(2, '0')}`,
        { text: String(ehComercial ? m.diasComerciais : m.diasCorridos), alignment: 'right' },
        { text: m.avo ? '1/12' : '0/12', alignment: 'center' }
    ]);

    const linhasFerias = (resultado.memoriaFerias || []).map((pa) => [
        `${dataBR(pa.inicio)} a ${dataBR(pa.fim)}`,
        { text: `${pa.avosNaRescisao}/12`, alignment: 'center' },
        { text: `${pa.avosNoFim}/12`, alignment: 'center' },
        { text: `+${pa.avosIndenizados}/12`, alignment: 'center', bold: true },
        pa.observacao
    ]);

    const docDefinition = {
        pageSize: 'A4',
        pageMargins: [40, 42, 40, 42],
        content: [
            { text: 'Memória de Cálculo — Indenização de Estabilidade Provisória', style: 'titulo' },
            {
                text: `Emitido em ${new Date().toLocaleDateString('pt-BR')} · Base legal: Súmulas 348 e 396 do TST, art. 477 § 6º da CLT`,
                style: 'subtitulo'
            },

            { text: '1. Parâmetros da Simulação', style: 'secao' },
            {
                table: {
                    widths: [180, '*'],
                    body: [
                        [{ text: 'Salário mensal', bold: true }, moeda(p.salarioMensal)],
                        [{ text: 'Médias adicionais / comissões', bold: true }, moeda(p.mediasAdicionais)],
                        [{ text: 'Base salarial total', bold: true }, moeda(p.baseSalarial)],
                        [{ text: 'Valor diário (Base ÷ 30)', bold: true }, `${moeda(p.valorDiarioArredondado)} (exato: ${p.valorDiarioExato.toFixed(5).replace('.', ',')})`],
                        [{ text: 'Data de admissão', bold: true }, p.dataAdmissao ? dataBR(p.dataAdmissao) : 'Não informada (avos de férias pelo mês civil)'],
                        [{ text: 'Data da rescisão', bold: true }, dataBR(p.dataRescisao)],
                        [{ text: 'Início da indenização', bold: true }, dataBR(p.inicioIndenizacao)],
                        [{ text: 'Período de estabilidade', bold: true }, `${dataBR(p.dataInicioEstabilidade)} a ${dataBR(p.dataFimEstabilidade)}`],
                        [{ text: 'Tipo de aviso prévio', bold: true }, p.tipoAvisoPrevio === 'indenizado' ? 'Indenizado (não abate estabilidade — Súmula 348 TST)' : 'Trabalhado'],
                        [{ text: 'Regras aplicadas (CCT)', bold: true }, `${p.incluirReflexos ? 'Com reflexos (13º, férias + 1/3)' : 'Sem reflexos'} · ${p.incluirFgts ? 'Com FGTS 8% + multa 40%' : 'Sem FGTS + multa 40%'}`],
                        [{ text: 'Prazo legal de pagamento', bold: true }, `${dataBR(p.prazoPagamento)} (10 dias corridos — art. 477, § 6º, CLT)`]
                    ]
                },
                layout: 'lightHorizontalLines',
                margin: [0, 4, 0, 12]
            },

            { text: '2. Memória de Cálculo — Indenização de Estabilidade', style: 'secao' },
            {
                table: {
                    widths: ['*', 120],
                    body: [
                        [
                            { text: 'Rubrica', bold: true, fillColor: '#f1f5f9' },
                            { text: `${labelCriterio}\n(${sel.dias} dias)`, bold: true, alignment: 'right', fillColor: '#f1f5f9' }
                        ],
                        ['Salários do período restante', { text: moeda(sel.salarios), alignment: 'right' }],
                        [`13º salário proporcional (${resultado.avos13}/12)`, { text: moeda(sel.decimoTerceiro), alignment: 'right' }],
                        [`Férias proporcionais (${resultado.avosFerias}/12)`, { text: moeda(sel.ferias), alignment: 'right' }],
                        ['1/3 constitucional sobre férias', { text: moeda(sel.tercoFerias), alignment: 'right' }],
                        [
                            { text: 'Subtotal da Indenização', bold: true },
                            { text: moeda(sel.subtotalIndenizacao), bold: true, alignment: 'right' }
                        ],
                        ['FGTS (8%) sobre estabilidade', { text: moeda(sel.fgts), alignment: 'right' }],
                        ['Multa 40% FGTS (estabilidade)', { text: moeda(sel.multa40), alignment: 'right' }],
                        [
                            { text: 'Total Geral (com FGTS + 40%)', bold: true, fillColor: '#f1f5f9' },
                            { text: moeda(sel.totalGeral), bold: true, alignment: 'right', fillColor: '#f1f5f9' }
                        ]
                    ]
                },
                layout: 'lightHorizontalLines',
                margin: [0, 4, 0, 12]
            },

            ...(linhasMeses.length > 0 ? [
                { text: '3. Apuração Mês a Mês (Dias e Avos)', style: 'secao' },
                {
                    table: {
                        widths: [75, '*', 90, 60],
                        body: [
                            [
                                { text: 'Competência', bold: true, fillColor: '#f1f5f9' },
                                { text: 'Intervalo', bold: true, fillColor: '#f1f5f9' },
                                { text: ehComercial ? 'Dias comerciais' : 'Dias corridos', bold: true, alignment: 'right', fillColor: '#f1f5f9' },
                                { text: 'Avo', bold: true, alignment: 'center', fillColor: '#f1f5f9' }
                            ],
                            ...linhasMeses
                        ]
                    },
                    layout: 'lightHorizontalLines',
                    margin: [0, 4, 0, 12]
                }
            ] : []),

            ...(linhasFerias.length > 0 ? [
                { text: '4. Memória de Cálculo — Período Aquisitivo de Férias', style: 'secao' },
                {
                    table: {
                        widths: [115, 62, 65, 62, '*'],
                        body: [
                            [
                                { text: 'Período aquisitivo', bold: true, fillColor: '#f1f5f9' },
                                { text: 'Até rescisão', bold: true, alignment: 'center', fillColor: '#f1f5f9' },
                                { text: 'Até fim estab.', bold: true, alignment: 'center', fillColor: '#f1f5f9' },
                                { text: 'Saldo inden.', bold: true, alignment: 'center', fillColor: '#f1f5f9' },
                                { text: 'Observação', bold: true, fillColor: '#f1f5f9' }
                            ],
                            ...linhasFerias
                        ]
                    },
                    layout: 'lightHorizontalLines',
                    margin: [0, 4, 0, 12]
                }
            ] : []),

            { text: `${linhasFerias.length > 0 ? '5' : '4'}. Alertas Legais`, style: 'secao' },
            {
                ul: [
                    'Aviso prévio indenizado não abate o período restante de estabilidade (Súmula 348 do TST). Ele é pago separadamente no TRCT.',
                    'As verbas rescisórias normais do TRCT (saldo de salário, aviso prévio proporcional Lei 12.506/2011, 13º, férias e FGTS/40% da conta vinculada) devem ser somadas separadamente.',
                    'A indenização substitutiva tem natureza indenizatória (Súmula 396, I, TST), não sofrendo retenção ordinária de INSS/IRRF.',
                    'A dispensa durante a estabilidade é passível de pedido de reintegração; para encerramento definitivo, recomenda-se acordo extrajudicial homologado (arts. 855-B a 855-D da CLT).'
                ],
                fontSize: 9,
                color: '#334155',
                margin: [0, 4, 0, 0]
            }
        ],
        styles: {
            titulo: { fontSize: 14, bold: true, color: '#0f172a', margin: [0, 0, 0, 2] },
            subtitulo: { fontSize: 8.5, color: '#64748b', margin: [0, 0, 0, 12] },
            secao: { fontSize: 10.5, bold: true, color: '#0f172a', margin: [0, 8, 0, 4] }
        },
        defaultStyle: { fontSize: 9, color: '#1e293b' }
    };

    const nomeArquivo = opcoes.nomeArquivo || `estabilidade-provisoria-${p.dataRescisao.toISOString().slice(0, 10)}.pdf`;
    window.pdfMake.createPdf(docDefinition).download(nomeArquivo);
}
