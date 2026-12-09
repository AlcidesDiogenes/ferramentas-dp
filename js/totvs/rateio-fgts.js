// js/totvs/rateio-fgts.js
/**
 * Controlador da página Rateio do FGTS Digital por CNPJ (TOTVS / Protheus).
 * Suporta importação dos 3 PDFs de uma guia:
 * 1. GFD - Guia do FGTS Digital
 * 2. Detalhe da Guia Emitida — FGTS
 * 3. Detalhe da Guia Emitida — Consignado
 * Executa o rateio por CNPJ, permite resolver pendências manuais de vínculo
 * e exporta em Excel (.xlsx) e PDF limpo.
 */
function iniciarRateioFgtsPorCnpj() {
    if (window.__rateioFgtsCnpjIniciado) return;
    window.__rateioFgtsCnpjIniciado = true;

    const estado = {
        gfd: null,
        fgtsDigital: null,
        fgtsConsignado: null,
        alocacoesManuais: {},
        rateio: null
    };

    const SLOTS = ['gfd', 'fgtsDigital', 'fgtsConsignado'];
    const TIPO_PARA_SLOT = {
        gfd_guia_fgts: 'gfd',
        fgts_digital_fgts: 'fgtsDigital',
        fgts_digital_consignado: 'fgtsConsignado'
    };

    const fileInput = document.getElementById('file-input-rateio');
    const btnLimparTudo = document.getElementById('btn-limpar-tudo');
    const metaSection = document.getElementById('meta-rateio-section');
    const metaInfo = document.getElementById('meta-rateio-info');
    const alertasContainer = document.getElementById('rateio-alertas-container');

    const pendenciasSection = document.getElementById('pendencias-rateio-section');
    const pendenciasBody = document.getElementById('tabela-pendencias-body');
    const pendenciasFoot = document.getElementById('tabela-pendencias-foot');

    const consolidadoSection = document.getElementById('consolidado-rateio-section');
    const badgeStatusConferencia = document.getElementById('badge-status-conferencia');
    const kpisGrid = document.getElementById('kpis-rateio-grid');
    const tabelaRateioBody = document.getElementById('tabela-rateio-body');
    const tabelaRateioFoot = document.getElementById('tabela-rateio-foot');

    const detalhamentoSection = document.getElementById('detalhamento-rateio-section');
    const filtroDetalheCnpj = document.getElementById('filtro-detalhe-cnpj');
    const buscaDetalheTrab = document.getElementById('busca-detalhe-trabalhador');
    const btnExpandirTodos = document.getElementById('btn-expandir-todos');
    const btnRecolherTodos = document.getElementById('btn-recolher-todos');
    const detalhamentoContainer = document.getElementById('detalhamento-cnpjs-container');

    const btnCopiarRateio = document.getElementById('btn-copiar-rateio');
    const btnExportarExcel = document.getElementById('btn-exportar-excel');
    const btnExportarPdf = document.getElementById('btn-exportar-pdf');

    function escapeHtml(texto) {
        return String(texto == null ? '' : texto)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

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

    function criarKpiCard(titulo, valorTexto, detalhe, corDestaque) {
        const card = document.createElement('div');
        card.className = 'rateio-kpi-card';
        if (corDestaque) {
            card.style.borderColor = corDestaque;
        }

        const labelEl = document.createElement('div');
        labelEl.className = 'rateio-kpi-label';
        labelEl.textContent = titulo;

        const valorEl = document.createElement('div');
        valorEl.className = 'rateio-kpi-value';
        valorEl.textContent = valorTexto;
        if (corDestaque) {
            valorEl.style.color = corDestaque;
        }

        card.appendChild(labelEl);
        card.appendChild(valorEl);

        if (detalhe) {
            const detEl = document.createElement('div');
            detEl.className = 'rateio-kpi-sub';
            detEl.textContent = detalhe;
            card.appendChild(detEl);
        }

        return card;
    }

    function atualizarBarraMeta(rateio) {
        const temAlgum = SLOTS.some((s) => Boolean(estado[s]));
        if (!temAlgum || !rateio) {
            metaSection.style.display = 'none';
            btnLimparTudo.style.display = 'none';
            return;
        }

        const m = rateio.meta;
        const partes = [];
        if (m.numeroGuia) partes.push(`<span><strong>Guia:</strong> ${escapeHtml(m.numeroGuia)}</span>`);
        if (m.empregador || m.nomeEmpregador) {
            partes.push(`<span><strong>Empregador:</strong> ${escapeHtml(m.empregador)}${m.nomeEmpregador ? ` — ${escapeHtml(m.nomeEmpregador)}` : ''}</span>`);
        }
        if (m.competencia) partes.push(`<span><strong>Competência:</strong> ${escapeHtml(m.competencia)}</span>`);
        if (m.vencimento) partes.push(`<span><strong>Vencimento:</strong> ${escapeHtml(m.vencimento)}</span>`);
        if (m.tag) partes.push(`<span><strong>Tag:</strong> ${escapeHtml(m.tag)}</span>`);

        metaInfo.innerHTML = partes.join('');
        metaSection.style.display = 'block';
        btnLimparTudo.style.display = 'inline-flex';
    }

    function renderizarAlertas(rateio) {
        alertasContainer.innerHTML = '';
        if (!rateio || !Array.isArray(rateio.alertas) || rateio.alertas.length === 0) {
            alertasContainer.style.display = 'none';
            return;
        }

        for (const al of rateio.alertas) {
            const div = document.createElement('div');
            div.className = `rateio-alert-box ${al.nivel === 'danger' ? 'rateio-alert-box--danger' : 'rateio-alert-box--info'}`;
            div.textContent = al.mensagem;
            alertasContainer.appendChild(div);
        }
        alertasContainer.style.display = 'block';
    }

    function renderizarPendencias(rateio) {
        const pends = rateio?.pendenciasConsignado || [];
        if (pends.length === 0) {
            pendenciasSection.style.display = 'none';
            return;
        }

        const cnpjsDisponiveis = (rateio.estabelecimentos || []).map((e) => e.cnpj);
        const { traduzirMotivoPendencia } = window.TotvsRateioFgtsExport;

        pendenciasBody.innerHTML = '';
        let somaPendente = 0;

        for (const p of pends) {
            somaPendente += p.total;
            const tr = document.createElement('tr');
            const opcoesBase = p.cnpjsCandidatos && p.cnpjsCandidatos.length > 0
                ? p.cnpjsCandidatos
                : cnpjsDisponiveis;

            const selectHtml = opcoesBase.length > 0
                ? `<select class="form-control select-alocacao-cnpj" data-chave="${escapeHtml(p.chaveUnica)}" aria-label="Escolher CNPJ para ${escapeHtml(p.nome)}">
                        <option value="">Selecionar CNPJ...</option>
                        ${opcoesBase.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
                   </select>`
                : '<span style="color: var(--cor-texto-secundario, #64748b); font-size: 0.82rem;">Importe o Detalhe FGTS para listar os CNPJs</span>';

            tr.innerHTML = `
                <td>${escapeHtml(p.nome)}</td>
                <td>${escapeHtml(p.cpf)}</td>
                <td>${escapeHtml(p.matricula)}</td>
                <td class="num-col">${p.qtdContratos}</td>
                <td class="num-col" style="font-weight: 600;">R$ ${formatarMoeda(p.total)}</td>
                <td>${escapeHtml(traduzirMotivoPendencia(p.motivo))}</td>
                <td>${selectHtml}</td>
            `;
            pendenciasBody.appendChild(tr);
        }

        pendenciasFoot.innerHTML = `
            <tr>
                <th colspan="4">TOTAL PENDENTE DE DEFINIÇÃO DE CNPJ</th>
                <th class="num-col">R$ ${formatarMoeda(somaPendente)}</th>
                <th colspan="2"></th>
            </tr>
        `;

        pendenciasSection.style.display = 'block';
    }

    function renderizarConsolidado(rateio) {
        if (!rateio || rateio.estabelecimentos.length === 0) {
            consolidadoSection.style.display = 'none';
            return;
        }

        const tot = rateio.totais;
        const conf = rateio.conferencia;

        const mapaBadge = {
            conferido: { texto: '✓ Conferido 100% com a Guia', cor: 'var(--cor-text-success, #047857)' },
            parcial_fgts_ok: { texto: '✓ FGTS Conferido (Consignado não enviado)', cor: 'var(--cor-text-success, #047857)' },
            pendente_alocacao: { texto: '⚠ Existem pendências de CNPJ no Consignado', cor: 'var(--cor-text-danger, #b91c1c)' },
            divergente: { texto: `⚠ Diferença com a Guia: R$ ${formatarMoeda(conf.diferencaGuia)}`, cor: 'var(--cor-text-danger, #b91c1c)' },
            parcial: { texto: 'Rateio parcial (aguardando demais PDFs)', cor: 'var(--cor-texto-secundario, #64748b)' }
        };
        const badgeInfo = mapaBadge[conf.status] || mapaBadge.parcial;
        badgeStatusConferencia.textContent = badgeInfo.texto;
        badgeStatusConferencia.style.color = badgeInfo.cor;

        kpisGrid.innerHTML = '';
        kpisGrid.appendChild(
            criarKpiCard(
                'Total da Guia (Referência GFD)',
                conf.guiaReferencia > 0 ? `R$ ${formatarMoeda(conf.guiaReferencia)}` : '-',
                rateio.meta.temGfd ? 'Valor oficial da GFD' : 'Estimado pelos detalhes carregados',
                'var(--cor-destaque, #2563eb)'
            )
        );
        kpisGrid.appendChild(
            criarKpiCard(
                'Total Rateado nos CNPJs',
                `R$ ${formatarMoeda(tot.geralRateado)}`,
                conf.guiaReferencia > 0
                    ? (conf.diferencaGuiaCentavos === 0 ? 'Bate exato com a guia (Dif. R$ 0,00)' : `Diferença: R$ ${formatarMoeda(conf.diferencaGuia)}`)
                    : `${tot.qtdEstabelecimentos} CNPJ(s) na guia`,
                conf.diferencaGuiaCentavos === 0 && conf.guiaReferencia > 0
                    ? 'var(--cor-text-success, #047857)'
                    : (conf.diferencaGuiaCentavos !== 0 && conf.guiaReferencia > 0 ? 'var(--cor-text-danger, #b91c1c)' : '')
            )
        );
        kpisGrid.appendChild(
            criarKpiCard(
                'FGTS Rateado (Estabelecimentos)',
                `R$ ${formatarMoeda(tot.fgtsRateado)}`,
                `${tot.qtdTrabalhadoresFgts} trab. • Base: R$ ${formatarMoeda(tot.baseFgts)}`
            )
        );
        kpisGrid.appendChild(
            criarKpiCard(
                'Consignado Rateado',
                `R$ ${formatarMoeda(tot.consignadoAlocado)}`,
                tot.qtdTrabalhadoresConsignadoPendentes > 0
                    ? `${tot.qtdTrabalhadoresConsignadoAlocados} alocados • ${tot.qtdTrabalhadoresConsignadoPendentes} pendente(s)`
                    : `${tot.qtdTrabalhadoresConsignadoAlocados} trab. • ${tot.qtdContratosConsignadoAlocados} contratos`
            )
        );

        tabelaRateioBody.innerHTML = '';
        for (const e of rateio.estabelecimentos) {
            const rescInd = e.fgtsRescisorio + e.indCompensatoria + e.fgtsProcesso;
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="font-weight: 600;">${escapeHtml(e.cnpj)}</td>
                <td class="num-col">${e.qtdTrabalhadoresFgts}</td>
                <td class="num-col">${formatarMoeda(e.baseFgts)}</td>
                <td class="num-col">${formatarMoeda(e.fgtsMensal)}</td>
                <td class="num-col">${formatarMoeda(rescInd)}</td>
                <td class="num-col">${formatarMoeda(e.encargosFgts)}</td>
                <td class="num-col" style="font-weight: 600;">${formatarMoeda(e.totalFgts)}</td>
                <td class="num-col">${e.qtdTrabalhadoresConsignado}</td>
                <td class="num-col" style="font-weight: 600;">${formatarMoeda(e.totalConsignado)}</td>
                <td class="num-col" style="font-weight: 700; color: var(--cor-destaque, #2563eb);">R$ ${formatarMoeda(e.totalRateado)}</td>
                <td class="num-col">${e.percentualTotal.toFixed(2)}%</td>
            `;
            tabelaRateioBody.appendChild(tr);
        }

        const totalRescInd = tot.fgtsRescisorio + tot.indCompensatoria + tot.fgtsProcesso;
        tabelaRateioFoot.innerHTML = `
            <tr>
                <th>TOTAL GERAL (${tot.qtdEstabelecimentos} CNPJs)</th>
                <th class="num-col">${tot.qtdTrabalhadoresFgts}</th>
                <th class="num-col">${formatarMoeda(tot.baseFgts)}</th>
                <th class="num-col">${formatarMoeda(tot.fgtsMensal)}</th>
                <th class="num-col">${formatarMoeda(totalRescInd)}</th>
                <th class="num-col">${formatarMoeda(tot.encargosFgts)}</th>
                <th class="num-col">R$ ${formatarMoeda(tot.fgtsRateado)}</th>
                <th class="num-col">${tot.qtdTrabalhadoresConsignadoAlocados}</th>
                <th class="num-col">R$ ${formatarMoeda(tot.consignadoAlocado)}</th>
                <th class="num-col" style="color: var(--cor-destaque, #2563eb);">R$ ${formatarMoeda(tot.geralRateado)}</th>
                <th class="num-col">100,00%</th>
            </tr>
        `;

        consolidadoSection.style.display = 'block';
    }

    function popularFiltroCnpj(rateio) {
        const valorAtual = filtroDetalheCnpj.value;
        filtroDetalheCnpj.innerHTML = '<option value="">Todos os CNPJs</option>';
        for (const e of rateio?.estabelecimentos || []) {
            const opt = document.createElement('option');
            opt.value = e.cnpj;
            opt.textContent = `${e.cnpj} (R$ ${formatarMoeda(e.totalRateado)})`;
            filtroDetalheCnpj.appendChild(opt);
        }
        if (Array.from(filtroDetalheCnpj.options).some((o) => o.value === valorAtual)) {
            filtroDetalheCnpj.value = valorAtual;
        }
    }

    function renderizarDetalhamentoCnpjs(rateio) {
        if (!rateio || rateio.estabelecimentos.length === 0) {
            detalhamentoSection.style.display = 'none';
            return;
        }

        const cnpjSelecionado = filtroDetalheCnpj.value;
        const termo = (buscaDetalheTrab.value || '').trim().toLowerCase();
        const { traduzirOrigemVinculo } = window.TotvsRateioFgtsExport;

        detalhamentoContainer.innerHTML = '';
        let exibidos = 0;

        for (const e of rateio.estabelecimentos) {
            if (cnpjSelecionado && e.cnpj !== cnpjSelecionado) continue;

            const trabsFgtsFiltrados = termo
                ? e.trabalhadoresFgts.filter((t) =>
                    (t.nome || '').toLowerCase().includes(termo) ||
                    (t.cpf || '').toLowerCase().includes(termo) ||
                    (t.matricula || '').toLowerCase().includes(termo))
                : e.trabalhadoresFgts;

            const trabsConsigFiltrados = termo
                ? e.trabalhadoresConsignado.filter((t) =>
                    (t.nome || '').toLowerCase().includes(termo) ||
                    (t.cpf || '').toLowerCase().includes(termo) ||
                    (t.matricula || '').toLowerCase().includes(termo))
                : e.trabalhadoresConsignado;

            if (termo && trabsFgtsFiltrados.length === 0 && trabsConsigFiltrados.length === 0) {
                continue;
            }

            exibidos += 1;
            const details = document.createElement('details');
            details.className = 'cnpj-detail-card';
            if (termo || cnpjSelecionado) {
                details.open = true;
            }

            const summary = document.createElement('summary');
            summary.innerHTML = `
                <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                    <span style="font-weight: 700; font-size: 1rem; color: var(--cor-texto-principal, #1e293b);">▸ ${escapeHtml(e.cnpj)}</span>
                    <span style="font-size: 0.82rem; color: var(--cor-texto-secundario, #64748b);">
                        ${e.qtdTrabalhadoresFgts} trab. FGTS • ${e.qtdTrabalhadoresConsignado} trab. Consignado
                    </span>
                </div>
                <div style="display: flex; align-items: center; gap: 14px; flex-wrap: wrap; font-size: 0.86rem; font-variant-numeric: tabular-nums;">
                    <span>FGTS: <strong>R$ ${formatarMoeda(e.totalFgts)}</strong></span>
                    <span>Consignado: <strong>R$ ${formatarMoeda(e.totalConsignado)}</strong></span>
                    <span style="color: var(--cor-destaque, #2563eb); font-weight: 700;">Total CNPJ: R$ ${formatarMoeda(e.totalRateado)} (${e.percentualTotal.toFixed(2)}%)</span>
                </div>
            `;
            details.appendChild(summary);

            const body = document.createElement('div');
            body.className = 'cnpj-detail-body';

            // Bloco 1: Tipos de Valor FGTS
            if (Array.isArray(e.tiposValor) && e.tiposValor.length > 0 && !termo) {
                const blocoTv = document.createElement('div');
                blocoTv.innerHTML = `
                    <h3 class="cnpj-subblock-title">Composição do FGTS por Tipo de Valor</h3>
                    <div class="table-responsive" tabindex="0" role="region" aria-label="Tipos de valor FGTS do CNPJ ${escapeHtml(e.cnpj)}">
                        <table class="data-table">
                            <thead>
                                <tr>
                                    <th>Tipo de Valor</th>
                                    <th class="num-col">Trab.</th>
                                    <th class="num-col">Base (R$)</th>
                                    <th class="num-col">FGTS Mensal (R$)</th>
                                    <th class="num-col">Resc. / Ind. (R$)</th>
                                    <th class="num-col">Encargos (R$)</th>
                                    <th class="num-col">Total (R$)</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${e.tiposValor.map((tv) => `
                                    <tr>
                                        <td>${escapeHtml(tv.tipoValor)}</td>
                                        <td class="num-col">${tv.qtdTrabalhadores}</td>
                                        <td class="num-col">${formatarMoeda(tv.base)}</td>
                                        <td class="num-col">${formatarMoeda(tv.fgtsMensal)}</td>
                                        <td class="num-col">${formatarMoeda(tv.fgtsRescisorio + tv.indCompensatoria + tv.fgtsProcesso)}</td>
                                        <td class="num-col">${formatarMoeda(tv.encargos)}</td>
                                        <td class="num-col" style="font-weight: 600;">${formatarMoeda(tv.total)}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                `;
                body.appendChild(blocoTv);
            }

            // Bloco 2: Trabalhadores de Consignado vinculados ao CNPJ
            if (trabsConsigFiltrados.length > 0) {
                const blocoConsig = document.createElement('div');
                const somaConsigBloco = trabsConsigFiltrados.reduce((acc, t) => acc + t.total, 0);
                blocoConsig.innerHTML = `
                    <h3 class="cnpj-subblock-title">Trabalhadores com Consignado neste CNPJ (${trabsConsigFiltrados.length})</h3>
                    <div class="table-responsive" tabindex="0" role="region" aria-label="Consignado do CNPJ ${escapeHtml(e.cnpj)}">
                        <table class="data-table">
                            <thead>
                                <tr>
                                    <th>Trabalhador</th>
                                    <th>CPF</th>
                                    <th>Matrícula</th>
                                    <th>Vínculo</th>
                                    <th class="num-col">Contratos</th>
                                    <th>Detalhe dos Contratos</th>
                                    <th class="num-col">Total Consignado (R$)</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${trabsConsigFiltrados.map((tc) => `
                                    <tr>
                                        <td>${escapeHtml(tc.nome)}</td>
                                        <td>${escapeHtml(tc.cpf)}</td>
                                        <td>${escapeHtml(tc.matricula)}</td>
                                        <td>${escapeHtml(traduzirOrigemVinculo(tc.origemVinculo))}</td>
                                        <td class="num-col">${tc.qtdContratos}</td>
                                        <td style="font-size: 0.78rem; color: var(--cor-texto-secundario, #64748b);">
                                            ${(tc.contratos || []).map((ct) => `${escapeHtml(ct.numeroContrato)} (Bco ${escapeHtml(ct.instituicaoFinanceira)}: R$ ${formatarMoeda(ct.valor)})`).join(' • ')}
                                        </td>
                                        <td class="num-col" style="font-weight: 600;">${formatarMoeda(tc.total)}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                            <tfoot>
                                <tr>
                                    <th colspan="6">SUBTOTAL CONSIGNADO</th>
                                    <th class="num-col">R$ ${formatarMoeda(somaConsigBloco)}</th>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                `;
                body.appendChild(blocoConsig);
            }

            // Bloco 3: Trabalhadores do FGTS deste CNPJ
            if (trabsFgtsFiltrados.length > 0) {
                const blocoFgts = document.createElement('div');
                const somaBaseBloco = trabsFgtsFiltrados.reduce((acc, t) => acc + t.base, 0);
                const somaFgtsBloco = trabsFgtsFiltrados.reduce((acc, t) => acc + (t.totalLinha ?? t.fgts), 0);
                blocoFgts.innerHTML = `
                    <details ${termo ? 'open' : ''}>
                        <summary style="cursor: pointer; font-weight: 600; color: var(--cor-destaque, #2563eb); padding: 6px 0; background: transparent;">
                            Relação de Trabalhadores FGTS deste CNPJ (${trabsFgtsFiltrados.length})
                        </summary>
                        <div class="table-responsive" tabindex="0" role="region" aria-label="Trabalhadores FGTS do CNPJ ${escapeHtml(e.cnpj)}" style="margin-top: 8px;">
                            <table class="data-table">
                                <thead>
                                    <tr>
                                        <th>Trabalhador</th>
                                        <th>Matrícula</th>
                                        <th>CPF</th>
                                        <th>Cat.</th>
                                        <th>Tipo</th>
                                        <th class="num-col">Base (R$)</th>
                                        <th class="num-col">FGTS (R$)</th>
                                        <th class="num-col">Encargos (R$)</th>
                                        <th class="num-col">Total (R$)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${trabsFgtsFiltrados.map((tf) => `
                                        <tr>
                                            <td>${escapeHtml(tf.nome)}</td>
                                            <td>${escapeHtml(tf.matricula)}</td>
                                            <td>${escapeHtml(tf.cpf)}</td>
                                            <td>${escapeHtml(tf.categoria)}</td>
                                            <td>${escapeHtml(tf.tipoDeposito)}</td>
                                            <td class="num-col">${formatarMoeda(tf.base)}</td>
                                            <td class="num-col">${formatarMoeda(tf.fgts)}</td>
                                            <td class="num-col">${formatarMoeda(tf.encargos || 0)}</td>
                                            <td class="num-col" style="font-weight: 600;">${formatarMoeda(tf.totalLinha ?? tf.fgts)}</td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                                <tfoot>
                                    <tr>
                                        <th colspan="5">SUBTOTAL TRABALHADORES FGTS</th>
                                        <th class="num-col">R$ ${formatarMoeda(somaBaseBloco)}</th>
                                        <th colspan="2"></th>
                                        <th class="num-col">R$ ${formatarMoeda(somaFgtsBloco)}</th>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </details>
                `;
                body.appendChild(blocoFgts);
            }

            details.appendChild(body);
            detalhamentoContainer.appendChild(details);
        }

        if (exibidos === 0) {
            const vazio = document.createElement('p');
            vazio.style.color = 'var(--cor-texto-secundario, #64748b)';
            vazio.textContent = 'Nenhum trabalhador ou CNPJ encontrado para o filtro informado.';
            detalhamentoContainer.appendChild(vazio);
        }

        detalhamentoSection.style.display = 'block';
    }

    function recalcularERenderizar() {
        const engine = window.TotvsRateioFgtsEngine;
        if (!engine) return;

        estado.rateio = engine.calcularRateioFgtsPorCnpj({
            gfd: estado.gfd,
            fgtsDigital: estado.fgtsDigital,
            fgtsConsignado: estado.fgtsConsignado,
            alocacoesManuais: estado.alocacoesManuais
        });

        atualizarBarraMeta(estado.rateio);
        renderizarAlertas(estado.rateio);
        renderizarPendencias(estado.rateio);
        renderizarConsolidado(estado.rateio);
        popularFiltroCnpj(estado.rateio);
        renderizarDetalhamentoCnpjs(estado.rateio);
    }

    function limparSlot(slot) {
        estado[slot] = null;
        if (slot === 'fgtsConsignado' || slot === 'fgtsDigital') {
            estado.alocacoesManuais = {};
        }
        atualizarStatusSlot(slot, 'Aguardando arquivo', false, false);
        recalcularERenderizar();
    }

    function limparTudo() {
        for (const s of SLOTS) {
            estado[s] = null;
            atualizarStatusSlot(s, 'Aguardando arquivo', false, false);
        }
        estado.alocacoesManuais = {};
        estado.rateio = null;
        if (fileInput) fileInput.value = '';
        recalcularERenderizar();
        notificar('Arquivos removidos.', 'info');
    }

    async function processarArquivoPdf(file) {
        const nomeArquivo = file.name || 'arquivo.pdf';
        if (!/\.pdf$/i.test(nomeArquivo)) {
            notificar(`"${nomeArquivo}" ignorado: envie apenas arquivos PDF.`, 'error');
            return false;
        }

        const parser = window.TotvsFgtsParser;
        if (!parser) {
            notificar('Parser de FGTS ainda não carregado.', 'error');
            return false;
        }

        try {
            const paginas = await extrairPaginasPdfComCoordenadas(file);
            const tipo = parser.detectarTipoRelatorio(paginas);
            const slot = TIPO_PARA_SLOT[tipo];

            if (!slot) {
                notificar(`"${nomeArquivo}" não foi reconhecido como GFD, Detalhe FGTS ou Detalhe Consignado.`, 'error');
                return false;
            }

            if (slot === 'gfd') {
                const parsed = parser.parseGfdGuiaFgts(paginas);
                estado.gfd = parsed;
                atualizarStatusSlot(
                    'gfd',
                    `${nomeArquivo} — Guia ${parsed.meta.numeroGuia || '-'} • Total: R$ ${formatarMoeda(parsed.valorRecolher)}`,
                    true,
                    false
                );
                notificar('GFD - Guia do FGTS Digital importada!', 'success');
            } else if (slot === 'fgtsDigital') {
                const parsed = parser.parseFgtsDigitalFgts(paginas);
                estado.fgtsDigital = parsed;
                atualizarStatusSlot(
                    'fgtsDigital',
                    `${nomeArquivo} — ${parsed.estabelecimentos.length} CNPJs • FGTS: R$ ${formatarMoeda(parsed.totalFgts)}`,
                    true,
                    false
                );
                notificar('Detalhe da Guia (FGTS) importado!', 'success');
            } else if (slot === 'fgtsConsignado') {
                const parsed = parser.parseFgtsDigitalConsignado(paginas);
                estado.fgtsConsignado = parsed;
                atualizarStatusSlot(
                    'fgtsConsignado',
                    `${nomeArquivo} — ${parsed.trabalhadores.length} trab. • Consignado: R$ ${formatarMoeda(parsed.total)}`,
                    true,
                    false
                );
                notificar('Detalhe da Guia (Consignado) importado!', 'success');
            }

            return true;
        } catch (err) {
            console.error(err);
            notificar(`Erro ao ler "${nomeArquivo}": ${err.message || err}`, 'error');
            return false;
        }
    }

    async function processarLoteArquivos(fileList) {
        const lista = Array.from(fileList || []);
        if (lista.length === 0) return;

        let houveErro = false;
        for (const file of lista) {
            const ok = await processarArquivoPdf(file);
            if (!ok) houveErro = true;
        }

        recalcularERenderizar();

        if (fileInput) {
            document.dispatchEvent(new CustomEvent('uploader:complete', {
                detail: { input: fileInput, error: houveErro }
            }));
            setTimeout(() => {
                fileInput.value = '';
            }, 0);
        }
    }

    document.addEventListener('change', (e) => {
        if (e.target && e.target.id === 'file-input-rateio') {
            if (e.target.files && e.target.files.length > 0) {
                processarLoteArquivos(e.target.files);
            }
        } else if (e.target && e.target.classList.contains('select-alocacao-cnpj')) {
            const chave = e.target.getAttribute('data-chave');
            const cnpjEscolhido = e.target.value;
            if (chave) {
                if (cnpjEscolhido) {
                    estado.alocacoesManuais[chave] = cnpjEscolhido;
                } else {
                    delete estado.alocacoesManuais[chave];
                }
                recalcularERenderizar();
            }
        }
    });

    for (const slot of SLOTS) {
        const btn = document.querySelector(`.btn-limpar-slot[data-slot="${slot}"]`);
        if (btn) {
            btn.addEventListener('click', () => limparSlot(slot));
        }
    }

    if (btnLimparTudo) btnLimparTudo.addEventListener('click', limparTudo);
    if (filtroDetalheCnpj) filtroDetalheCnpj.addEventListener('change', () => renderizarDetalhamentoCnpjs(estado.rateio));
    if (buscaDetalheTrab) buscaDetalheTrab.addEventListener('input', () => renderizarDetalhamentoCnpjs(estado.rateio));

    if (btnExpandirTodos) {
        btnExpandirTodos.addEventListener('click', () => {
            detalhamentoContainer.querySelectorAll('details.cnpj-detail-card').forEach((d) => { d.open = true; });
        });
    }
    if (btnRecolherTodos) {
        btnRecolherTodos.addEventListener('click', () => {
            detalhamentoContainer.querySelectorAll('details.cnpj-detail-card').forEach((d) => { d.open = false; });
        });
    }

    if (btnCopiarRateio) {
        btnCopiarRateio.addEventListener('click', async () => {
            if (!estado.rateio) return;
            const r = estado.rateio;
            const linhas = [
                `Rateio FGTS Digital por CNPJ — Guia ${r.meta.numeroGuia || '-'} (${r.meta.competencia || '-'})`,
                `Empregador: ${r.meta.empregador || '-'} ${r.meta.nomeEmpregador || ''}`.trim(),
                ''
            ];
            for (const e of r.estabelecimentos) {
                linhas.push(`${e.cnpj} | FGTS: R$ ${formatarMoeda(e.totalFgts)} | Consignado: R$ ${formatarMoeda(e.totalConsignado)} | Total: R$ ${formatarMoeda(e.totalRateado)} (${e.percentualTotal.toFixed(2)}%)`);
            }
            linhas.push('');
            linhas.push(`TOTAL RATEADO: R$ ${formatarMoeda(r.totais.geralRateado)} (FGTS: R$ ${formatarMoeda(r.totais.fgtsRateado)} | Consignado: R$ ${formatarMoeda(r.totais.consignadoAlocado)})`);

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
                window.TotvsRateioFgtsExport.exportarExcelRateio(estado.rateio);
                notificar('Planilha Excel gerada com sucesso!', 'success');
            } catch (err) {
                notificar(err.message || 'Erro ao exportar Excel.', 'error');
            }
        });
    }

    if (btnExportarPdf) {
        btnExportarPdf.addEventListener('click', async () => {
            try {
                await window.TotvsRateioFgtsExport.exportarPdfRateio(estado.rateio);
                notificar('PDF gerado com sucesso!', 'success');
            } catch (err) {
                console.error(err);
                notificar(err.message || 'Erro ao exportar PDF.', 'error');
            }
        });
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciarRateioFgtsPorCnpj);
} else {
    iniciarRateioFgtsPorCnpj();
}
