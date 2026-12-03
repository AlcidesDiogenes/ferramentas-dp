// js/totvs/analise-fechamento.js
/**
 * Controlador da página Análise de Fechamento (TOTVS / Protheus).
 * Suporta upload múltiplo simultâneo (1, 2 ou 3 arquivos):
 * 1. Encargos / GPS (TOTVS Protheus - .csv/.xls/.xlsx)
 * 2. Dirf Mensal / IRRF (TOTVS Protheus - .csv/.xls/.xlsx)
 * 3. Relatório de Débitos - DCTFWeb (.pdf)
 */
document.addEventListener('DOMContentLoaded', () => {
    const fileInput = document.getElementById('file-input-unificado');
    const uploadZone = document.getElementById('upload-zone-unificado');
    const listaArquivosStatus = document.getElementById('lista-arquivos-unificado');
    const btnLimparArquivos = document.getElementById('btn-limpar-arquivos');

    const checkGpsEl = document.getElementById('check-gps');
    const checkDirfEl = document.getElementById('check-dirf');
    const checkDctfwebEl = document.getElementById('check-dctfweb');

    const guiaConsolidadaSection = document.getElementById('guia-consolidada-section');
    const guiaConsolidadaGrid = document.getElementById('guia-consolidada-grid');
    const tabelaGuiaBody = document.getElementById('tabela-guia-consolidada-body');
    const tabelaGuiaFoot = document.getElementById('tabela-guia-consolidada-foot');

    const cruzamentoSection = document.getElementById('cruzamento-section');
    const cruzamentoMeta = document.getElementById('cruzamento-meta');
    const cruzamentoBadgeGeral = document.getElementById('cruzamento-badge-geral');
    const tabelaCruzamentoBody = document.getElementById('tabela-cruzamento-body');
    const tabelaCruzamentoFoot = document.getElementById('tabela-cruzamento-foot');
    const cruzamentoIrrfInfo = document.getElementById('cruzamento-irrf-info');

    const dirfResumoSection = document.getElementById('dirf-resumo-section');
    const dirfMeta = document.getElementById('dirf-meta');
    const dirfTotBase = document.getElementById('dirf-tot-base');
    const dirfTotIr = document.getElementById('dirf-tot-ir');

    const metaSection = document.getElementById('meta-fechamento');
    const metaFilial = document.getElementById('meta-filial');
    const metaDtRef = document.getElementById('meta-dtref');
    const metaEmissao = document.getElementById('meta-emissao');
    const metaQtdCc = document.getElementById('meta-qtd-cc');

    const resumoSection = document.getElementById('resumo-totais-section');
    const totaisResumoMeta = document.getElementById('totais-resumo-meta');
    const kpiGrid = document.getElementById('totais-kpi-grid');

    const detalheSection = document.getElementById('detalhe-cc-section');
    const tabelaHead = document.getElementById('tabela-fechamento-head');
    const tabelaBody = document.getElementById('tabela-fechamento-body');
    const tabelaFoot = document.getElementById('tabela-fechamento-foot');
    const filtroCc = document.getElementById('filtro-cc');

    const btnCopiarTotais = document.getElementById('btn-copiar-totais');
    const btnExportarExcel = document.getElementById('btn-exportar-excel');
    const btnExportarPdf = document.getElementById('btn-exportar-pdf');

    let ultimoResultadoGps = null;
    let ultimoResultadoDirf = null;
    let ultimoResultadoDctfweb = null;
    let ultimoCruzamento = null;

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

    function atualizarCardChecklist(el, estado, mensagem) {
        if (!el) return;
        const iconEl = el.querySelector('.check-icon');
        const statusEl = el.querySelector('.check-status');

        if (estado === 'ok') {
            iconEl.textContent = '✓';
            iconEl.style.color = 'var(--cor-text-success, #16a34a)';
            el.style.borderColor = 'var(--cor-text-success, #16a34a)';
            statusEl.textContent = mensagem;
            statusEl.style.color = 'var(--cor-text-success, #16a34a)';
        } else if (estado === 'erro') {
            iconEl.textContent = '✗';
            iconEl.style.color = 'var(--cor-text-danger, #dc2626)';
            el.style.borderColor = 'var(--cor-text-danger, #dc2626)';
            statusEl.textContent = mensagem;
            statusEl.style.color = 'var(--cor-text-danger, #dc2626)';
        } else {
            iconEl.textContent = '○';
            iconEl.style.color = 'var(--cor-texto-secundario, #64748b)';
            el.style.borderColor = 'var(--cor-borda, #e2e8f0)';
            statusEl.textContent = mensagem || 'Aguardando (opcional)';
            statusEl.style.color = 'var(--cor-texto-secundario, #64748b)';
        }
    }

    function decodificarTextoCsv(arrayBuffer) {
        const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(arrayBuffer);
        if (utf8.includes('\uFFFD')) {
            return new TextDecoder('windows-1252', { fatal: false }).decode(arrayBuffer);
        }
        return utf8;
    }

    function lerPlanilhaParaMatriz(file) {
        return new Promise((resolve, reject) => {
            if (typeof XLSX === 'undefined') {
                reject(new Error('Biblioteca SheetJS (XLSX) ainda não carregada. Tente novamente em instantes.'));
                return;
            }

            const reader = new FileReader();
            const isCsv = file.name.toLowerCase().endsWith('.csv');

            reader.onload = (event) => {
                try {
                    const buffer = event.target.result;
                    let workbook;
                    if (isCsv) {
                        const texto = decodificarTextoCsv(buffer);
                        workbook = XLSX.read(texto, { type: 'string', raw: true });
                    } else {
                        workbook = XLSX.read(new Uint8Array(buffer), { type: 'array', raw: true });
                    }
                    const firstSheetName = workbook.SheetNames[0];
                    const sheet = workbook.Sheets[firstSheetName];
                    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true });
                    resolve(rows);
                } catch (err) {
                    reject(err);
                }
            };

            reader.onerror = () => reject(new Error('Não foi possível ler o arquivo selecionado.'));
            reader.readAsArrayBuffer(file);
        });
    }

    async function extrairTextoPdfPorLinhas(file) {
        if (typeof pdfjsLib === 'undefined') {
            throw new Error('Biblioteca PDF.js ainda não carregada. Tente novamente em instantes.');
        }

        if (pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
            pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        }

        const buffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
        const linhasTotais = [];

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
            const page = await pdf.getPage(pageNum);
            const textContent = await page.getTextContent();
            const gruposY = new Map();

            for (const item of textContent.items) {
                const texto = String(item.str || '').trim();
                if (!texto) continue;
                const y = Math.round((item.transform[5] || 0) / 3) * 3;
                if (!gruposY.has(y)) gruposY.set(y, []);
                gruposY.get(y).push({ x: item.transform[4] || 0, str: texto });
            }

            const ysOrdenados = Array.from(gruposY.keys()).sort((a, b) => b - a);
            for (const y of ysOrdenados) {
                const itensLinha = gruposY.get(y).sort((a, b) => a.x - b.x);
                linhasTotais.push(itensLinha.map((i) => i.str).join(' '));
            }
        }

        return linhasTotais.join('\n');
    }

    function criarTabelaResumo(tituloGrupo, colunas, totaisGerais, linhaTotal) {
        const wrapper = document.createElement('div');

        const heading = document.createElement('h4');
        heading.textContent = tituloGrupo;
        heading.style.cssText = 'margin: 0 0 10px 0; font-size: 0.95rem; font-weight: 700; color: var(--cor-texto-principal, #1e293b);';
        wrapper.appendChild(heading);

        const tableWrap = document.createElement('div');
        tableWrap.className = 'table-responsive';

        const table = document.createElement('table');
        table.className = 'data-table';
        table.style.width = '100%';

        const thead = document.createElement('thead');
        const trHead = document.createElement('tr');
        const thCampo = document.createElement('th');
        thCampo.textContent = 'Descrição';
        const thValor = document.createElement('th');
        thValor.textContent = 'Total (R$)';
        thValor.style.textAlign = 'right';
        thValor.style.whiteSpace = 'nowrap';
        trHead.appendChild(thCampo);
        trHead.appendChild(thValor);
        thead.appendChild(trHead);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        colunas.forEach((col) => {
            const valor = totaisGerais[col.key] || 0;
            const tr = document.createElement('tr');
            const tdNome = document.createElement('td');
            tdNome.textContent = col.label;
            const tdVal = document.createElement('td');
            tdVal.textContent = formatarMoeda(valor);
            tdVal.style.textAlign = 'right';
            tdVal.style.whiteSpace = 'nowrap';
            tdVal.style.fontVariantNumeric = 'tabular-nums';
            if (valor === 0) {
                tdVal.style.color = 'var(--cor-texto-secundario, #64748b)';
            } else {
                tdVal.style.fontWeight = '600';
                tdVal.style.color = 'var(--cor-texto-principal, #1e293b)';
            }
            tr.appendChild(tdNome);
            tr.appendChild(tdVal);
            tbody.appendChild(tr);
        });
        table.appendChild(tbody);

        if (Array.isArray(linhaTotal)) {
            const tfoot = document.createElement('tfoot');
            linhaTotal.forEach((lt) => {
                const trFoot = document.createElement('tr');
                trFoot.style.fontWeight = '700';
                trFoot.style.backgroundColor = 'var(--cor-card-subtle-bg, #f8fafc)';

                const tdLabel = document.createElement('td');
                tdLabel.textContent = lt.label;
                const tdTotal = document.createElement('td');
                tdTotal.textContent = formatarMoeda(lt.valor);
                tdTotal.style.textAlign = 'right';
                tdTotal.style.whiteSpace = 'nowrap';
                tdTotal.style.fontVariantNumeric = 'tabular-nums';
                if (lt.destaque) {
                    tdTotal.style.color = 'var(--cor-destaque, #2563eb)';
                }

                trFoot.appendChild(tdLabel);
                trFoot.appendChild(tdTotal);
                tfoot.appendChild(trFoot);
            });
            table.appendChild(tfoot);
        } else if (linhaTotal) {
            const tfoot = document.createElement('tfoot');
            const trFoot = document.createElement('tr');
            trFoot.style.fontWeight = '700';
            trFoot.style.backgroundColor = 'var(--cor-card-subtle-bg, #f8fafc)';

            const tdLabel = document.createElement('td');
            tdLabel.textContent = linhaTotal.label;
            const tdTotal = document.createElement('td');
            tdTotal.textContent = formatarMoeda(linhaTotal.valor);
            tdTotal.style.textAlign = 'right';
            tdTotal.style.whiteSpace = 'nowrap';
            tdTotal.style.fontVariantNumeric = 'tabular-nums';
            tdTotal.style.color = 'var(--cor-destaque, #2563eb)';

            trFoot.appendChild(tdLabel);
            trFoot.appendChild(tdTotal);
            tfoot.appendChild(trFoot);
            table.appendChild(tfoot);
        }

        tableWrap.appendChild(table);
        wrapper.appendChild(tableWrap);
        return wrapper;
    }

    function criarCardSintese(titulo, valor, opcoes = {}) {
        const card = document.createElement('div');
        card.style.cssText = [
            'padding: 12px 16px',
            'border-radius: var(--borda-raio, 8px)',
            opcoes.destaque
                ? 'background-color: var(--cor-card-bg, #ffffff); border: 2px solid var(--cor-destaque, #2563eb)'
                : 'background-color: var(--cor-card-subtle-bg, #f8fafc); border: 1px solid var(--cor-borda, #e2e8f0)',
            'display: flex',
            'flex-direction: column',
            'gap: 4px'
        ].join(';');

        const label = document.createElement('span');
        label.textContent = titulo;
        label.style.cssText = opcoes.destaque
            ? 'font-size: 0.82rem; font-weight: 700; color: var(--cor-destaque, #2563eb);'
            : 'font-size: 0.82rem; font-weight: 600; color: var(--cor-texto-secundario, #64748b);';

        const num = document.createElement('strong');
        num.textContent = `${opcoes.prefixo || ''}R$ ${formatarMoeda(valor)}`;
        num.style.cssText = `font-size: 1.2rem; font-weight: 700; font-variant-numeric: tabular-nums; color: ${opcoes.corValor || 'var(--cor-texto-principal, #1e293b)'};`;

        card.appendChild(label);
        card.appendChild(num);
        return card;
    }

    function renderizarResumoGps(resultado) {
        kpiGrid.innerHTML = '';
        kpiGrid.style.display = 'block';

        // Faixa superior com a síntese da conta: Encargos Brutos - Abatimentos = Total Líquido
        const sinteseGrid = document.createElement('div');
        sinteseGrid.style.cssText = 'display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; margin-bottom: 20px;';
        sinteseGrid.appendChild(criarCardSintese('Subtotal Encargos (Bruto)', resultado.totalEncargosBruto || 0));
        sinteseGrid.appendChild(criarCardSintese('(-) Abatimentos (Matern. + Sal.Fam.)', resultado.totalAbatimentos || 0, {
            prefixo: '- ',
            corValor: (resultado.totalAbatimentos || 0) > 0 ? 'var(--cor-text-success, #16a34a)' : 'var(--cor-texto-secundario, #64748b)'
        }));
        sinteseGrid.appendChild(criarCardSintese('Total Líquido (Encargos - Abatimentos)', resultado.totalEncargos || 0, {
            destaque: true
        }));
        kpiGrid.appendChild(sinteseGrid);

        // 3 tabelas simples detalhadas sem overflow horizontal
        const tabelasGrid = document.createElement('div');
        tabelasGrid.style.cssText = 'display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 20px; align-items: start;';

        const bases = resultado.colunas.filter((c) => c.grupo === 'base');
        const encargos = resultado.colunas.filter((c) => c.grupo === 'encargo');
        const abatimentos = resultado.colunas.filter((c) => c.grupo === 'abatimento');

        if (totaisResumoMeta) {
            totaisResumoMeta.textContent = `${resultado.centrosCusto.length} centro(s) de custo • Líquido INSS: R$ ${formatarMoeda(resultado.totalEncargos || 0)}`;
        }

        tabelasGrid.appendChild(criarTabelaResumo('Bases', bases, resultado.totaisGerais));
        tabelasGrid.appendChild(
            criarTabelaResumo('Encargos', encargos, resultado.totaisGerais, {
                label: 'Subtotal Encargos',
                valor: resultado.totalEncargosBruto || 0
            })
        );
        tabelasGrid.appendChild(
            criarTabelaResumo('Abatimentos (Deduções)', abatimentos, resultado.totaisGerais, {
                label: 'Total Abatimentos',
                valor: resultado.totalAbatimentos || 0
            })
        );

        kpiGrid.appendChild(tabelasGrid);
    }

    function renderizarTabelaCentrosCusto(resultado, termoFiltro) {
        const termo = (termoFiltro || '').trim().toLowerCase();
        const colunas = resultado.colunas;

        tabelaHead.innerHTML = '';
        ['Filial', 'Centro Custo', 'Descrição'].forEach((nome) => {
            const th = document.createElement('th');
            th.textContent = nome;
            tabelaHead.appendChild(th);
        });
        colunas.forEach((col) => {
            const th = document.createElement('th');
            th.textContent = col.label;
            th.style.textAlign = 'right';
            tabelaHead.appendChild(th);
        });

        const filtrados = resultado.centrosCusto.filter((cc) => {
            if (!termo) return true;
            return (
                cc.codigo.toLowerCase().includes(termo) ||
                cc.descricao.toLowerCase().includes(termo) ||
                cc.filial.toLowerCase().includes(termo)
            );
        });

        tabelaBody.innerHTML = '';
        if (filtrados.length === 0) {
            const tr = document.createElement('tr');
            const td = document.createElement('td');
            td.colSpan = 3 + colunas.length;
            td.textContent = 'Nenhum Centro de Custo encontrado para o filtro informado.';
            td.style.textAlign = 'center';
            td.style.color = 'var(--cor-texto-secundario, #64748b)';
            tr.appendChild(td);
            tabelaBody.appendChild(tr);
        } else {
            filtrados.forEach((cc) => {
                const tr = document.createElement('tr');

                const tdFilial = document.createElement('td');
                tdFilial.textContent = cc.filial || '-';
                tr.appendChild(tdFilial);

                const tdCod = document.createElement('td');
                tdCod.textContent = cc.codigo || '-';
                tr.appendChild(tdCod);

                const tdDesc = document.createElement('td');
                tdDesc.textContent = cc.descricao || '-';
                tr.appendChild(tdDesc);

                colunas.forEach((col) => {
                    const td = document.createElement('td');
                    td.textContent = formatarMoeda(cc.valores[col.key]);
                    td.style.textAlign = 'right';
                    td.style.fontVariantNumeric = 'tabular-nums';
                    tr.appendChild(td);
                });

                tabelaBody.appendChild(tr);
            });
        }

        tabelaFoot.innerHTML = '';
        const trTotal = document.createElement('tr');
        trTotal.style.fontWeight = '700';
        trTotal.style.backgroundColor = 'var(--cor-card-subtle-bg, #f8fafc)';

        const tdLabel = document.createElement('td');
        tdLabel.colSpan = 3;
        tdLabel.textContent = 'TOTAL GERAL';
        trTotal.appendChild(tdLabel);

        colunas.forEach((col) => {
            const td = document.createElement('td');
            td.textContent = formatarMoeda(resultado.totaisGerais[col.key]);
            td.style.textAlign = 'right';
            td.style.fontVariantNumeric = 'tabular-nums';
            trTotal.appendChild(td);
        });
        tabelaFoot.appendChild(trTotal);
    }

    function renderizarDirf(resultado) {
        if (!resultado || !resultado.valido) {
            dirfResumoSection.style.display = 'none';
            return;
        }
        dirfMeta.textContent = `${resultado.colaboradores.length} lançamento(s) • Tot.IR: R$ ${formatarMoeda(resultado.totais.totIr)}`;
        dirfTotBase.textContent = formatarMoeda(resultado.totais.totBase);
        dirfTotIr.textContent = formatarMoeda(resultado.totais.totIr);
        dirfResumoSection.style.display = 'block';
    }

    function renderizarGuiaConsolidada() {
        const temGps = Boolean(ultimoResultadoGps && ultimoResultadoGps.valido);
        const temDirf = Boolean(ultimoResultadoDirf && ultimoResultadoDirf.valido);

        if (!temGps && !temDirf) {
            guiaConsolidadaSection.style.display = 'none';
            return;
        }

        const inssBrutoCent = temGps ? Math.round((ultimoResultadoGps.totalEncargosBruto || 0) * 100) : 0;
        const abatimentosCent = temGps ? Math.round((ultimoResultadoGps.totalAbatimentos || 0) * 100) : 0;
        const inssLiquidoCent = inssBrutoCent - abatimentosCent;
        const irrfCent = temDirf ? Math.round((ultimoResultadoDirf.totais.totIr || 0) * 100) : 0;
        const valorGuiaCent = inssLiquidoCent + irrfCent;

        guiaConsolidadaGrid.innerHTML = '';

        const cardInss = criarCardSintese(
            temGps ? 'INSS Líquido (GPS - Abatimentos)' : 'INSS Líquido (Aguardando GPS)',
            inssLiquidoCent / 100
        );
        if (temGps && abatimentosCent > 0) {
            const sub = document.createElement('span');
            sub.textContent = `Bruto R$ ${formatarMoeda(inssBrutoCent / 100)} − Abat. R$ ${formatarMoeda(abatimentosCent / 100)}`;
            sub.style.cssText = 'font-size: 0.78rem; color: var(--cor-texto-secundario, #64748b);';
            cardInss.appendChild(sub);
        }
        guiaConsolidadaGrid.appendChild(cardInss);

        const cardIrrf = criarCardSintese(
            temDirf ? '(+) IRRF (Dirf Mensal)' : '(+) IRRF (Aguardando Dirf)',
            irrfCent / 100,
            { prefixo: '+ ' }
        );
        guiaConsolidadaGrid.appendChild(cardIrrf);

        const cardGuia = criarCardSintese(
            'Valor Consolidado da Guia (INSS + IRRF)',
            valorGuiaCent / 100,
            { destaque: true }
        );
        guiaConsolidadaGrid.appendChild(cardGuia);

        if (tabelaGuiaBody && tabelaGuiaFoot) {
            const p = temGps ? ultimoResultadoGps.totaisGerais : {};
            const seguradosCent = temGps ? Math.round((p.desInss || 0) * 100) : 0;
            const patronalCent = temGps ? Math.round(((p.empresa || 0) + (p.autPro20 || 0)) * 100) : 0;
            const gilratCent = temGps ? Math.round((p.acTrab || 0) * 100) : 0;
            const terceirosCent = temGps ? Math.round((p.tercei || 0) * 100) : 0;
            const outrosCent = temGps ? Math.round(((p.devoluc || 0) + (p.dissid || 0)) * 100) : 0;

            const linhasGuia = [
                { label: 'INSS Segurados (Des.INSS)', valor: seguradosCent / 100, show: temGps },
                { label: 'INSS Patronal (Empresa + Aut/Pro 20%)', valor: patronalCent / 100, show: temGps },
                { label: 'GILRAT / Ac. Trabalho (Ac.Trab.)', valor: gilratCent / 100, show: temGps },
                { label: 'Outras Entidades / Terceiros (Tercei.)', valor: terceirosCent / 100, show: temGps },
                { label: 'Outros Encargos (Devoluc. + Dissid.)', valor: outrosCent / 100, show: temGps && outrosCent !== 0 },
                { label: '(-) Abatimentos (Matern. + Sal.Fam.)', valor: -(abatimentosCent / 100), show: temGps && abatimentosCent !== 0, abatimento: true },
                { label: 'IRRF Retido (Dirf Mensal)', valor: irrfCent / 100, show: temDirf }
            ].filter((l) => l.show);

            tabelaGuiaBody.innerHTML = '';
            linhasGuia.forEach((l) => {
                const tr = document.createElement('tr');
                const tdLabel = document.createElement('td');
                tdLabel.textContent = l.label;
                const tdVal = document.createElement('td');
                tdVal.textContent = formatarMoeda(l.valor);
                tdVal.style.textAlign = 'right';
                tdVal.style.fontVariantNumeric = 'tabular-nums';
                if (l.abatimento) {
                    tdVal.style.color = 'var(--cor-text-success, #16a34a)';
                    tdVal.style.fontWeight = '600';
                }
                tr.appendChild(tdLabel);
                tr.appendChild(tdVal);
                tabelaGuiaBody.appendChild(tr);
            });

            tabelaGuiaFoot.innerHTML = '';
            const trFoot = document.createElement('tr');
            trFoot.style.fontWeight = '700';
            trFoot.style.backgroundColor = 'var(--cor-card-subtle-bg, #f8fafc)';
            const tdFootLabel = document.createElement('td');
            tdFootLabel.textContent = 'VALOR TOTAL DA GUIA (INSS + IRRF)';
            const tdFootVal = document.createElement('td');
            tdFootVal.textContent = `R$ ${formatarMoeda(valorGuiaCent / 100)}`;
            tdFootVal.style.textAlign = 'right';
            tdFootVal.style.fontVariantNumeric = 'tabular-nums';
            tdFootVal.style.color = 'var(--cor-destaque, #2563eb)';
            trFoot.appendChild(tdFootLabel);
            trFoot.appendChild(tdFootVal);
            tabelaGuiaFoot.appendChild(trFoot);
        }

        guiaConsolidadaSection.style.display = 'block';
    }

    function atualizarCruzamento() {
        const temGps = Boolean(ultimoResultadoGps && ultimoResultadoGps.valido);
        const temDirf = Boolean(ultimoResultadoDirf && ultimoResultadoDirf.valido);
        const temDctf = Boolean(ultimoResultadoDctfweb && ultimoResultadoDctfweb.valido);

        if (!temDctf || (!temGps && !temDirf)) {
            cruzamentoSection.style.display = 'none';
            ultimoCruzamento = null;
            return;
        }

        const cruzamento = window.TotvsFechamentoParser.cruzarProtheusDctfweb(
            ultimoResultadoGps,
            ultimoResultadoDctfweb,
            ultimoResultadoDirf
        );
        ultimoCruzamento = cruzamento;
        if (!cruzamento) {
            guiaConsolidadaSection.style.display = 'none';
        cruzamentoSection.style.display = 'none';
            return;
        }

        const metaParts = [];
        if (ultimoResultadoDctfweb.metadados.contribuinte) metaParts.push(ultimoResultadoDctfweb.metadados.contribuinte);
        if (ultimoResultadoDctfweb.metadados.cnpj) metaParts.push(`CNPJ: ${ultimoResultadoDctfweb.metadados.cnpj}`);
        if (ultimoResultadoDctfweb.metadados.periodoApuracao) metaParts.push(`PA: ${ultimoResultadoDctfweb.metadados.periodoApuracao}`);
        cruzamentoMeta.textContent = metaParts.join(' • ') || 'Comparação entre valores consolidados';

        cruzamentoBadgeGeral.textContent =
            cruzamento.statusGeral === 'Igual'
                ? 'Valores Iguais'
                : `${cruzamento.qtdDivergencias} divergência(s) encontrada(s)`;
        cruzamentoBadgeGeral.style.color =
            cruzamento.statusGeral === 'Igual'
                ? 'var(--cor-text-success, #16a34a)'
                : 'var(--cor-text-danger, #dc2626)';

        tabelaCruzamentoBody.innerHTML = '';
        cruzamento.itens.forEach((item) => {
            const tr = document.createElement('tr');

            const tdLabel = document.createElement('td');
            tdLabel.textContent = item.label;

            const tdPro = document.createElement('td');
            tdPro.textContent = formatarMoeda(item.protheus);
            tdPro.style.textAlign = 'right';
            tdPro.style.fontVariantNumeric = 'tabular-nums';

            const tdDctf = document.createElement('td');
            tdDctf.textContent = formatarMoeda(item.dctfweb);
            tdDctf.style.textAlign = 'right';
            tdDctf.style.fontVariantNumeric = 'tabular-nums';

            const tdDif = document.createElement('td');
            const sinal = item.diferenca > 0 ? '+' : '';
            tdDif.textContent = sinal + formatarMoeda(item.diferenca);
            tdDif.style.textAlign = 'right';
            tdDif.style.fontVariantNumeric = 'tabular-nums';
            tdDif.style.fontWeight = item.diferenca === 0 ? '400' : '700';
            tdDif.style.color =
                item.diferenca === 0
                    ? 'var(--cor-texto-secundario, #64748b)'
                    : 'var(--cor-text-danger, #dc2626)';

            const tdStatus = document.createElement('td');
            tdStatus.textContent = item.status;
            tdStatus.style.textAlign = 'center';
            tdStatus.style.fontWeight = '700';
            tdStatus.style.color =
                item.status === 'Igual'
                    ? 'var(--cor-text-success, #16a34a)'
                    : 'var(--cor-text-danger, #dc2626)';

            tr.appendChild(tdLabel);
            tr.appendChild(tdPro);
            tr.appendChild(tdDctf);
            tr.appendChild(tdDif);
            tr.appendChild(tdStatus);
            tabelaCruzamentoBody.appendChild(tr);
        });

        tabelaCruzamentoFoot.innerHTML = '';
        const trFoot = document.createElement('tr');
        trFoot.style.fontWeight = '700';
        trFoot.style.backgroundColor = 'var(--cor-card-subtle-bg, #f8fafc)';

        const tdTotLabel = document.createElement('td');
        tdTotLabel.textContent =
            cruzamento.temGps && cruzamento.temDirf
                ? 'Total Geral (Previdenciário + IRRF)'
                : (cruzamento.temGps ? 'Total Previdenciário' : 'Total IRRF');

        const tdTotPro = document.createElement('td');
        tdTotPro.textContent = formatarMoeda(cruzamento.totalProtheus);
        tdTotPro.style.textAlign = 'right';
        tdTotPro.style.fontVariantNumeric = 'tabular-nums';

        const tdTotDctf = document.createElement('td');
        tdTotDctf.textContent = formatarMoeda(cruzamento.totalDctfweb);
        tdTotDctf.style.textAlign = 'right';
        tdTotDctf.style.fontVariantNumeric = 'tabular-nums';

        const tdTotDif = document.createElement('td');
        const sinalTot = cruzamento.diferencaTotal > 0 ? '+' : '';
        tdTotDif.textContent = sinalTot + formatarMoeda(cruzamento.diferencaTotal);
        tdTotDif.style.textAlign = 'right';
        tdTotDif.style.fontVariantNumeric = 'tabular-nums';
        tdTotDif.style.color =
            cruzamento.diferencaTotal === 0
                ? 'var(--cor-text-success, #16a34a)'
                : 'var(--cor-text-danger, #dc2626)';

        const tdTotStatus = document.createElement('td');
        tdTotStatus.textContent = cruzamento.diferencaTotal === 0 && cruzamento.qtdDivergencias === 0 ? 'Igual' : 'Divergente';
        tdTotStatus.style.textAlign = 'center';
        tdTotStatus.style.color =
            cruzamento.statusGeral === 'Igual'
                ? 'var(--cor-text-success, #16a34a)'
                : 'var(--cor-text-danger, #dc2626)';

        trFoot.appendChild(tdTotLabel);
        trFoot.appendChild(tdTotPro);
        trFoot.appendChild(tdTotDctf);
        trFoot.appendChild(tdTotDif);
        trFoot.appendChild(tdTotStatus);
        tabelaCruzamentoFoot.appendChild(trFoot);

        const trDifResumo = document.createElement('tr');
        trDifResumo.style.fontWeight = '700';
        trDifResumo.style.backgroundColor = 'var(--cor-card-bg, #ffffff)';

        const tdDifLabel = document.createElement('td');
        tdDifLabel.colSpan = 3;
        tdDifLabel.textContent = 'Total da Diferença (Protheus → DCTFWeb)';

        const tdDifValor = document.createElement('td');
        tdDifValor.textContent = `R$ ${sinalTot}${formatarMoeda(cruzamento.diferencaTotal)}`;
        tdDifValor.style.textAlign = 'right';
        tdDifValor.style.fontVariantNumeric = 'tabular-nums';
        tdDifValor.style.color =
            cruzamento.diferencaTotal === 0
                ? 'var(--cor-text-success, #16a34a)'
                : 'var(--cor-text-danger, #dc2626)';

        const tdDifStatus = document.createElement('td');
        tdDifStatus.textContent = cruzamento.diferencaTotal === 0 ? 'Sem diferença' : 'Divergente';
        tdDifStatus.style.textAlign = 'center';
        tdDifStatus.style.color =
            cruzamento.diferencaTotal === 0
                ? 'var(--cor-text-success, #16a34a)'
                : 'var(--cor-text-danger, #dc2626)';

        trDifResumo.appendChild(tdDifLabel);
        trDifResumo.appendChild(tdDifValor);
        trDifResumo.appendChild(tdDifStatus);
        tabelaCruzamentoFoot.appendChild(trDifResumo);

        if (cruzamento.irrfDctfweb > 0) {
            cruzamentoIrrfInfo.style.display = 'block';
            cruzamentoIrrfInfo.textContent = `Informativo DCTFWeb — IRRF apurado no documento: R$ ${formatarMoeda(cruzamento.irrfDctfweb)} (anexe a Dirf Mensal para cruzar o IRRF).`;
        } else {
            cruzamentoIrrfInfo.style.display = 'none';
        }

        cruzamentoSection.style.display = 'block';
    }

    function atualizarVisibilidadeBotaoLimpar() {
        const algum = Boolean(ultimoResultadoGps || ultimoResultadoDirf || ultimoResultadoDctfweb);
        btnLimparArquivos.style.display = algum ? 'inline-flex' : 'none';
        metaSection.style.display = algum ? 'block' : 'none';
        if (btnCopiarTotais) {
            btnCopiarTotais.style.display = ultimoResultadoGps ? 'inline-flex' : 'none';
        }
    }

    async function processarArquivosSelecionados(fileList) {
        const files = Array.from(fileList || []);
        if (files.length === 0) return;

        if (listaArquivosStatus) {
            listaArquivosStatus.innerHTML = '';
        }

        const itensLi = files.map((file) => {
            const li = document.createElement('li');
            li.textContent = `${file.name} — processando...`;
            if (listaArquivosStatus) listaArquivosStatus.appendChild(li);
            return li;
        });

        let houveErro = false;

        for (let idx = 0; idx < files.length; idx++) {
            const file = files[idx];
            const li = itensLi[idx];
            const nomeLower = file.name.toLowerCase();

            if (nomeLower.endsWith('.pdf')) {
                try {
                    const texto = await extrairTextoPdfPorLinhas(file);
                    const resDctf = window.TotvsFechamentoParser.parseDctfwebTexto(texto);
                    if (resDctf.valido) {
                        ultimoResultadoDctfweb = resDctf;
                        atualizarCardChecklist(checkDctfwebEl, 'ok', `Reconhecido: ${file.name} (${resDctf.debitos.length} débitos)`);
                        li.textContent = `${file.name} — concluído com sucesso`;
                    } else {
                        houveErro = true;
                        atualizarCardChecklist(checkDctfwebEl, 'erro', `${file.name}: ${resDctf.erro}`);
                        li.textContent = `${file.name} — erro`;
                        notificar(resDctf.erro, 'error');
                    }
                } catch (err) {
                    houveErro = true;
                    atualizarCardChecklist(checkDctfwebEl, 'erro', `Falha ao ler ${file.name}`);
                    li.textContent = `${file.name} — falha`;
                    notificar(err.message || 'Erro ao ler PDF.', 'error');
                }
                continue;
            }

            if (nomeLower.endsWith('.csv') || nomeLower.endsWith('.xls') || nomeLower.endsWith('.xlsx')) {
                try {
                    const rows = await lerPlanilhaParaMatriz(file);
                    const resGps = window.TotvsFechamentoParser.parseFechamentoRows(rows);

                    if (resGps.valido) {
                        ultimoResultadoGps = resGps;
                        atualizarCardChecklist(checkGpsEl, 'ok', `Reconhecido: ${file.name} (${resGps.centrosCusto.length} C.C.)`);
                        li.textContent = `${file.name} — concluído com sucesso`;

                        metaFilial.textContent = resGps.metadados.filial || '-';
                        metaDtRef.textContent = resGps.metadados.dtRef || '-';
                        metaEmissao.textContent = resGps.metadados.emissao || '-';
                        metaQtdCc.textContent = String(resGps.centrosCusto.length);

                        resumoSection.style.display = 'block';
                        detalheSection.style.display = 'block';

                        renderizarResumoGps(resGps);
                        renderizarTabelaCentrosCusto(resGps, filtroCc.value);
                        continue;
                    }

                    const resDirf = window.TotvsFechamentoParser.parseDirfMensalRows(rows);
                    if (resDirf.valido) {
                        ultimoResultadoDirf = resDirf;
                        atualizarCardChecklist(checkDirfEl, 'ok', `Reconhecido: ${file.name} (${resDirf.colaboradores.length} lanç.)`);
                        li.textContent = `${file.name} — concluído com sucesso`;
                        renderizarDirf(resDirf);
                        continue;
                    }

                    houveErro = true;
                    li.textContent = `${file.name} — falha (layout não reconhecido)`;
                    notificar(`Arquivo "${file.name}" não corresponde ao layout de Encargos/GPS nem Dirf Mensal.`, 'warning');
                } catch (err) {
                    houveErro = true;
                    li.textContent = `${file.name} — falha`;
                    notificar(err.message || `Erro ao processar ${file.name}.`, 'error');
                }
                continue;
            }

            houveErro = true;
            li.textContent = `${file.name} — falha (formato não suportado)`;
            notificar(`Formato não suportado para "${file.name}". Use .csv, .xls, .xlsx ou .pdf.`, 'warning');
        }

        renderizarGuiaConsolidada();
        atualizarCruzamento();
        atualizarVisibilidadeBotaoLimpar();

        if (fileInput) {
            document.dispatchEvent(new CustomEvent('uploader:complete', {
                detail: { input: fileInput, error: houveErro }
            }));
            setTimeout(() => {
                fileInput.value = '';
            }, 0);
        }
    }

    function limparTudo() {
        ultimoResultadoGps = null;
        ultimoResultadoDirf = null;
        ultimoResultadoDctfweb = null;
        ultimoCruzamento = null;

        if (fileInput) fileInput.value = '';
        if (filtroCc) filtroCc.value = '';

        atualizarCardChecklist(checkGpsEl, 'idle', 'Aguardando (opcional)');
        atualizarCardChecklist(checkDirfEl, 'idle', 'Aguardando (opcional)');
        atualizarCardChecklist(checkDctfwebEl, 'idle', 'Aguardando (opcional)');

        guiaConsolidadaSection.style.display = 'none';
        cruzamentoSection.style.display = 'none';
        dirfResumoSection.style.display = 'none';
        metaSection.style.display = 'none';
        resumoSection.style.display = 'none';
        detalheSection.style.display = 'none';
        atualizarVisibilidadeBotaoLimpar();
    }

    if (fileInput) {
        fileInput.addEventListener('change', (e) => {
            if (e.target.files && e.target.files.length > 0) {
                processarArquivosSelecionados(e.target.files);
            }
        });
    }

    if (btnLimparArquivos) {
        btnLimparArquivos.addEventListener('click', limparTudo);
    }

    if (filtroCc) {
        filtroCc.addEventListener('input', () => {
            if (ultimoResultadoGps) {
                renderizarTabelaCentrosCusto(ultimoResultadoGps, filtroCc.value);
            }
        });
    }

    if (btnCopiarTotais) {
        btnCopiarTotais.addEventListener('click', async () => {
            if (!ultimoResultadoGps) return;
            const cabecalho = [...ultimoResultadoGps.colunas.map((c) => c.label), 'Total de Encargos'].join('\t');
            const valores = [
                ...ultimoResultadoGps.colunas.map((c) => formatarMoeda(ultimoResultadoGps.totaisGerais[c.key])),
                formatarMoeda(ultimoResultadoGps.totalEncargos || 0)
            ].join('\t');
            const texto = `${cabecalho}\n${valores}`;

            try {
                await navigator.clipboard.writeText(texto);
                notificar('Totais copiados para a área de transferência!', 'success');
            } catch {
                notificar('Não foi possível copiar automaticamente.', 'warning');
            }
        });
    }

    if (btnExportarExcel) {
        btnExportarExcel.addEventListener('click', () => {
            if (!ultimoResultadoGps && !ultimoResultadoDirf && !ultimoResultadoDctfweb) return;
            try {
                window.TotvsFechamentoExport.exportarExcelFechamento({
                    gps: ultimoResultadoGps,
                    dirf: ultimoResultadoDirf,
                    dctfweb: ultimoResultadoDctfweb,
                    cruzamento: ultimoCruzamento
                });
                notificar('Planilha consolidada exportada com sucesso!', 'success');
            } catch (err) {
                notificar(err.message || 'Erro ao exportar planilha.', 'error');
            }
        });
    }

    if (btnExportarPdf) {
        btnExportarPdf.addEventListener('click', () => {
            if (!ultimoResultadoGps && !ultimoResultadoDirf && !ultimoResultadoDctfweb) return;
            try {
                window.TotvsFechamentoExport.exportarPdfFechamento({
                    gps: ultimoResultadoGps,
                    dirf: ultimoResultadoDirf,
                    dctfweb: ultimoResultadoDctfweb,
                    cruzamento: ultimoCruzamento
                });
                notificar('Relatório PDF gerado com sucesso!', 'success');
            } catch (err) {
                notificar(err.message || 'Erro ao gerar PDF.', 'error');
            }
        });
    }
});
