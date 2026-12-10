// js/totvs/analise-consignado.js
/**
 * Controlador da página Análise de Consignado de Folha (TOTVS / Protheus).
 * Suporta importação independente (1 por vez ou combinados) de:
 * 1. Folha Analítica (TOTVS / GPER106)
 * 2. FGTS Digital — Consignado (Detalhe da Guia)
 * 3. FGTS Digital — FGTS (Detalhe da Guia)
 * 4. RE do FGTS (Relatório Conferência de FGTS)
 * e executa automaticamente os cruzamentos disponíveis conforme os arquivos carregados.
 */
function iniciarAnaliseConsignadoFgts() {
    if (window.__analiseConsignadoFgtsIniciada) return;
    window.__analiseConsignadoFgtsIniciada = true;
    const estado = {
        folha: null,
        fgtsConsignado: null,
        fgtsDigital: null,
        reFgts: null,
        cruzamentos: {
            consignadoFolhaVsGuia: null,
            consignadoFolhaVsImplicito: null,
            reVsFgtsDigital: null
        }
    };

    const SLOTS = ['folha', 'fgtsConsignado', 'fgtsDigital', 'reFgts'];
    const TIPO_PARA_SLOT = {
        folha_analitica: 'folha',
        fgts_digital_consignado: 'fgtsConsignado',
        fgts_digital_fgts: 'fgtsDigital',
        re_fgts: 'reFgts'
    };
    const NOME_SLOT = {
        folha: 'Sistema (Protheus) • Folha GPER106',
        reFgts: 'Sistema (Protheus) • Conferência FGTS (RE)',
        fgtsDigital: 'FGTS Digital • Guia FGTS',
        fgtsConsignado: 'FGTS Digital • Guia Consignado'
    };

    function pluralizar(n, singular, plural) {
        return `${n} ${n === 1 ? singular : plural}`;
    }

    const btnLimparTudo = document.getElementById('btn-limpar-tudo');
    const fileInputLote = document.getElementById('file-input-lote');
    const listaArquivosStatus = document.getElementById('lista-arquivos-consignado');
    const metaSection = document.getElementById('meta-consignado-section');
    const metaResumoBadges = document.getElementById('meta-resumo-badges');

    const btnCopiarResumo = document.getElementById('btn-copiar-resumo');
    const btnExportarExcel = document.getElementById('btn-exportar-excel');
    const btnExportarPdf = document.getElementById('btn-exportar-pdf');

    // Seções de Cruzamento
    const cruzConsigSection = document.getElementById('cruzamento-consignado-section');
    const kpisCruzConsig = document.getElementById('kpis-cruz-consignado');
    const filtroCruzConsig = document.getElementById('filtro-cruz-consignado');
    const buscaCruzConsig = document.getElementById('busca-cruz-consignado');
    const tabelaCruzConsigBody = document.getElementById('tabela-cruz-consignado-body');
    const tabelaCruzConsigFoot = document.getElementById('tabela-cruz-consignado-foot');

    const blocoMacroCruzamentos = document.getElementById('bloco-macro-cruzamentos');
    const blocoMacroSistema = document.getElementById('bloco-macro-sistema');
    const blocoMacroFgtsDigital = document.getElementById('bloco-macro-fgts-digital');
    const folhaAnaliticaCard = document.getElementById('folha-analitica-card');

    const cruzFgtsSection = document.getElementById('cruzamento-fgts-section');
    const kpisCruzFgts = document.getElementById('kpis-cruz-fgts');
    const blocoFaltantesFgts = document.getElementById('bloco-faltantes-fgts');
    const detalhesFaltantesFgts = document.getElementById('detalhes-faltantes-fgts');
    const summaryFaltantesFgts = document.getElementById('summary-faltantes-fgts');
    const tabelaFaltantesBody = document.getElementById('tabela-faltantes-fgts-body');
    const tabelaFaltantesFoot = document.getElementById('tabela-faltantes-fgts-foot');

    const blocoSobrandoFgts = document.getElementById('bloco-sobrando-fgts');
    const detalhesSobrandoFgts = document.getElementById('detalhes-sobrando-fgts');
    const summarySobrandoFgts = document.getElementById('summary-sobrando-fgts');
    const tabelaSobrandoBody = document.getElementById('tabela-sobrando-fgts-body');
    const tabelaSobrandoFoot = document.getElementById('tabela-sobrando-fgts-foot');

    const blocoDivergentesFgts = document.getElementById('bloco-divergentes-fgts');
    const detalhesDivergentesFgts = document.getElementById('detalhes-divergentes-fgts');
    const summaryDivergentesFgts = document.getElementById('summary-divergentes-fgts');
    const tabelaDivergentesBody = document.getElementById('tabela-divergentes-fgts-body');
    const tabelaDivergentesFoot = document.getElementById('tabela-divergentes-fgts-foot');

    const tabelaConciliacaoEstabBody = document.getElementById('tabela-conciliacao-estab-body');
    const tabelaConciliacaoEstabFoot = document.getElementById('tabela-conciliacao-estab-foot');

    // Seção RE do FGTS
    const reFgtsSection = document.getElementById('re-fgts-section');
    const kpisReFgts = document.getElementById('kpis-re-fgts');
    const summaryDesligadosRe = document.getElementById('summary-desligados-re');
    const tabelaDesligadosBody = document.getElementById('tabela-desligados-re-body');
    const tabelaDesligadosFoot = document.getElementById('tabela-desligados-re-foot');

    const detalhesCruzConsig = document.getElementById('detalhes-cruz-consignado');
    const detalhesFgtsConsig = document.getElementById('detalhes-fgts-consignado');
    const detalhesColaboradoresFolha = document.getElementById('detalhes-colaboradores-folha');

    // Seção FGTS Digital - Consignado
    const fgtsConsigSection = document.getElementById('fgts-consignado-section');
    const kpisFgtsConsig = document.getElementById('kpis-fgts-consignado');
    const buscaFgtsConsig = document.getElementById('busca-fgts-consignado');
    const tabelaFgtsConsigBody = document.getElementById('tabela-fgts-consignado-body');
    const tabelaFgtsConsigFoot = document.getElementById('tabela-fgts-consignado-foot');

    // Seção FGTS Digital - FGTS
    const fgtsDigitalSection = document.getElementById('fgts-digital-section');
    const kpisFgtsDigital = document.getElementById('kpis-fgts-digital');
    const tabelaFgtsDigitalEstabBody = document.getElementById('tabela-fgts-digital-estab-body');
    const tabelaFgtsDigitalEstabFoot = document.getElementById('tabela-fgts-digital-estab-foot');

    // Seções Folha Analítica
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
        valorEl.style.cssText = `font-size: 1.25rem; font-weight: 700; color: ${corDestaque || 'var(--cor-texto-principal, #1e293b)'};`;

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

    async function aguardarPdfJs(timeoutMs = 8000) {
        const inicio = Date.now();
        while (typeof pdfjsLib === 'undefined') {
            if (Date.now() - inicio > timeoutMs) {
                throw new Error('Biblioteca PDF.js não carregou a tempo. Verifique sua conexão e recarregue a página.');
            }
            await new Promise((r) => setTimeout(r, 150));
        }
        return pdfjsLib;
    }

    async function extrairPaginasPdfComCoordenadas(file) {
        const lib = await aguardarPdfJs();

        if (lib.GlobalWorkerOptions && !lib.GlobalWorkerOptions.workerSrc) {
            lib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        }

        const buffer = await file.arrayBuffer();
        const pdf = await lib.getDocument({ data: new Uint8Array(buffer) }).promise;
        const paginas = [];

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
            const page = await pdf.getPage(pageNum);
            const viewport = page.getViewport({ scale: 1 });
            const textContent = await page.getTextContent();
            const items = [];
            for (const item of textContent.items) {
                const str = String(item.str || '').trim();
                if (!str) continue;
                const m = lib.Util && typeof lib.Util.transform === 'function' && item.transform
                    ? lib.Util.transform(viewport.transform, item.transform)
                    : null;
                items.push({
                    x: m ? Number(m[4] || 0) : (item.transform ? Number(item.transform[4] || 0) : 0),
                    y: m ? Number(viewport.height - (m[5] || 0)) : (item.transform ? Number(item.transform[5] || 0) : 0),
                    str
                });
            }
            paginas.push({ pageNum, items });
        }

        return paginas;
    }

    function atualizarStatusSlot(slot, texto, isSucesso, isErro) {
        const card = document.getElementById(`slot-${slot}`);
        const statusEl = document.getElementById(`status-slot-${slot}`);
        const iconEl = document.getElementById(`icon-slot-${slot}`);
        const btnLimparSlot = document.querySelector(`.btn-limpar-slot[data-slot="${slot}"]`);

        if (statusEl) {
            statusEl.textContent = texto;
            statusEl.style.color = isErro
                ? 'var(--cor-text-danger, #b91c1c)'
                : isSucesso
                    ? 'var(--cor-text-success, #047857)'
                    : 'var(--cor-texto-secundario, #64748b)';
            statusEl.style.fontWeight = isSucesso || isErro ? '600' : '400';
        }
        if (iconEl) {
            iconEl.textContent = isErro ? '✗' : isSucesso ? '✓' : '○';
            iconEl.style.color = isErro
                ? 'var(--cor-text-danger, #b91c1c)'
                : isSucesso
                    ? 'var(--cor-text-success, #047857)'
                    : 'var(--cor-texto-secundario, #64748b)';
        }
        if (card) {
            card.style.borderColor = isErro
                ? 'var(--cor-text-danger, #b91c1c)'
                : isSucesso
                    ? 'var(--cor-text-success, #047857)'
                    : 'var(--cor-borda, #e2e8f0)';
        }
        if (btnLimparSlot) {
            btnLimparSlot.style.display = isSucesso ? 'inline-flex' : 'none';
        }
    }

    function atualizarBarraMeta() {
        const carregados = SLOTS.filter((s) => Boolean(estado[s]));
        if (carregados.length === 0) {
            metaSection.style.display = 'none';
            btnLimparTudo.style.display = 'none';
            return;
        }

        metaResumoBadges.innerHTML = carregados
            .map((s) => `<span><strong>${NOME_SLOT[s]}:</strong> <span style="color: var(--cor-text-success, #047857); font-weight: 600;">Carregado</span></span>`)
            .join('');

        metaSection.style.display = 'block';
        btnLimparTudo.style.display = 'inline-flex';
    }

    // --- Renderização: Folha Analítica ---
    function renderizarFolhaAnalitica() {
        const res = estado.folha;
        if (!res) {
            if (folhaAnaliticaCard) folhaAnaliticaCard.style.display = 'none';
            kpisSection.style.display = 'none';
            rubricasSection.style.display = 'none';
            colaboradoresSection.style.display = 'none';
            return;
        }
        if (folhaAnaliticaCard) folhaAnaliticaCard.style.display = 'block';

        kpisGrid.innerHTML = '';
        const conf = res.conferenciaTotalEmpresa;

        kpisGrid.appendChild(
            criarKpiCard(
                'Folha Analítica — Soma dos Colaboradores',
                `R$ ${formatarMoeda(res.totalGeral)}`,
                `${pluralizar(res.colaboradores.length, 'colaborador', 'colaboradores')} com eConsignado`,
                'var(--cor-destaque, #2563eb)'
            )
        );

        if (conf.encontrado) {
            const bateu = conf.status === 'ok';
            kpisGrid.appendChild(
                criarKpiCard(
                    'Folha Analítica — Quadro Total Empresa',
                    `R$ ${formatarMoeda(conf.totalEmpresaPdf)}`,
                    bateu ? 'Conferido 100% com os colaboradores' : `Diferença de R$ ${formatarMoeda(conf.diferenca)}`,
                    bateu ? 'var(--cor-text-success, #047857)' : 'var(--cor-text-danger, #b91c1c)'
                )
            );
        } else {
            kpisGrid.appendChild(
                criarKpiCard('Folha Analítica — Quadro Total Empresa', 'Não localizado', 'Quadro Total Empresa não encontrado no PDF GPER106')
            );
        }

        kpisGrid.appendChild(
            criarKpiCard('Rubricas de eConsignado', String(res.resumoRubricas.length), 'Identificadas na coluna Descontos da Folha')
        );

        kpisGrid.appendChild(
            criarKpiCard(
                'Colaboradores Analisados na Folha',
                String(res.meta.totalColaboradoresAnalisados),
                `${res.colaboradores.length} com desconto • ${Math.max(0, res.meta.totalColaboradoresAnalisados - res.colaboradores.length)} sem desconto`
            )
        );
        kpisSection.style.display = 'block';

        // Rubricas
        tabelaRubricasBody.innerHTML = '';
        tabelaRubricasFoot.innerHTML = '';
        rubricasResumoMeta.textContent = `${pluralizar(res.resumoRubricas.length, 'rubrica', 'rubricas')} • Total: R$ ${formatarMoeda(res.totalGeral)}`;

        for (const r of res.resumoRubricas) {
            const tr = document.createElement('tr');
            const bateu = r.diferencaCentavos === 0;
            const temPdf = r.totalEmpresaPdf != null;
            let badgeHtml = '<span style="color: var(--cor-texto-secundario, #64748b);">-</span>';
            if (temPdf) {
                badgeHtml = bateu
                    ? '<span style="color: var(--cor-text-success, #047857); font-weight: 600;">✓ Conferido</span>'
                    : '<span style="color: var(--cor-text-danger, #b91c1c); font-weight: 600;">✗ Divergente</span>';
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

        // Select rubricas
        const valorAtual = filtroRubrica.value;
        filtroRubrica.innerHTML = '<option value="">Todas as rubricas</option>';
        for (const r of res.resumoRubricas) {
            const opt = document.createElement('option');
            opt.value = r.codigo;
            opt.textContent = `${r.codigo} - ${r.descricao}`;
            filtroRubrica.appendChild(opt);
        }
        if (valorAtual) filtroRubrica.value = valorAtual;

        renderizarColaboradoresFolha();
    }

    function renderizarColaboradoresFolha() {
        const res = estado.folha;
        if (!res) return;

        const termo = (filtroColaborador.value || '').trim().toLowerCase();
        const rubricaSelecionada = filtroRubrica.value;

        const filtrados = res.colaboradores.filter((col) => {
            const bateTermo = !termo ||
                col.nome.toLowerCase().includes(termo) ||
                col.matricula.toLowerCase().includes(termo) ||
                col.centroCustoCodigo.toLowerCase().includes(termo) ||
                col.centroCustoDescricao.toLowerCase().includes(termo);
            const bateRubrica = !rubricaSelecionada || col.descontos.some((d) => d.codigo === rubricaSelecionada);
            return bateTermo && bateRubrica;
        });

        tabelaColabBody.innerHTML = '';
        tabelaColabFoot.innerHTML = '';
        let somaFiltradaCentavos = 0;

        if (filtrados.length === 0) {
            tabelaColabBody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--cor-texto-secundario, #64748b); padding: 20px;">Nenhum colaborador encontrado para o filtro aplicado.</td></tr>';
        } else {
            for (const col of filtrados) {
                const descontosExibidos = rubricaSelecionada
                    ? col.descontos.filter((d) => d.codigo === rubricaSelecionada)
                    : col.descontos;
                const totalColabCentavos = descontosExibidos.reduce((acc, d) => acc + d.valorCentavos, 0);
                somaFiltradaCentavos += totalColabCentavos;

                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${col.filial || '-'}</td>
                    <td>${col.matricula}</td>
                    <td><strong>${col.nome}</strong></td>
                    <td>${col.centroCustoCodigo ? `${col.centroCustoCodigo} - ${col.centroCustoDescricao}` : '-'}</td>
                    <td>${descontosExibidos.map((d) => `<div><span style="font-weight: 600;">${d.codigo}</span> ${d.descricao}: <span style="font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(d.valor)}</span></div>`).join('')}</td>
                    <td style="text-align: right; font-weight: 700; font-variant-numeric: tabular-nums;">${formatarMoeda(totalColabCentavos / 100)}</td>
                `;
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

    // --- Renderização: RE do FGTS ---
    function renderizarReFgts() {
        const re = estado.reFgts;
        if (!re) {
            reFgtsSection.style.display = 'none';
            return;
        }

        kpisReFgts.innerHTML = '';
        kpisReFgts.appendChild(
            criarKpiCard(
                'Sistema (RE) — FGTS Total Geral',
                `R$ ${formatarMoeda(re.totalFgts)}`,
                `${pluralizar(re.meta.qtdTotal, 'trabalhador', 'trabalhadores')} • Base: R$ ${formatarMoeda(re.totalBase)}`,
                'var(--cor-destaque, #2563eb)'
            )
        );
        kpisReFgts.appendChild(
            criarKpiCard(
                'Sistema (RE) — FGTS dos Desligados',
                `R$ ${formatarMoeda(re.desligadosFgts)}`,
                `${pluralizar(re.desligados.length, 'desligado', 'desligados')} • Base: R$ ${formatarMoeda(re.desligadosBase)}`,
                re.desligados.length > 0 ? 'var(--cor-text-danger, #b91c1c)' : 'var(--cor-text-success, #047857)'
            )
        );
        kpisReFgts.appendChild(
            criarKpiCard(
                'Sistema (RE) — FGTS Ativos (s/ Desligados)',
                `R$ ${formatarMoeda(re.semDesligadosFgts)}`,
                `${pluralizar(re.meta.qtdAtivos, 'ativo', 'ativos')} • Base: R$ ${formatarMoeda(re.semDesligadosBase)}`,
                'var(--cor-text-success, #047857)'
            )
        );

        tabelaDesligadosBody.innerHTML = '';
        tabelaDesligadosFoot.innerHTML = '';
        if (summaryDesligadosRe) {
            summaryDesligadosRe.textContent = `Trabalhadores Desligados Identificados no Sistema (RE) — ${pluralizar(re.desligados.length, 'trab.', 'trab.')} • R$ ${formatarMoeda(re.desligadosFgts)}`;
        }

        if (re.desligados.length === 0) {
            tabelaDesligadosBody.innerHTML = '<tr><td colspan="8" style="text-align: center; color: var(--cor-texto-secundario, #64748b); padding: 16px;">Nenhum trabalhador desligado encontrado neste relatório.</td></tr>';
        } else {
            for (const d of re.desligados) {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${d.filial || '-'}</td>
                    <td><strong>${d.nome}</strong></td>
                    <td>${d.cpf}</td>
                    <td>${d.dtDeslig}</td>
                    <td style="text-align: right; font-variant-numeric: tabular-nums;">${formatarMoeda(d.totalBase)}</td>
                    <td style="text-align: right; font-variant-numeric: tabular-nums;">${formatarMoeda(d.fgtsMensalCentavos / 100)}</td>
                    <td style="text-align: right; font-variant-numeric: tabular-nums;">${formatarMoeda(d.fgts13Centavos / 100)}</td>
                    <td style="text-align: right; font-weight: 700; font-variant-numeric: tabular-nums;">${formatarMoeda(d.totalFgts)}</td>
                `;
                tabelaDesligadosBody.appendChild(tr);
            }
        }

        const totalMensal = re.desligados.reduce((a, d) => a + d.fgtsMensalCentavos, 0) / 100;
        const total13 = re.desligados.reduce((a, d) => a + d.fgts13Centavos, 0) / 100;
        const trFoot = document.createElement('tr');
        trFoot.style.fontWeight = '700';
        trFoot.innerHTML = `
            <td colspan="4">TOTAL DESLIGADOS (${re.desligados.length})</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(re.desligadosBase)}</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(totalMensal)}</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(total13)}</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(re.desligadosFgts)}</td>
        `;
        tabelaDesligadosFoot.appendChild(trFoot);

        reFgtsSection.style.display = 'block';
    }

    // --- Renderização: FGTS Digital Consignado ---
    function renderizarFgtsConsignado() {
        const fc = estado.fgtsConsignado;
        if (!fc) {
            fgtsConsigSection.style.display = 'none';
            return;
        }

        kpisFgtsConsig.innerHTML = '';
        kpisFgtsConsig.appendChild(
            criarKpiCard(
                'FGTS Digital — Consignado na Guia',
                `R$ ${formatarMoeda(fc.total)}`,
                `${pluralizar(fc.meta.qtdTrabalhadoresCalculada, 'trabalhador', 'trabalhadores')} • ${pluralizar(fc.meta.qtdContratos, 'contrato', 'contratos')}`,
                'var(--cor-destaque, #2563eb)'
            )
        );
        if (fc.meta.totalGuiaCentavos > 0) {
            kpisFgtsConsig.appendChild(
                criarKpiCard(
                    'FGTS Digital — Total Geral da Guia',
                    `R$ ${formatarMoeda(fc.meta.totalGuia)}`,
                    `FGTS + Consignado • Vencimento: ${fc.meta.vencimento || '-'}`
                )
            );
        }

        const termo = (buscaFgtsConsig.value || '').trim().toLowerCase();
        const filtrados = fc.trabalhadores.filter((t) =>
            !termo ||
            t.nome.toLowerCase().includes(termo) ||
            t.cpf.toLowerCase().includes(termo) ||
            t.matricula.toLowerCase().includes(termo)
        );

        tabelaFgtsConsigBody.innerHTML = '';
        tabelaFgtsConsigFoot.innerHTML = '';
        let somaCentavos = 0;

        for (const t of filtrados) {
            somaCentavos += t.totalCentavos;
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${t.nome}</strong></td>
                <td>${t.cpf}</td>
                <td>${t.matricula}</td>
                <td style="text-align: right;">${t.qtdContratos}</td>
                <td style="text-align: right; font-weight: 700; font-variant-numeric: tabular-nums;">${formatarMoeda(t.total)}</td>
            `;
            tabelaFgtsConsigBody.appendChild(tr);
        }

        const trFoot = document.createElement('tr');
        trFoot.style.fontWeight = '700';
        trFoot.innerHTML = `
            <td colspan="4">TOTAL (${filtrados.length} trabalhador${filtrados.length === 1 ? '' : 'es'})</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(somaCentavos / 100)}</td>
        `;
        tabelaFgtsConsigFoot.appendChild(trFoot);

        fgtsConsigSection.style.display = 'block';
    }

    // --- Renderização: FGTS Digital FGTS ---
    function renderizarFgtsDigital() {
        const fd = estado.fgtsDigital;
        if (!fd) {
            fgtsDigitalSection.style.display = 'none';
            return;
        }

        kpisFgtsDigital.innerHTML = '';
        kpisFgtsDigital.appendChild(
            criarKpiCard(
                'FGTS Digital — Total FGTS na Guia',
                `R$ ${formatarMoeda(fd.totalFgts)}`,
                `${pluralizar(fd.meta.qtdTrabalhadoresCalculada, 'trabalhador', 'trabalhadores')} • Base: R$ ${formatarMoeda(fd.totalBase)}`,
                'var(--cor-destaque, #2563eb)'
            )
        );
        if (fd.meta.totalGuiaCentavos > 0) {
            const detalheGuia = fd.meta.totalEncargosCentavos > 0
                ? `Encargos (juros/multa): R$ ${formatarMoeda(fd.meta.totalEncargos)} • Parcela não-FGTS: R$ ${formatarMoeda(fd.meta.consignadoImplicito)}`
                : `Parcela não-FGTS na guia (Total − FGTS): R$ ${formatarMoeda(fd.meta.consignadoImplicito)}`;
            kpisFgtsDigital.appendChild(
                criarKpiCard(
                    'FGTS Digital — Total Geral da Guia',
                    `R$ ${formatarMoeda(fd.meta.totalGuia)}`,
                    detalheGuia
                )
            );
        }

        tabelaFgtsDigitalEstabBody.innerHTML = '';
        tabelaFgtsDigitalEstabFoot.innerHTML = '';

        for (const est of fd.estabelecimentos) {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${est.estabelecimento}</strong></td>
                <td style="text-align: right;">${est.qtdTrabalhadores}</td>
                <td style="text-align: right; font-variant-numeric: tabular-nums;">${formatarMoeda(est.base)}</td>
                <td style="text-align: right; font-weight: 700; font-variant-numeric: tabular-nums;">${formatarMoeda(est.fgts)}</td>
            `;
            tabelaFgtsDigitalEstabBody.appendChild(tr);
        }

        const trFoot = document.createElement('tr');
        trFoot.style.fontWeight = '700';
        trFoot.innerHTML = `
            <td>TOTAL (${pluralizar(fd.estabelecimentos.length, 'estabelecimento', 'estabelecimentos')})</td>
            <td style="text-align: right;">${fd.meta.qtdTrabalhadoresCalculada}</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(fd.totalBase)}</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(fd.totalFgts)}</td>
        `;
        tabelaFgtsDigitalEstabFoot.appendChild(trFoot);

        fgtsDigitalSection.style.display = 'block';
    }

    // --- Renderização: Cruzamento Consignado (Folha x Guia) ---
    function renderizarCruzamentoConsignado() {
        const cruz = estado.cruzamentos.consignadoFolhaVsGuia;
        if (!cruz) {
            cruzConsigSection.style.display = 'none';
            return;
        }

        kpisCruzConsig.innerHTML = '';
        kpisCruzConsig.appendChild(
            criarKpiCard('Sistema — Folha GPER106 (eConsignado)', `R$ ${formatarMoeda(cruz.totalFolha)}`, 'Soma dos colaboradores na Folha Analítica do Sistema', 'var(--cor-destaque, #2563eb)')
        );
        kpisCruzConsig.appendChild(
            criarKpiCard('FGTS Digital — Consignado na Guia', `R$ ${formatarMoeda(cruz.totalGuia)}`, 'Total Consignado no Detalhe da Guia do Portal')
        );
        const bateu = cruz.diferencaTotalCentavos === 0 && cruz.qtdDivergentes === 0 && cruz.qtdSoFolha === 0 && cruz.qtdSoGuia === 0;
        kpisCruzConsig.appendChild(
            criarKpiCard(
                'Diferença (Sistema − FGTS Digital)',
                `R$ ${formatarMoeda(cruz.diferencaTotal)}`,
                `${cruz.qtdOk} OK • ${pluralizar(cruz.qtdDivergentes, 'divergente', 'divergentes')} • ${cruz.qtdSoFolha} só Sistema • ${cruz.qtdSoGuia} só FGTS Digital`,
                bateu ? 'var(--cor-text-success, #047857)' : 'var(--cor-text-danger, #b91c1c)'
            )
        );

        const statusFiltro = filtroCruzConsig.value;
        const termo = (buscaCruzConsig.value || '').trim().toLowerCase();
        const filtrados = cruz.comparacoes.filter((c) => {
            const bateStatus = !statusFiltro || c.status === statusFiltro;
            const bateTermo = !termo || c.nome.toLowerCase().includes(termo) || (c.cpf && c.cpf.toLowerCase().includes(termo));
            return bateStatus && bateTermo;
        });

        tabelaCruzConsigBody.innerHTML = '';
        tabelaCruzConsigFoot.innerHTML = '';

        const labelStatus = {
            ok: { texto: '✓ Conferido', cor: 'var(--cor-text-success, #047857)' },
            divergente: { texto: '✗ Valor divergente', cor: 'var(--cor-text-danger, #b91c1c)' },
            so_folha: { texto: '⚠ Só no Sistema (Folha)', cor: 'var(--cor-text-danger, #b91c1c)' },
            so_guia: { texto: '⚠ Só no FGTS Digital (Guia)', cor: 'var(--cor-text-danger, #b91c1c)' }
        };

        let somaFolha = 0;
        let somaGuia = 0;
        for (const c of filtrados) {
            somaFolha += c.folhaCentavos;
            somaGuia += c.guiaCentavos;
            const st = labelStatus[c.status] || { texto: c.status, cor: 'var(--cor-texto-principal, #1e293b)' };
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${c.nome}</strong></td>
                <td>${c.cpf || '-'}</td>
                <td>${c.matriculaFolha || '-'}</td>
                <td style="text-align: right; font-variant-numeric: tabular-nums;">${formatarMoeda(c.folha)}</td>
                <td style="text-align: right; font-variant-numeric: tabular-nums;">${formatarMoeda(c.guia)}</td>
                <td style="text-align: right; font-weight: 700; color: ${c.diferencaCentavos === 0 ? 'inherit' : 'var(--cor-text-danger, #b91c1c)'}; font-variant-numeric: tabular-nums;">${formatarMoeda(c.diferenca)}</td>
                <td style="color: ${st.cor}; font-weight: 600;">${st.texto}</td>
            `;
            tabelaCruzConsigBody.appendChild(tr);
        }

        const trFoot = document.createElement('tr');
        trFoot.style.fontWeight = '700';
        trFoot.innerHTML = `
            <td colspan="3">TOTAL (${pluralizar(filtrados.length, 'colaborador', 'colaboradores')})</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(somaFolha / 100)}</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(somaGuia / 100)}</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda((somaFolha - somaGuia) / 100)}</td>
            <td></td>
        `;
        tabelaCruzConsigFoot.appendChild(trFoot);

        cruzConsigSection.style.display = 'block';
    }

    // --- Renderização: Cruzamento FGTS (RE x FGTS Digital) ---
    function renderizarCruzamentoFgts() {
        const cruz = estado.cruzamentos.reVsFgtsDigital;
        if (!cruz) {
            cruzFgtsSection.style.display = 'none';
            return;
        }

        kpisCruzFgts.innerHTML = '';
        kpisCruzFgts.appendChild(
            criarKpiCard(
                'Sistema (RE) sem Desligados',
                `R$ ${formatarMoeda(cruz.reSemDesligadosFgts)}`,
                `${pluralizar(cruz.desligadosQtd, 'desligado abatido', 'desligados abatidos')}: R$ ${formatarMoeda(cruz.desligadosFgts)}`,
                'var(--cor-destaque, #2563eb)'
            )
        );
        kpisCruzFgts.appendChild(
            criarKpiCard('FGTS Digital — Guia FGTS', `R$ ${formatarMoeda(cruz.fgtsDigitalFgts)}`, `Base no Portal: R$ ${formatarMoeda(cruz.fgtsDigitalBase)}`)
        );
        kpisCruzFgts.appendChild(
            criarKpiCard(
                'Ativos no Sistema Ausentes na Guia',
                `${cruz.faltantesNoFgtsDigital.length} trab. (R$ ${formatarMoeda(cruz.faltantesFgts)})`,
                `Base ausente no Sistema: R$ ${formatarMoeda(cruz.faltantesBase)}`,
                cruz.faltantesNoFgtsDigital.length > 0 ? 'var(--cor-text-danger, #b91c1c)' : 'var(--cor-text-success, #047857)'
            )
        );
        const residualOk = Math.abs(cruz.difArredondamentoCentavos) <= 5 * Math.max(1, (cruz.porEstabelecimento || []).length);
        kpisCruzFgts.appendChild(
            criarKpiCard(
                'Diferença Residual (Sistema − Guia)',
                `R$ ${formatarMoeda(cruz.difArredondamento)}`,
                'Após abater desligados, ausentes e sobras na guia (arredondamento ou divergência de cálculo)',
                residualOk ? 'var(--cor-text-success, #047857)' : 'var(--cor-text-danger, #b91c1c)'
            )
        );

        // Tabela Faltantes
        tabelaFaltantesBody.innerHTML = '';
        tabelaFaltantesFoot.innerHTML = '';
        if (cruz.faltantesNoFgtsDigital.length > 0) {
            for (const f of cruz.faltantesNoFgtsDigital) {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${f.filial}</td>
                    <td>${f.cnpj}</td>
                    <td><strong>${f.nome}</strong></td>
                    <td>${f.cpf}</td>
                    <td style="text-align: right; font-variant-numeric: tabular-nums;">${formatarMoeda(f.base)}</td>
                    <td style="text-align: right; font-weight: 700; font-variant-numeric: tabular-nums;">${formatarMoeda(f.fgts)}</td>
                `;
                tabelaFaltantesBody.appendChild(tr);
            }
            const trFoot = document.createElement('tr');
            trFoot.style.fontWeight = '700';
            trFoot.innerHTML = `
                <td colspan="4">TOTAL AUSENTES NA GUIA (${cruz.faltantesNoFgtsDigital.length})</td>
                <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(cruz.faltantesBase)}</td>
                <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(cruz.faltantesFgts)}</td>
            `;
            tabelaFaltantesFoot.appendChild(trFoot);
            if (summaryFaltantesFgts) {
                summaryFaltantesFgts.textContent = `Colaboradores Ativos no Sistema (RE) Ausentes no FGTS Digital (${cruz.faltantesNoFgtsDigital.length} trab. • R$ ${formatarMoeda(cruz.faltantesFgts)})`;
            }
            if (detalhesFaltantesFgts) {
                detalhesFaltantesFgts.open = false;
            }
            blocoFaltantesFgts.style.display = 'block';
        } else {
            blocoFaltantesFgts.style.display = 'none';
        }

        // Tabela Sobrando no FGTS Digital (PC2)
        if (tabelaSobrandoBody && tabelaSobrandoFoot && blocoSobrandoFgts) {
            tabelaSobrandoBody.innerHTML = '';
            tabelaSobrandoFoot.innerHTML = '';
            const sobras = cruz.sobrandoNoFgtsDigital || [];
            if (sobras.length > 0) {
                for (const s of sobras) {
                    const tr = document.createElement('tr');
                    tr.innerHTML = `
                        <td>${s.estabelecimento || '-'}</td>
                        <td><strong>${s.nome}</strong></td>
                        <td>${s.cpf}</td>
                        <td>${s.matricula || '-'}</td>
                        <td style="text-align: right; font-variant-numeric: tabular-nums;">${formatarMoeda(s.base)}</td>
                        <td style="text-align: right; font-weight: 700; font-variant-numeric: tabular-nums;">${formatarMoeda(s.fgts)}</td>
                    `;
                    tabelaSobrandoBody.appendChild(tr);
                }
                const trFoot = document.createElement('tr');
                trFoot.style.fontWeight = '700';
                trFoot.innerHTML = `
                    <td colspan="4">TOTAL SÓ NO FGTS DIGITAL (${sobras.length})</td>
                    <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(cruz.sobrandoBase)}</td>
                    <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(cruz.sobrandoFgts)}</td>
                `;
                tabelaSobrandoFoot.appendChild(trFoot);
                if (summarySobrandoFgts) {
                    summarySobrandoFgts.textContent = `Colaboradores no FGTS Digital Ausentes nos Ativos do Sistema (RE) (${sobras.length} trab. • R$ ${formatarMoeda(cruz.sobrandoFgts)})`;
                }
                if (detalhesSobrandoFgts) detalhesSobrandoFgts.open = false;
                blocoSobrandoFgts.style.display = 'block';
            } else {
                blocoSobrandoFgts.style.display = 'none';
            }
        }

        // Tabela Divergências de Base ou FGTS (PC2)
        if (tabelaDivergentesBody && tabelaDivergentesFoot && blocoDivergentesFgts) {
            tabelaDivergentesBody.innerHTML = '';
            tabelaDivergentesFoot.innerHTML = '';
            const divs = cruz.divergentesValor || [];
            if (divs.length > 0) {
                let somaBaseRe = 0;
                let somaBaseGuia = 0;
                let somaFgtsRe = 0;
                let somaFgtsGuia = 0;
                for (const d of divs) {
                    somaBaseRe += d.baseReCentavos || 0;
                    somaBaseGuia += d.baseGuiaCentavos || 0;
                    somaFgtsRe += d.fgtsReCentavos || 0;
                    somaFgtsGuia += d.fgtsGuiaCentavos || 0;
                    const tr = document.createElement('tr');
                    tr.innerHTML = `
                        <td>${d.filial || '-'}</td>
                        <td><strong>${d.nome}</strong></td>
                        <td>${d.cpf}</td>
                        <td style="text-align: right; font-variant-numeric: tabular-nums;">${formatarMoeda(d.baseRe)}</td>
                        <td style="text-align: right; font-variant-numeric: tabular-nums;">${formatarMoeda(d.baseGuia)}</td>
                        <td style="text-align: right; font-variant-numeric: tabular-nums;">${formatarMoeda(d.fgtsRe)}</td>
                        <td style="text-align: right; font-weight: 700; font-variant-numeric: tabular-nums;">${formatarMoeda(d.fgtsGuia)}</td>
                    `;
                    tabelaDivergentesBody.appendChild(tr);
                }
                const trFoot = document.createElement('tr');
                trFoot.style.fontWeight = '700';
                trFoot.innerHTML = `
                    <td colspan="3">TOTAL DIVERGENTES (${divs.length})</td>
                    <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(somaBaseRe / 100)}</td>
                    <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(somaBaseGuia / 100)}</td>
                    <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(somaFgtsRe / 100)}</td>
                    <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(somaFgtsGuia / 100)}</td>
                `;
                tabelaDivergentesFoot.appendChild(trFoot);
                if (summaryDivergentesFgts) {
                    summaryDivergentesFgts.textContent = `Divergências de Base ou FGTS entre Sistema (RE) e FGTS Digital (${divs.length} trab.)`;
                }
                if (detalhesDivergentesFgts) detalhesDivergentesFgts.open = false;
                blocoDivergentesFgts.style.display = 'block';
            } else {
                blocoDivergentesFgts.style.display = 'none';
            }
        }

        // Tabela Conciliação por Estabelecimento
        tabelaConciliacaoEstabBody.innerHTML = '';
        tabelaConciliacaoEstabFoot.innerHTML = '';
        let totReAj = 0;
        let totDig = 0;
        let totDif = 0;

        for (const e of cruz.porEstabelecimento) {
            totReAj += Math.round(e.fgtsReAjustado * 100);
            totDig += Math.round(e.fgtsDigital * 100);
            totDif += e.difArredondamentoCentavos;

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${e.filial}</strong></td>
                <td>${e.cnpj}</td>
                <td style="text-align: right;">${e.qtdAtivosRe}</td>
                <td style="text-align: right;">${e.qtdDesligadosRe}</td>
                <td style="text-align: right;">${e.qtdFaltantes}</td>
                <td style="text-align: right;">${e.qtdSobras || 0}</td>
                <td style="text-align: right; font-variant-numeric: tabular-nums;">${formatarMoeda(e.baseReAjustada)}</td>
                <td style="text-align: right; font-variant-numeric: tabular-nums;">${formatarMoeda(e.fgtsReAjustado)}</td>
                <td style="text-align: right; font-variant-numeric: tabular-nums;">${formatarMoeda(e.fgtsDigital)}</td>
                <td style="text-align: right; font-weight: 700; font-variant-numeric: tabular-nums;">${formatarMoeda(e.difArredondamento)}</td>
            `;
            tabelaConciliacaoEstabBody.appendChild(tr);
        }

        const trEstFoot = document.createElement('tr');
        trEstFoot.style.fontWeight = '700';
        trEstFoot.innerHTML = `
            <td colspan="7">TOTAL CONCILIADO</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(totReAj / 100)}</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(totDig / 100)}</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(totDif / 100)}</td>
        `;
        tabelaConciliacaoEstabFoot.appendChild(trEstFoot);

        cruzFgtsSection.style.display = 'block';
    }

    function atualizarVisibilidadeMacroBlocos() {
        const temCruzamento = Boolean(estado.cruzamentos.consignadoFolhaVsGuia || estado.cruzamentos.reVsFgtsDigital);
        const temSistema = Boolean(estado.reFgts || estado.folha);
        const temFgtsDigital = Boolean(estado.fgtsDigital || estado.fgtsConsignado);

        if (blocoMacroCruzamentos) blocoMacroCruzamentos.style.display = temCruzamento ? 'block' : 'none';
        if (blocoMacroSistema) blocoMacroSistema.style.display = temSistema ? 'block' : 'none';
        if (blocoMacroFgtsDigital) blocoMacroFgtsDigital.style.display = temFgtsDigital ? 'block' : 'none';
    }

    function recalcularERenderizar() {
        estado.cruzamentos = window.TotvsFgtsParser.cruzarRelatoriosConsignadoFgts({
            folha: estado.folha,
            fgtsConsignado: estado.fgtsConsignado,
            fgtsDigital: estado.fgtsDigital,
            reFgts: estado.reFgts
        });

        atualizarBarraMeta();
        renderizarCruzamentoConsignado();
        renderizarCruzamentoFgts();
        renderizarReFgts();
        renderizarFgtsConsignado();
        renderizarFgtsDigital();
        renderizarFolhaAnalitica();
        atualizarVisibilidadeMacroBlocos();
    }

    function limparSlot(slot) {
        estado[slot] = null;
        atualizarStatusSlot(slot, 'Aguardando (opcional)', false, false);
        recalcularERenderizar();
    }

    function limparTudo() {
        for (const s of SLOTS) {
            estado[s] = null;
            atualizarStatusSlot(s, 'Aguardando (opcional)', false, false);
        }
        if (fileInputLote) fileInputLote.value = '';
        if (listaArquivosStatus) listaArquivosStatus.innerHTML = '';
        if (filtroColaborador) filtroColaborador.value = '';
        if (filtroRubrica) filtroRubrica.value = '';
        if (buscaCruzConsig) buscaCruzConsig.value = '';
        if (filtroCruzConsig) filtroCruzConsig.value = '';
        if (buscaFgtsConsig) buscaFgtsConsig.value = '';
        recalcularERenderizar();
    }

    async function processarArquivoSlot(file, liStatus) {
        if (!file) return false;
        if (!file.name.toLowerCase().endsWith('.pdf')) {
            if (liStatus) liStatus.textContent = `${file.name} — falha (apenas PDF)`;
            notificar(`Arquivo "${file.name}" ignorado: selecione apenas PDFs.`, 'error');
            return false;
        }

        try {
            const paginas = await extrairPaginasPdfComCoordenadas(file);
            const tipoDetectado = window.TotvsFgtsParser.detectarTipoRelatorio(paginas);
            const slotReal = TIPO_PARA_SLOT[tipoDetectado];

            if (!slotReal) {
                if (liStatus) liStatus.textContent = `${file.name} — falha (layout não reconhecido)`;
                notificar(`Não foi possível reconhecer o tipo do PDF "${file.name}".`, 'error');
                return false;
            }

            if (slotReal === 'folha') {
                const res = window.TotvsConsignadoParser.parseFolhaAnaliticaPaginas(paginas);
                estado.folha = res;
                atualizarStatusSlot('folha', `✓ ${res.colaboradores.length} colab. • R$ ${formatarMoeda(res.totalGeral)}`, true, false);
            } else if (slotReal === 'fgtsConsignado') {
                const res = window.TotvsFgtsParser.parseFgtsDigitalConsignado(paginas);
                estado.fgtsConsignado = res;
                atualizarStatusSlot('fgtsConsignado', `✓ ${res.meta.qtdTrabalhadoresCalculada} trab. • R$ ${formatarMoeda(res.total)}`, true, false);
            } else if (slotReal === 'fgtsDigital') {
                const res = window.TotvsFgtsParser.parseFgtsDigitalFgts(paginas);
                estado.fgtsDigital = res;
                atualizarStatusSlot('fgtsDigital', `✓ ${res.meta.qtdTrabalhadoresCalculada} trab. • R$ ${formatarMoeda(res.totalFgts)}`, true, false);
            } else if (slotReal === 'reFgts') {
                const res = window.TotvsFgtsParser.parseReFgts(paginas);
                estado.reFgts = res;
                atualizarStatusSlot('reFgts', `✓ ${res.meta.qtdTotal} trab. (${res.desligados.length} deslig.) • R$ ${formatarMoeda(res.totalFgts)}`, true, false);
            }

            if (liStatus) liStatus.textContent = `${file.name} — concluído com sucesso`;
            recalcularERenderizar();
            notificar(`${NOME_SLOT[slotReal]} processado com sucesso!`, 'success');
            return true;
        } catch (err) {
            console.error(err);
            if (liStatus) liStatus.textContent = `${file.name} — erro`;
            notificar(`Erro ao ler "${file.name}": ${err.message || 'falha ao processar PDF'}`, 'error');
            return false;
        }
    }

    async function processarLoteArquivos(files) {
        const lista = Array.from(files || []).filter(Boolean);
        if (lista.length === 0) return;

        if (listaArquivosStatus) {
            listaArquivosStatus.innerHTML = '';
        }

        const itensLi = lista.map((file) => {
            const li = document.createElement('li');
            li.textContent = `${file.name} — processando...`;
            if (listaArquivosStatus) listaArquivosStatus.appendChild(li);
            return li;
        });

        let houveErro = false;
        for (let i = 0; i < lista.length; i++) {
            const ok = await processarArquivoSlot(lista[i], itensLi[i]);
            if (!ok) houveErro = true;
        }

        if (fileInputLote) {
            document.dispatchEvent(new CustomEvent('uploader:complete', {
                detail: { input: fileInputLote, error: houveErro }
            }));
            setTimeout(() => {
                fileInputLote.value = '';
            }, 0);
        }
    }

    document.addEventListener('change', (e) => {
        if (e.target && e.target.id === 'file-input-lote') {
            if (e.target.files && e.target.files.length > 0) {
                processarLoteArquivos(e.target.files);
            }
        }
    });

    // Bind dos botões Limpar individuais de cada card de status
    for (const slot of SLOTS) {
        const btnClear = document.querySelector(`.btn-limpar-slot[data-slot="${slot}"]`);
        if (btnClear) {
            btnClear.addEventListener('click', () => limparSlot(slot));
        }
    }

    if (btnLimparTudo) btnLimparTudo.addEventListener('click', limparTudo);
    if (filtroColaborador) filtroColaborador.addEventListener('input', () => {
        if (detalhesColaboradoresFolha && filtroColaborador.value.trim()) detalhesColaboradoresFolha.open = true;
        renderizarColaboradoresFolha();
    });
    if (filtroRubrica) filtroRubrica.addEventListener('change', () => {
        if (detalhesColaboradoresFolha && filtroRubrica.value) detalhesColaboradoresFolha.open = true;
        renderizarColaboradoresFolha();
    });
    if (filtroCruzConsig) filtroCruzConsig.addEventListener('change', () => {
        if (detalhesCruzConsig && filtroCruzConsig.value) detalhesCruzConsig.open = true;
        renderizarCruzamentoConsignado();
    });
    if (buscaCruzConsig) buscaCruzConsig.addEventListener('input', () => {
        if (detalhesCruzConsig && buscaCruzConsig.value.trim()) detalhesCruzConsig.open = true;
        renderizarCruzamentoConsignado();
    });
    if (buscaFgtsConsig) buscaFgtsConsig.addEventListener('input', () => {
        if (detalhesFgtsConsig && buscaFgtsConsig.value.trim()) detalhesFgtsConsig.open = true;
        renderizarFgtsConsignado();
    });

    if (btnCopiarResumo) {
        btnCopiarResumo.addEventListener('click', async () => {
            const linhas = ['Resumo — Análise de FGTS e Consignado (Sistema TOTVS Protheus × Portal FGTS Digital)'];

            if (estado.cruzamentos.consignadoFolhaVsGuia || estado.cruzamentos.reVsFgtsDigital) {
                linhas.push('', '[CRUZAMENTOS — SISTEMA × FGTS DIGITAL]');
                if (estado.cruzamentos.consignadoFolhaVsGuia) {
                    const c = estado.cruzamentos.consignadoFolhaVsGuia;
                    linhas.push(`• Consignado (Folha Sistema − Guia FGTS Digital): R$ ${formatarMoeda(c.diferencaTotal)} (${c.qtdOk} OK, ${c.qtdDivergentes} diverg., ${c.qtdSoFolha} só Sistema, ${c.qtdSoGuia} só FGTS Digital)`);
                }
                if (estado.cruzamentos.reVsFgtsDigital) {
                    const rf = estado.cruzamentos.reVsFgtsDigital;
                    linhas.push(`• FGTS (Sistema RE s/ Deslig. − Guia FGTS Digital): Ausentes na Guia ${rf.faltantesNoFgtsDigital.length} trab. (R$ ${formatarMoeda(rf.faltantesFgts)}) | Só na Guia ${rf.sobrandoNoFgtsDigital.length} trab. (R$ ${formatarMoeda(rf.sobrandoFgts)}) | Dif. Residual: R$ ${formatarMoeda(rf.difArredondamento)}`);
                }
            }

            if (estado.folha || estado.reFgts) {
                linhas.push('', '[SISTEMA — TOTVS PROTHEUS]');
                if (estado.folha) {
                    linhas.push(`• Folha Analítica (GPER106 — eConsignado): R$ ${formatarMoeda(estado.folha.totalGeral)} (${pluralizar(estado.folha.colaboradores.length, 'colab.', 'colab.')})`);
                }
                if (estado.reFgts) {
                    const r = estado.reFgts;
                    linhas.push(`• Conferência de FGTS (RE): Total R$ ${formatarMoeda(r.totalFgts)} | Desligados (${r.desligados.length}): R$ ${formatarMoeda(r.desligadosFgts)} | Ativos s/ Desligados: R$ ${formatarMoeda(r.semDesligadosFgts)}`);
                }
            }

            if (estado.fgtsDigital || estado.fgtsConsignado) {
                linhas.push('', '[PORTAL FGTS DIGITAL — GOV.BR]');
                if (estado.fgtsDigital) {
                    linhas.push(`• Detalhe da Guia (FGTS): R$ ${formatarMoeda(estado.fgtsDigital.totalFgts)} (Base: R$ ${formatarMoeda(estado.fgtsDigital.totalBase)})`);
                }
                if (estado.fgtsConsignado) {
                    linhas.push(`• Detalhe da Guia (Consignado): R$ ${formatarMoeda(estado.fgtsConsignado.total)} (${pluralizar(estado.fgtsConsignado.meta.qtdTrabalhadoresCalculada, 'trab.', 'trab.')})`);
                }
            }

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
            try {
                window.TotvsConsignadoExport.exportarExcelConsignado(estado);
                notificar('Planilha Excel gerada com sucesso!', 'success');
            } catch (err) {
                notificar(err.message || 'Erro ao exportar Excel.', 'error');
            }
        });
    }

    if (btnExportarPdf) {
        btnExportarPdf.addEventListener('click', () => {
            try {
                window.TotvsConsignadoExport.exportarPdfConsignado(estado);
                notificar('PDF gerado com sucesso!', 'success');
            } catch (err) {
                notificar(err.message || 'Erro ao exportar PDF.', 'error');
            }
        });
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciarAnaliseConsignadoFgts);
} else {
    iniciarAnaliseConsignadoFgts();
}
