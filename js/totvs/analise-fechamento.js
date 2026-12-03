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
    const btnLimparArquivos = document.getElementById('btn-limpar-arquivos');

    const checkGpsEl = document.getElementById('check-gps');
    const checkDirfEl = document.getElementById('check-dirf');
    const checkDctfwebEl = document.getElementById('check-dctfweb');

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
    const kpiGrid = document.getElementById('totais-kpi-grid');

    const detalheSection = document.getElementById('detalhe-cc-section');
    const tabelaHead = document.getElementById('tabela-fechamento-head');
    const tabelaBody = document.getElementById('tabela-fechamento-body');
    const tabelaFoot = document.getElementById('tabela-fechamento-foot');
    const filtroCc = document.getElementById('filtro-cc');

    const btnCopiarTotais = document.getElementById('btn-copiar-totais');
    const btnExportarExcel = document.getElementById('btn-exportar-excel');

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

        const thead = document.createElement('thead');
        const trHead = document.createElement('tr');
        const thCampo = document.createElement('th');
        thCampo.textContent = 'Descrição';
        const thValor = document.createElement('th');
        thValor.textContent = 'Total (R$)';
        thValor.style.textAlign = 'right';
        trHead.appendChild(thCampo);
        trHead.appendChild(thValor);
        thead.appendChild(trHead);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        colunas.forEach((col) => {
            const tr = document.createElement('tr');
            const tdNome = document.createElement('td');
            tdNome.textContent = col.label;
            const tdVal = document.createElement('td');
            tdVal.textContent = formatarMoeda(totaisGerais[col.key] || 0);
            tdVal.style.textAlign = 'right';
            tdVal.style.fontVariantNumeric = 'tabular-nums';
            tr.appendChild(tdNome);
            tr.appendChild(tdVal);
            tbody.appendChild(tr);
        });
        table.appendChild(tbody);

        if (linhaTotal) {
            const tfoot = document.createElement('tfoot');
            const trFoot = document.createElement('tr');
            trFoot.style.fontWeight = '700';
            trFoot.style.backgroundColor = 'var(--cor-card-subtle-bg, #f8fafc)';

            const tdLabel = document.createElement('td');
            tdLabel.textContent = linhaTotal.label;
            const tdTotal = document.createElement('td');
            tdTotal.textContent = formatarMoeda(linhaTotal.valor);
            tdTotal.style.textAlign = 'right';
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

    function renderizarResumoGps(resultado) {
        kpiGrid.innerHTML = '';
        kpiGrid.style.display = 'grid';
        kpiGrid.style.gridTemplateColumns = 'repeat(auto-fit, minmax(280px, 1fr))';
        kpiGrid.style.gap = '20px';
        kpiGrid.style.alignItems = 'start';

        const bases = resultado.colunas.filter((c) => c.grupo === 'base');
        const encargos = resultado.colunas.filter((c) => c.grupo === 'encargo');

        kpiGrid.appendChild(criarTabelaResumo('Bases', bases, resultado.totaisGerais));
        kpiGrid.appendChild(
            criarTabelaResumo('Encargos', encargos, resultado.totaisGerais, {
                label: 'Total de Encargos',
                valor: resultado.totalEncargos || 0
            })
        );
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
        dirfMeta.textContent = `${resultado.colaboradores.length} lançamento(s) identificado(s)`;
        dirfTotBase.textContent = formatarMoeda(resultado.totais.totBase);
        dirfTotIr.textContent = formatarMoeda(resultado.totais.totIr);
        dirfResumoSection.style.display = 'block';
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
    }

    async function processarArquivosSelecionados(fileList) {
        const files = Array.from(fileList || []);
        if (files.length === 0) return;

        for (const file of files) {
            const nomeLower = file.name.toLowerCase();

            if (nomeLower.endsWith('.pdf')) {
                try {
                    const texto = await extrairTextoPdfPorLinhas(file);
                    const resDctf = window.TotvsFechamentoParser.parseDctfwebTexto(texto);
                    if (resDctf.valido) {
                        ultimoResultadoDctfweb = resDctf;
                        atualizarCardChecklist(checkDctfwebEl, 'ok', `Reconhecido: ${file.name} (${resDctf.debitos.length} débitos)`);
                    } else {
                        atualizarCardChecklist(checkDctfwebEl, 'erro', `${file.name}: ${resDctf.erro}`);
                        notificar(resDctf.erro, 'error');
                    }
                } catch (err) {
                    atualizarCardChecklist(checkDctfwebEl, 'erro', `Falha ao ler ${file.name}`);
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

                        metaFilial.textContent = resGps.metadados.filial || '-';
                        metaDtRef.textContent = resGps.metadados.dtRef || '-';
                        metaEmissao.textContent = resGps.metadados.emissao || '-';
                        metaQtdCc.textContent = String(resGps.centrosCusto.length);

                        metaSection.style.display = 'block';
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
                        renderizarDirf(resDirf);
                        continue;
                    }

                    notificar(`Arquivo "${file.name}" não corresponde ao layout de Encargos/GPS nem Dirf Mensal.`, 'warning');
                } catch (err) {
                    notificar(err.message || `Erro ao processar ${file.name}.`, 'error');
                }
                continue;
            }

            notificar(`Formato não suportado para "${file.name}". Use .csv, .xls, .xlsx ou .pdf.`, 'warning');
        }

        atualizarCruzamento();
        atualizarVisibilidadeBotaoLimpar();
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
                e.target.value = '';
            }
        });
    }

    if (uploadZone) {
        uploadZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            uploadZone.classList.add('dragover');
        });
        uploadZone.addEventListener('dragleave', () => {
            uploadZone.classList.remove('dragover');
        });
        uploadZone.addEventListener('drop', (e) => {
            e.preventDefault();
            uploadZone.classList.remove('dragover');
            if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                processarArquivosSelecionados(e.dataTransfer.files);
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
            if (!ultimoResultadoGps || typeof XLSX === 'undefined') return;

            const wb = XLSX.utils.book_new();

            const resumoAoA = [
                ['Grupo', 'Campo', 'Total'],
                ...ultimoResultadoGps.colunas.map((c) => [
                    c.grupo === 'base' ? 'Bases' : 'Encargos',
                    c.label,
                    ultimoResultadoGps.totaisGerais[c.key] || 0
                ]),
                ['Encargos', 'Total de Encargos', ultimoResultadoGps.totalEncargos || 0]
            ];
            const wsResumo = XLSX.utils.aoa_to_sheet(resumoAoA);
            XLSX.utils.book_append_sheet(wb, wsResumo, 'Total Geral');

            const detalheHeader = ['Filial', 'Centro Custo', 'Descrição', ...ultimoResultadoGps.colunas.map((c) => c.label)];
            const detalheRows = ultimoResultadoGps.centrosCusto.map((cc) => [
                cc.filial,
                cc.codigo,
                cc.descricao,
                ...ultimoResultadoGps.colunas.map((c) => cc.valores[c.key] || 0)
            ]);
            const detalheTotal = [
                '',
                '',
                'TOTAL GERAL',
                ...ultimoResultadoGps.colunas.map((c) => ultimoResultadoGps.totaisGerais[c.key] || 0)
            ];
            const wsDetalhe = XLSX.utils.aoa_to_sheet([detalheHeader, ...detalheRows, detalheTotal]);
            XLSX.utils.book_append_sheet(wb, wsDetalhe, 'Por Centro de Custo');

            if (ultimoResultadoDirf && ultimoResultadoDirf.valido) {
                const dirfAoA = [
                    ['Filial', 'Centro Custo', 'Descrição', 'Matrícula', 'Nome', 'Tot.Base', 'Tot.IR'],
                    ...ultimoResultadoDirf.colaboradores.map((c) => [
                        c.filial, c.centroCusto, c.descricao, c.matricula, c.nome, c.valores.totBase, c.valores.totIr
                    ]),
                    ['', '', '', '', 'TOTAL', ultimoResultadoDirf.totais.totBase, ultimoResultadoDirf.totais.totIr]
                ];
                const wsDirf = XLSX.utils.aoa_to_sheet(dirfAoA);
                XLSX.utils.book_append_sheet(wb, wsDirf, 'Dirf Mensal');
            }

            if (ultimoCruzamento) {
                const cruzHeader = ['Item', 'Protheus', 'DCTFWeb', 'Diferença', 'Status'];
                const cruzRows = ultimoCruzamento.itens.map((item) => [
                    item.label,
                    item.protheus,
                    item.dctfweb,
                    item.diferenca,
                    item.status
                ]);
                const cruzTotal = [
                    ultimoCruzamento.temGps && ultimoCruzamento.temDirf ? 'Total Geral (Previdenciário + IRRF)' : 'Total Previdenciário',
                    ultimoCruzamento.totalProtheus,
                    ultimoCruzamento.totalDctfweb,
                    ultimoCruzamento.diferencaTotal,
                    ultimoCruzamento.statusGeral
                ];
                const cruzDif = [
                    'Total da Diferença (Protheus → DCTFWeb)',
                    '',
                    '',
                    ultimoCruzamento.diferencaTotal,
                    ultimoCruzamento.diferencaTotal === 0 ? 'Sem diferença' : 'Divergente'
                ];
                const wsCruz = XLSX.utils.aoa_to_sheet([cruzHeader, ...cruzRows, cruzTotal, cruzDif]);
                XLSX.utils.book_append_sheet(wb, wsCruz, 'Cruzamento DCTFWeb');
            }

            const sufixoData = (ultimoResultadoGps.metadados.dtRef || '').replace(/\//g, '-') || 'totvs';
            XLSX.writeFile(wb, `analise-fechamento-${sufixoData}.xlsx`);
            notificar('Planilha exportada com sucesso!', 'success');
        });
    }
});
