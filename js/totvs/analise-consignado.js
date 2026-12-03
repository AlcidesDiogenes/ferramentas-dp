// js/totvs/analise-consignado.js
/**
 * Controlador da página Análise de Consignado de Folha (TOTVS / Protheus).
 * Lê o PDF da Folha Analítica (GPER106) preservando as coordenadas X/Y para isolar
 * a coluna DESCONTOS, identifica dinamicamente todas as rubricas de consignado
 * e realiza a conferência com o Total Empresa ao final do relatório.
 */
document.addEventListener('DOMContentLoaded', () => {
    const fileInput = document.getElementById('file-input-consignado');
    const uploadZone = document.getElementById('upload-zone-consignado');
    const listaArquivoEl = document.getElementById('lista-arquivo-consignado');
    const btnLimpar = document.getElementById('btn-limpar-arquivo');

    const metaSection = document.getElementById('meta-consignado-section');
    const metaFilial = document.getElementById('meta-filial');
    const metaEmissao = document.getElementById('meta-emissao');
    const metaTotalAnalisados = document.getElementById('meta-total-analisados');
    const metaQtdConsignado = document.getElementById('meta-qtd-consignado');

    const kpisSection = document.getElementById('kpis-consignado-section');
    const kpisGrid = document.getElementById('kpis-consignado-grid');

    const rubricasSection = document.getElementById('rubricas-consignado-section');
    const rubricasResumoMeta = document.getElementById('rubricas-resumo-meta');
    const tabelaRubricasBody = document.getElementById('tabela-rubricas-body');
    const tabelaRubricasFoot = document.getElementById('tabela-rubricas-foot');

    const colaboradoresSection = document.getElementById('colaboradores-consignado-section');
    const filtroRubrica = document.getElementById('filtro-rubrica');
    const filtroColaborador = document.getElementById('filtro-colaborador');
    const tabelaColabBody = document.getElementById('tabela-colaboradores-body');
    const tabelaColabFoot = document.getElementById('tabela-colaboradores-foot');

    const btnCopiarResumo = document.getElementById('btn-copiar-resumo');
    const btnExportarExcel = document.getElementById('btn-exportar-excel');
    const btnExportarPdf = document.getElementById('btn-exportar-pdf');

    let ultimoResultado = null;

    function formatarMoeda(valor) {
        return Number(valor || 0).toLocaleString('pt-BR', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function notificar(mensagem, tipo) {
        if (typeof window.showToast === 'function') {
            window.showToast(mensagem, tipo || 'info');
        } else {
            console.log(`[${tipo || 'info'}] ${mensagem}`);
        }
    }

    function criarKpiCard(titulo, valorTexto, detalhe, corDestaque) {
        const card = document.createElement('div');
        card.style.cssText = [
            'padding: 14px 16px',
            'border-radius: var(--borda-raio, 8px)',
            `border: 1px solid ${corDestaque || 'var(--cor-borda, #e2e8f0)'}`,
            'background-color: var(--cor-card-subtle-bg, #f8fafc)'
        ].join(';');

        const labelEl = document.createElement('div');
        labelEl.textContent = titulo;
        labelEl.style.cssText = 'font-size: 0.82rem; font-weight: 600; color: var(--cor-texto-secundario, #64748b); margin-bottom: 6px;';

        const valorEl = document.createElement('div');
        valorEl.textContent = valorTexto;
        valorEl.style.cssText = `font-size: 1.28rem; font-weight: 700; color: ${corDestaque || 'var(--cor-texto-principal, #1e293b)'};`;

        card.appendChild(labelEl);
        card.appendChild(valorEl);

        if (detalhe) {
            const detEl = document.createElement('div');
            detEl.textContent = detalhe;
            detEl.style.cssText = 'font-size: 0.78rem; color: var(--cor-texto-secundario, #64748b); margin-top: 4px;';
            card.appendChild(detEl);
        }

        return card;
    }

    async function extrairPaginasPdfComCoordenadas(file) {
        if (typeof pdfjsLib === 'undefined') {
            throw new Error('Biblioteca PDF.js ainda não carregada. Tente novamente em instantes.');
        }

        if (pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
            pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        }

        const buffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
        const paginas = [];

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
            const page = await pdf.getPage(pageNum);
            const textContent = await page.getTextContent();
            const items = [];
            for (const item of textContent.items) {
                const str = String(item.str || '').trim();
                if (!str) continue;
                items.push({
                    x: item.transform ? Number(item.transform[4] || 0) : 0,
                    y: item.transform ? Number(item.transform[5] || 0) : 0,
                    str
                });
            }
            paginas.push({ pageNum, items });
        }

        return paginas;
    }

    function renderizarKpis(res) {
        kpisGrid.innerHTML = '';
        const conf = res.conferenciaTotalEmpresa;

        kpisGrid.appendChild(
            criarKpiCard(
                'Total Descontado (Colaboradores)',
                `R$ ${formatarMoeda(res.totalGeral)}`,
                `${res.colaboradores.length} colaborador(es) com eConsignado`,
                'var(--cor-texto-link, #2563eb)'
            )
        );

        if (conf.encontrado) {
            const bateu = conf.status === 'ok';
            kpisGrid.appendChild(
                criarKpiCard(
                    'Total Empresa PDF (Descontos)',
                    `R$ ${formatarMoeda(conf.totalEmpresaPdf)}`,
                    bateu
                        ? 'Conferido 100% com a soma dos colaboradores'
                        : `Diferença de R$ ${formatarMoeda(conf.diferenca)}`,
                    bateu ? 'var(--cor-text-success, #16a34a)' : 'var(--cor-text-danger, #dc2626)'
                )
            );
        } else {
            kpisGrid.appendChild(
                criarKpiCard(
                    'Total Empresa PDF (Descontos)',
                    'Não localizado',
                    'Bloco Total Empresa não encontrado no PDF'
                )
            );
        }

        kpisGrid.appendChild(
            criarKpiCard(
                'Rubricas de Consignado',
                String(res.resumoRubricas.length),
                'Identificadas dinamicamente na coluna Descontos'
            )
        );

        kpisGrid.appendChild(
            criarKpiCard(
                'Colaboradores Analisados',
                String(res.meta.totalColaboradoresAnalisados),
                `${res.colaboradores.length} com desconto • ${Math.max(0, res.meta.totalColaboradoresAnalisados - res.colaboradores.length)} sem desconto`
            )
        );

        kpisSection.style.display = 'block';
    }

    function renderizarResumoRubricas(res) {
        tabelaRubricasBody.innerHTML = '';
        tabelaRubricasFoot.innerHTML = '';

        const conf = res.conferenciaTotalEmpresa;
        rubricasResumoMeta.textContent = `${res.resumoRubricas.length} rubrica(s) de consignado identificada(s) • Total: R$ ${formatarMoeda(res.totalGeral)}`;

        for (const r of res.resumoRubricas) {
            const tr = document.createElement('tr');
            const bateu = r.diferencaCentavos === 0;
            const temPdf = r.totalEmpresaPdf != null;

            let badgeHtml = '<span style="color: var(--cor-texto-secundario, #64748b);">-</span>';
            if (temPdf) {
                badgeHtml = bateu
                    ? '<span style="color: var(--cor-text-success, #16a34a); font-weight: 600;">✓ Conferido</span>'
                    : '<span style="color: var(--cor-text-danger, #dc2626); font-weight: 600;">✗ Divergente</span>';
            }

            tr.innerHTML = `
                <td><strong>${r.codigo}</strong></td>
                <td>${r.descricao}</td>
                <td style="text-align: right;">${r.quantidadeColaboradores}</td>
                <td style="text-align: right; font-variant-numeric: tabular-nums;">${formatarMoeda(r.totalCalculado)}</td>
                <td style="text-align: right; font-variant-numeric: tabular-nums;">${temPdf ? formatarMoeda(r.totalEmpresaPdf) : '-'}</td>
                <td style="text-align: right; font-variant-numeric: tabular-nums;">${r.diferenca != null ? formatarMoeda(r.diferenca) : '-'}</td>
                <td>${badgeHtml}</td>
            `;
            tabelaRubricasBody.appendChild(tr);
        }

        const trFoot = document.createElement('tr');
        trFoot.style.fontWeight = '700';
        trFoot.innerHTML = `
            <td colspan="2">TOTAL CONSOLIDADO</td>
            <td style="text-align: right;">${res.colaboradores.length}</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">${formatarMoeda(res.totalGeral)}</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">${conf.encontrado ? formatarMoeda(conf.totalEmpresaPdf) : '-'}</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">${conf.encontrado ? formatarMoeda(conf.diferenca) : '-'}</td>
            <td>${conf.encontrado ? (conf.status === 'ok' ? '✓ 100%' : '✗ Divergente') : '-'}</td>
        `;
        tabelaRubricasFoot.appendChild(trFoot);

        rubricasSection.style.display = 'block';
    }

    function popularSelectRubricas(res) {
        const valorAtual = filtroRubrica.value;
        filtroRubrica.innerHTML = '<option value="">Todas as rubricas</option>';
        for (const r of res.resumoRubricas) {
            const opt = document.createElement('option');
            opt.value = r.codigo;
            opt.textContent = `${r.codigo} - ${r.descricao}`;
            filtroRubrica.appendChild(opt);
        }
        if (valorAtual) filtroRubrica.value = valorAtual;
    }

    function renderizarColaboradores() {
        if (!ultimoResultado) return;

        const termo = (filtroColaborador.value || '').trim().toLowerCase();
        const rubricaSelecionada = filtroRubrica.value;

        const filtrados = ultimoResultado.colaboradores.filter((col) => {
            const bateTermo = !termo ||
                col.nome.toLowerCase().includes(termo) ||
                col.matricula.toLowerCase().includes(termo) ||
                col.centroCustoCodigo.toLowerCase().includes(termo) ||
                col.centroCustoDescricao.toLowerCase().includes(termo);

            const bateRubrica = !rubricaSelecionada ||
                col.descontos.some((d) => d.codigo === rubricaSelecionada);

            return bateTermo && bateRubrica;
        });

        tabelaColabBody.innerHTML = '';
        tabelaColabFoot.innerHTML = '';

        let somaFiltradaCentavos = 0;

        if (filtrados.length === 0) {
            const tr = document.createElement('tr');
            tr.innerHTML = '<td colspan="6" style="text-align: center; color: var(--cor-texto-secundario, #64748b); padding: 20px;">Nenhum colaborador encontrado para o filtro aplicado.</td>';
            tabelaColabBody.appendChild(tr);
        } else {
            for (const col of filtrados) {
                const descontosExibidos = rubricaSelecionada
                    ? col.descontos.filter((d) => d.codigo === rubricaSelecionada)
                    : col.descontos;

                const totalColabCentavos = descontosExibidos.reduce((acc, d) => acc + d.valorCentavos, 0);
                somaFiltradaCentavos += totalColabCentavos;

                const tr = document.createElement('tr');

                const tdFilial = document.createElement('td');
                tdFilial.textContent = col.filial || '-';

                const tdMat = document.createElement('td');
                tdMat.textContent = col.matricula;

                const tdNome = document.createElement('td');
                const strongNome = document.createElement('strong');
                strongNome.textContent = col.nome;
                tdNome.appendChild(strongNome);

                const tdCc = document.createElement('td');
                tdCc.textContent = col.centroCustoCodigo
                    ? `${col.centroCustoCodigo} - ${col.centroCustoDescricao}`
                    : '-';

                const tdRubricas = document.createElement('td');
                tdRubricas.innerHTML = descontosExibidos
                    .map((d) => `<div><span style="font-weight: 600;">${d.codigo}</span> ${d.descricao}: <span style="font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(d.valor)}</span></div>`)
                    .join('');

                const tdTotal = document.createElement('td');
                tdTotal.style.cssText = 'text-align: right; font-weight: 700; font-variant-numeric: tabular-nums;';
                tdTotal.textContent = formatarMoeda(totalColabCentavos / 100);

                tr.append(tdFilial, tdMat, tdNome, tdCc, tdRubricas, tdTotal);
                tabelaColabBody.appendChild(tr);
            }
        }

        const trFoot = document.createElement('tr');
        trFoot.style.fontWeight = '700';
        trFoot.innerHTML = `
            <td colspan="5">TOTAL (${filtrados.length} colaborador${filtrados.length === 1 ? '' : 'es'})</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(somaFiltradaCentavos / 100)}</td>
        `;
        tabelaColabFoot.appendChild(trFoot);

        colaboradoresSection.style.display = 'block';
    }

    function renderizarTudo(res) {
        ultimoResultado = res;
        metaFilial.textContent = res.meta.filial || '-';
        metaEmissao.textContent = res.meta.dataEmissao || '-';
        metaTotalAnalisados.textContent = String(res.meta.totalColaboradoresAnalisados);
        metaQtdConsignado.textContent = String(res.colaboradores.length);
        metaSection.style.display = 'block';
        btnLimpar.style.display = 'inline-flex';

        renderizarKpis(res);
        renderizarResumoRubricas(res);
        popularSelectRubricas(res);
        renderizarColaboradores();
    }

    function limparTudo() {
        ultimoResultado = null;
        if (fileInput) fileInput.value = '';
        if (listaArquivoEl) listaArquivoEl.innerHTML = '';
        metaSection.style.display = 'none';
        kpisSection.style.display = 'none';
        rubricasSection.style.display = 'none';
        colaboradoresSection.style.display = 'none';
        btnLimpar.style.display = 'none';
        filtroColaborador.value = '';
        filtroRubrica.value = '';
    }

    async function processarArquivoPdf(file) {
        if (!file) return;
        if (!file.name.toLowerCase().endsWith('.pdf')) {
            notificar('Selecione um arquivo .pdf válido.', 'error');
            return;
        }

        try {
            const paginas = await extrairPaginasPdfComCoordenadas(file);
            const resultado = window.TotvsConsignadoParser.parseFolhaAnaliticaPaginas(paginas);

            renderizarTudo(resultado);
            notificar('Folha Analítica processada com sucesso!', 'success');

            if (uploadZone) {
                uploadZone.dispatchEvent(new CustomEvent('uploader:complete', {
                    bubbles: true,
                    detail: {
                        fileName: file.name,
                        statusText: `✓ ${resultado.colaboradores.length} colaborador(es) • R$ ${formatarMoeda(resultado.totalGeral)}`,
                        isError: false
                    }
                }));
            }
        } catch (err) {
            console.error(err);
            notificar(err.message || 'Erro ao ler o PDF.', 'error');

            if (uploadZone) {
                uploadZone.dispatchEvent(new CustomEvent('uploader:complete', {
                    bubbles: true,
                    detail: {
                        fileName: file.name,
                        statusText: `✗ ${err.message || 'Erro ao processar PDF'}`,
                        isError: true
                    }
                }));
            }
        }
    }

    if (fileInput) {
        fileInput.addEventListener('change', (e) => {
            const file = e.target.files && e.target.files[0];
            if (file) processarArquivoPdf(file);
        });
    }

    if (btnLimpar) {
        btnLimpar.addEventListener('click', limparTudo);
    }

    if (filtroColaborador) {
        filtroColaborador.addEventListener('input', renderizarColaboradores);
    }

    if (filtroRubrica) {
        filtroRubrica.addEventListener('change', renderizarColaboradores);
    }

    if (btnCopiarResumo) {
        btnCopiarResumo.addEventListener('click', async () => {
            if (!ultimoResultado) return;
            const conf = ultimoResultado.conferenciaTotalEmpresa;
            const linhas = [
                `Análise de Consignado (TOTVS / Protheus)`,
                `Colaboradores com eConsignado: ${ultimoResultado.colaboradores.length}`,
                `Total Descontado (Colaboradores): R$ ${formatarMoeda(ultimoResultado.totalGeral)}`,
                conf.encontrado ? `Total Empresa PDF: R$ ${formatarMoeda(conf.totalEmpresaPdf)}` : 'Total Empresa PDF: Não localizado',
                conf.encontrado ? `Diferença: R$ ${formatarMoeda(conf.diferenca)}` : '',
                '',
                'Resumo por Rubrica:',
                ...ultimoResultado.resumoRubricas.map((r) => `- ${r.codigo} ${r.descricao}: R$ ${formatarMoeda(r.totalCalculado)} (${r.quantidadeColaboradores} colab.)`)
            ].filter(Boolean);

            try {
                await navigator.clipboard.writeText(linhas.join('\n'));
                notificar('Resumo copiado para a área de transferência!', 'success');
            } catch {
                notificar('Não foi possível copiar automaticamente.', 'error');
            }
        });
    }

    if (btnExportarExcel) {
        btnExportarExcel.addEventListener('click', () => {
            if (!ultimoResultado) return;
            try {
                window.TotvsConsignadoExport.exportarExcelConsignado(ultimoResultado);
                notificar('Planilha Excel gerada com sucesso!', 'success');
            } catch (err) {
                notificar(err.message || 'Erro ao exportar Excel.', 'error');
            }
        });
    }

    if (btnExportarPdf) {
        btnExportarPdf.addEventListener('click', () => {
            if (!ultimoResultado) return;
            try {
                window.TotvsConsignadoExport.exportarPdfConsignado(ultimoResultado);
                notificar('PDF gerado com sucesso!', 'success');
            } catch (err) {
                notificar(err.message || 'Erro ao exportar PDF.', 'error');
            }
        });
    }
});
