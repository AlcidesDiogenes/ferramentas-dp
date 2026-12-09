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
document.addEventListener('DOMContentLoaded', () => {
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
        folha: 'Folha Analítica',
        fgtsConsignado: 'FGTS Digital — Consignado',
        fgtsDigital: 'FGTS Digital — FGTS',
        reFgts: 'RE do FGTS'
    };

    const btnLimparTudo = document.getElementById('btn-limpar-tudo');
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

    const cruzFgtsSection = document.getElementById('cruzamento-fgts-section');
    const kpisCruzFgts = document.getElementById('kpis-cruz-fgts');
    const blocoFaltantesFgts = document.getElementById('bloco-faltantes-fgts');
    const tabelaFaltantesBody = document.getElementById('tabela-faltantes-fgts-body');
    const tabelaFaltantesFoot = document.getElementById('tabela-faltantes-fgts-foot');
    const tabelaConciliacaoEstabBody = document.getElementById('tabela-conciliacao-estab-body');
    const tabelaConciliacaoEstabFoot = document.getElementById('tabela-conciliacao-estab-foot');

    // Seção RE do FGTS
    const reFgtsSection = document.getElementById('re-fgts-section');
    const kpisReFgts = document.getElementById('kpis-re-fgts');
    const tabelaDesligadosBody = document.getElementById('tabela-desligados-re-body');
    const tabelaDesligadosFoot = document.getElementById('tabela-desligados-re-foot');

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

    function atualizarStatusSlot(slot, texto, isSucesso, isErro) {
        const card = document.getElementById(`slot-${slot}`);
        const statusEl = document.getElementById(`status-slot-${slot}`);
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
            kpisSection.style.display = 'none';
            rubricasSection.style.display = 'none';
            colaboradoresSection.style.display = 'none';
            return;
        }

        kpisGrid.innerHTML = '';
        const conf = res.conferenciaTotalEmpresa;

        kpisGrid.appendChild(
            criarKpiCard(
                'Total Descontado (Colaboradores)',
                `R$ ${formatarMoeda(res.totalGeral)}`,
                `${res.colaboradores.length} colaborador(es) com eConsignado`,
                'var(--cor-destaque, #2563eb)'
            )
        );

        if (conf.encontrado) {
            const bateu = conf.status === 'ok';
            kpisGrid.appendChild(
                criarKpiCard(
                    'Total Empresa PDF (Descontos)',
                    `R$ ${formatarMoeda(conf.totalEmpresaPdf)}`,
                    bateu ? 'Conferido 100% com os colaboradores' : `Diferença de R$ ${formatarMoeda(conf.diferenca)}`,
                    bateu ? 'var(--cor-text-success, #047857)' : 'var(--cor-text-danger, #b91c1c)'
                )
            );
        } else {
            kpisGrid.appendChild(
                criarKpiCard('Total Empresa PDF (Descontos)', 'Não localizado', 'Bloco Total Empresa não encontrado no PDF')
            );
        }

        kpisGrid.appendChild(
            criarKpiCard('Rubricas de Consignado', String(res.resumoRubricas.length), 'Identificadas na coluna Descontos')
        );

        kpisGrid.appendChild(
            criarKpiCard(
                'Colaboradores Analisados',
                String(res.meta.totalColaboradoresAnalisados),
                `${res.colaboradores.length} com desconto • ${Math.max(0, res.meta.totalColaboradoresAnalisados - res.colaboradores.length)} sem desconto`
            )
        );
        kpisSection.style.display = 'block';

        // Rubricas
        tabelaRubricasBody.innerHTML = '';
        tabelaRubricasFoot.innerHTML = '';
        rubricasResumoMeta.textContent = `${res.resumoRubricas.length} rubrica(s) • Total: R$ ${formatarMoeda(res.totalGeral)}`;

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
                'FGTS Total Geral (RE)',
                `R$ ${formatarMoeda(re.totalFgts)}`,
                `${re.meta.qtdTotal} trabalhadores • Base: R$ ${formatarMoeda(re.totalBase)}`,
                'var(--cor-destaque, #2563eb)'
            )
        );
        kpisReFgts.appendChild(
            criarKpiCard(
                'FGTS dos Desligados',
                `R$ ${formatarMoeda(re.desligadosFgts)}`,
                `${re.desligados.length} desligado(s) • Base: R$ ${formatarMoeda(re.desligadosBase)}`,
                re.desligados.length > 0 ? 'var(--cor-text-danger, #b91c1c)' : 'var(--cor-text-success, #047857)'
            )
        );
        kpisReFgts.appendChild(
            criarKpiCard(
                'FGTS Total sem Desligados',
                `R$ ${formatarMoeda(re.semDesligadosFgts)}`,
                `${re.meta.qtdAtivos} ativo(s) • Base: R$ ${formatarMoeda(re.semDesligadosBase)}`,
                'var(--cor-text-success, #047857)'
            )
        );

        tabelaDesligadosBody.innerHTML = '';
        tabelaDesligadosFoot.innerHTML = '';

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
                'Total Consignado na Guia',
                `R$ ${formatarMoeda(fc.total)}`,
                `${fc.meta.qtdTrabalhadoresCalculada} trabalhador(es) • ${fc.meta.qtdContratos} contrato(s)`,
                'var(--cor-destaque, #2563eb)'
            )
        );
        if (fc.meta.totalGuiaCentavos > 0) {
            kpisFgtsConsig.appendChild(
                criarKpiCard(
                    'Total da Guia (FGTS + Consignado)',
                    `R$ ${formatarMoeda(fc.meta.totalGuia)}`,
                    `Vencimento: ${fc.meta.vencimento || '-'}`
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
                'Total FGTS na Guia',
                `R$ ${formatarMoeda(fd.totalFgts)}`,
                `${fd.meta.qtdTrabalhadoresCalculada} trabalhador(es) • Base: R$ ${formatarMoeda(fd.totalBase)}`,
                'var(--cor-destaque, #2563eb)'
            )
        );
        if (fd.meta.totalGuiaCentavos > 0) {
            kpisFgtsDigital.appendChild(
                criarKpiCard(
                    'Total da Guia (FGTS + Consignado)',
                    `R$ ${formatarMoeda(fd.meta.totalGuia)}`,
                    `Consignado implícito: R$ ${formatarMoeda(fd.meta.consignadoImplicito)}`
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
            <td>TOTAL (${fd.estabelecimentos.length} estabelecimento(s))</td>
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
            criarKpiCard('eConsignado na Folha', `R$ ${formatarMoeda(cruz.totalFolha)}`, 'Soma dos colaboradores na Folha Analítica', 'var(--cor-destaque, #2563eb)')
        );
        kpisCruzConsig.appendChild(
            criarKpiCard('Consignado na Guia (FGTS Digital)', `R$ ${formatarMoeda(cruz.totalGuia)}`, 'Total Consignado no Detalhe da Guia')
        );
        const bateu = cruz.diferencaTotalCentavos === 0 && cruz.qtdDivergentes === 0 && cruz.qtdSoFolha === 0 && cruz.qtdSoGuia === 0;
        kpisCruzConsig.appendChild(
            criarKpiCard(
                'Diferença (Folha − Guia)',
                `R$ ${formatarMoeda(cruz.diferencaTotal)}`,
                `${cruz.qtdOk} OK • ${cruz.qtdDivergentes} divergente(s) • ${cruz.qtdSoFolha} só Folha • ${cruz.qtdSoGuia} só Guia`,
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
            so_folha: { texto: '⚠ Só na Folha', cor: 'var(--cor-text-danger, #b91c1c)' },
            so_guia: { texto: '⚠ Só no FGTS Digital', cor: 'var(--cor-text-danger, #b91c1c)' }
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
            <td colspan="3">TOTAL (${filtrados.length} colaborador(es))</td>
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
            criarKpiCard('RE sem Desligados', `R$ ${formatarMoeda(cruz.reSemDesligadosFgts)}`, `${cruz.desligadosQtd} desligado(s) abatido(s): R$ ${formatarMoeda(cruz.desligadosFgts)}`, 'var(--cor-destaque, #2563eb)')
        );
        kpisCruzFgts.appendChild(
            criarKpiCard('FGTS Digital (Guia)', `R$ ${formatarMoeda(cruz.fgtsDigitalFgts)}`, `Base: R$ ${formatarMoeda(cruz.fgtsDigitalBase)}`)
        );
        kpisCruzFgts.appendChild(
            criarKpiCard(
                'Faltantes no FGTS Digital',
                `${cruz.faltantesNoFgtsDigital.length} trab. (R$ ${formatarMoeda(cruz.faltantesFgts)})`,
                `Base faltante: R$ ${formatarMoeda(cruz.faltantesBase)}`,
                cruz.faltantesNoFgtsDigital.length > 0 ? 'var(--cor-text-danger, #b91c1c)' : 'var(--cor-text-success, #047857)'
            )
        );
        kpisCruzFgts.appendChild(
            criarKpiCard(
                'Dif. Residual (Arredondamento)',
                `R$ ${formatarMoeda(cruz.difArredondamento)}`,
                'Diferença de centavos após abater desligados e faltantes',
                'var(--cor-text-success, #047857)'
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
                <td colspan="4">TOTAL FALTANTES (${cruz.faltantesNoFgtsDigital.length})</td>
                <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(cruz.faltantesBase)}</td>
                <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(cruz.faltantesFgts)}</td>
            `;
            tabelaFaltantesFoot.appendChild(trFoot);
            blocoFaltantesFgts.style.display = 'block';
        } else {
            blocoFaltantesFgts.style.display = 'none';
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
            <td colspan="6">TOTAL CONCILIADO</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(totReAj / 100)}</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(totDig / 100)}</td>
            <td style="text-align: right; font-variant-numeric: tabular-nums;">R$ ${formatarMoeda(totDif / 100)}</td>
        `;
        tabelaConciliacaoEstabFoot.appendChild(trEstFoot);

        cruzFgtsSection.style.display = 'block';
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
    }

    function limparSlot(slot) {
        estado[slot] = null;
        const input = document.getElementById(`file-input-${slot}`);
        if (input) input.value = '';
        atualizarStatusSlot(slot, 'Nenhum arquivo carregado', false, false);
        recalcularERenderizar();
    }

    function limparTudo() {
        for (const s of SLOTS) {
            estado[s] = null;
            const input = document.getElementById(`file-input-${s}`);
            if (input) input.value = '';
            atualizarStatusSlot(s, 'Nenhum arquivo carregado', false, false);
        }
        if (filtroColaborador) filtroColaborador.value = '';
        if (filtroRubrica) filtroRubrica.value = '';
        if (buscaCruzConsig) buscaCruzConsig.value = '';
        if (filtroCruzConsig) filtroCruzConsig.value = '';
        if (buscaFgtsConsig) buscaFgtsConsig.value = '';
        recalcularERenderizar();
    }

    async function processarArquivoSlot(slotSolicitado, file) {
        if (!file) return;
        if (!file.name.toLowerCase().endsWith('.pdf')) {
            notificar('Selecione um arquivo .pdf válido.', 'error');
            return;
        }

        atualizarStatusSlot(slotSolicitado, 'Processando PDF...', false, false);

        try {
            const paginas = await extrairPaginasPdfComCoordenadas(file);
            const tipoDetectado = window.TotvsFgtsParser.detectarTipoRelatorio(paginas);
            const slotReal = TIPO_PARA_SLOT[tipoDetectado] || slotSolicitado;

            if (tipoDetectado !== 'desconhecido' && slotReal !== slotSolicitado) {
                atualizarStatusSlot(slotSolicitado, estado[slotSolicitado] ? statusAtualTexto(slotSolicitado) : 'Nenhum arquivo carregado', Boolean(estado[slotSolicitado]), false);
                notificar(`Arquivo identificado como "${NOME_SLOT[slotReal]}" e carregado automaticamente no painel correspondente.`, 'info');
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

            recalcularERenderizar();
            notificar(`${NOME_SLOT[slotReal]} processado com sucesso!`, 'success');
        } catch (err) {
            console.error(err);
            atualizarStatusSlot(slotSolicitado, `✗ ${err.message || 'Erro ao processar PDF'}`, false, true);
            notificar(err.message || 'Erro ao ler o PDF.', 'error');
        }
    }

    function statusAtualTexto(slot) {
        const el = document.getElementById(`status-slot-${slot}`);
        return el ? el.textContent : 'Nenhum arquivo carregado';
    }

    // Bind dos 4 slots (input + drag-and-drop)
    for (const slot of SLOTS) {
        const input = document.getElementById(`file-input-${slot}`);
        const card = document.getElementById(`slot-${slot}`);
        const btnClear = document.querySelector(`.btn-limpar-slot[data-slot="${slot}"]`);

        if (input) {
            input.addEventListener('change', (e) => {
                const file = e.target.files && e.target.files[0];
                if (file) processarArquivoSlot(slot, file);
            });
        }

        if (btnClear) {
            btnClear.addEventListener('click', () => limparSlot(slot));
        }

        if (card) {
            card.addEventListener('dragover', (e) => {
                e.preventDefault();
                card.style.backgroundColor = 'var(--cor-hover-item, #f1f5f9)';
            });
            card.addEventListener('dragleave', () => {
                card.style.backgroundColor = 'var(--cor-card-subtle-bg, #f8fafc)';
            });
            card.addEventListener('drop', (e) => {
                e.preventDefault();
                card.style.backgroundColor = 'var(--cor-card-subtle-bg, #f8fafc)';
                const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
                if (file) processarArquivoSlot(slot, file);
            });
        }
    }

    if (btnLimparTudo) btnLimparTudo.addEventListener('click', limparTudo);
    if (filtroColaborador) filtroColaborador.addEventListener('input', renderizarColaboradoresFolha);
    if (filtroRubrica) filtroRubrica.addEventListener('change', renderizarColaboradoresFolha);
    if (filtroCruzConsig) filtroCruzConsig.addEventListener('change', renderizarCruzamentoConsignado);
    if (buscaCruzConsig) buscaCruzConsig.addEventListener('input', renderizarCruzamentoConsignado);
    if (buscaFgtsConsig) buscaFgtsConsig.addEventListener('input', renderizarFgtsConsignado);

    if (btnCopiarResumo) {
        btnCopiarResumo.addEventListener('click', async () => {
            const linhas = ['Resumo — Análise de Consignado e FGTS'];
            if (estado.folha) {
                linhas.push(`• Folha Analítica (eConsignado): R$ ${formatarMoeda(estado.folha.totalGeral)} (${estado.folha.colaboradores.length} colab.)`);
            }
            if (estado.fgtsConsignado) {
                linhas.push(`• FGTS Digital (Consignado): R$ ${formatarMoeda(estado.fgtsConsignado.total)} (${estado.fgtsConsignado.meta.qtdTrabalhadoresCalculada} trab.)`);
            }
            if (estado.cruzamentos.consignadoFolhaVsGuia) {
                const c = estado.cruzamentos.consignadoFolhaVsGuia;
                linhas.push(`  -> Diferença Consignado (Folha - Guia): R$ ${formatarMoeda(c.diferencaTotal)} (${c.qtdDivergentes} diverg., ${c.qtdSoFolha} só Folha, ${c.qtdSoGuia} só Guia)`);
            }
            if (estado.reFgts) {
                const r = estado.reFgts;
                linhas.push(`• RE do FGTS: Total R$ ${formatarMoeda(r.totalFgts)} | Desligados (${r.desligados.length}): R$ ${formatarMoeda(r.desligadosFgts)} | Sem Desligados: R$ ${formatarMoeda(r.semDesligadosFgts)}`);
            }
            if (estado.fgtsDigital) {
                linhas.push(`• FGTS Digital (FGTS): R$ ${formatarMoeda(estado.fgtsDigital.totalFgts)} (Base: R$ ${formatarMoeda(estado.fgtsDigital.totalBase)})`);
            }
            if (estado.cruzamentos.reVsFgtsDigital) {
                const rf = estado.cruzamentos.reVsFgtsDigital;
                linhas.push(`  -> Faltantes no FGTS Digital: ${rf.faltantesNoFgtsDigital.length} trab. (FGTS: R$ ${formatarMoeda(rf.faltantesFgts)}) | Dif. Arredondamento: R$ ${formatarMoeda(rf.difArredondamento)}`);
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
});
