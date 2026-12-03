// js/totvs/analise-fechamento.js
/**
 * Controlador da página Análise de Fechamento (TOTVS / Protheus).
 * Lê planilhas (.csv, .xls, .xlsx) via SheetJS, executa o TotvsFechamentoParser
 * e exibe os Totais Gerais das 12 colunas e o detalhamento por Centro de Custo.
 */
document.addEventListener('DOMContentLoaded', () => {
    const fileInput = document.getElementById('file-input-fechamento');
    const uploadZone = document.getElementById('upload-zone-fechamento');
    const statusContainer = document.getElementById('import-status-fechamento');
    const listaArquivos = document.getElementById('lista-arquivos-fechamento');

    const fileInputDctfweb = document.getElementById('file-input-dctfweb');
    const uploadZoneDctfweb = document.getElementById('upload-zone-dctfweb');
    const statusContainerDctfweb = document.getElementById('import-status-dctfweb');
    const listaArquivosDctfweb = document.getElementById('lista-arquivos-dctfweb');

    const cruzamentoSection = document.getElementById('cruzamento-section');
    const cruzamentoMeta = document.getElementById('cruzamento-meta');
    const cruzamentoBadgeGeral = document.getElementById('cruzamento-badge-geral');
    const tabelaCruzamentoBody = document.getElementById('tabela-cruzamento-body');
    const tabelaCruzamentoFoot = document.getElementById('tabela-cruzamento-foot');
    const cruzamentoIrrfInfo = document.getElementById('cruzamento-irrf-info');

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

    let ultimoResultado = null;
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

    function decodificarTextoCsv(arrayBuffer) {
        const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(arrayBuffer);
        if (utf8.includes('\uFFFD')) {
            return new TextDecoder('windows-1252', { fatal: false }).decode(arrayBuffer);
        }
        return utf8;
    }

    function lerArquivoParaMatriz(file) {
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

    function renderizarKpis(resultado) {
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

    function renderizarTabela(resultado, termoFiltro) {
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

        // Rodapé sempre mostra o Total Geral consolidado do arquivo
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

    async function processarArquivo(file) {
        if (!file) return;

        statusContainer.style.display = 'block';
        listaArquivos.innerHTML = `<li><span>${file.name}</span> <span style="color: var(--cor-texto-secundario, #64748b);">Processando...</span></li>`;

        try {
            const rows = await lerArquivoParaMatriz(file);
            const resultado = window.TotvsFechamentoParser.parseFechamentoRows(rows);

            if (!resultado.valido) {
                listaArquivos.innerHTML = `<li><span>${file.name}</span> <span style="color: var(--cor-text-danger, #dc2626);">Erro: ${resultado.erro}</span></li>`;
                metaSection.style.display = 'none';
                resumoSection.style.display = 'none';
                detalheSection.style.display = 'none';
                ultimoResultado = null;
                notificar(resultado.erro, 'error');
                return;
            }

            ultimoResultado = resultado;
            listaArquivos.innerHTML = `<li><span>${file.name}</span> <span style="color: var(--cor-text-success, #16a34a);">${resultado.centrosCusto.length} centro(s) de custo lido(s)</span></li>`;

            metaFilial.textContent = resultado.metadados.filial || '-';
            metaDtRef.textContent = resultado.metadados.dtRef || '-';
            metaEmissao.textContent = resultado.metadados.emissao || '-';
            metaQtdCc.textContent = String(resultado.centrosCusto.length);

            metaSection.style.display = 'block';
            resumoSection.style.display = 'block';
            detalheSection.style.display = 'block';

            renderizarKpis(resultado);
            renderizarTabela(resultado, filtroCc.value);
            atualizarCruzamento();
            notificar('Planilha analisada com sucesso!', 'success');
        } catch (err) {
            listaArquivos.innerHTML = `<li><span>${file.name}</span> <span style="color: var(--cor-text-danger, #dc2626);">Falha ao ler arquivo</span></li>`;
            notificar(err.message || 'Erro ao processar arquivo.', 'error');
        }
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

    function atualizarCruzamento() {
        if (!ultimoResultado || !ultimoResultado.valido || !ultimoResultadoDctfweb || !ultimoResultadoDctfweb.valido) {
            cruzamentoSection.style.display = 'none';
            ultimoCruzamento = null;
            return;
        }

        const cruzamento = window.TotvsFechamentoParser.cruzarProtheusDctfweb(ultimoResultado, ultimoResultadoDctfweb);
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
        tdTotLabel.textContent = 'Total Previdenciário';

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
            cruzamentoIrrfInfo.textContent = `Informativo DCTFWeb — IRRF apurado no documento: R$ ${formatarMoeda(cruzamento.irrfDctfweb)} (não incluso no relatório de GPS/Encargos do Protheus).`;
        } else {
            cruzamentoIrrfInfo.style.display = 'none';
        }

        cruzamentoSection.style.display = 'block';
    }

    async function processarArquivoDctfweb(file) {
        if (!file) return;

        statusContainerDctfweb.style.display = 'block';
        listaArquivosDctfweb.innerHTML = `<li><span>${file.name}</span> <span style="color: var(--cor-texto-secundario, #64748b);">Processando PDF...</span></li>`;

        try {
            const texto = await extrairTextoPdfPorLinhas(file);
            const resultado = window.TotvsFechamentoParser.parseDctfwebTexto(texto);

            if (!resultado.valido) {
                listaArquivosDctfweb.innerHTML = `<li><span>${file.name}</span> <span style="color: var(--cor-text-danger, #dc2626);">Erro: ${resultado.erro}</span></li>`;
                ultimoResultadoDctfweb = null;
                atualizarCruzamento();
                notificar(resultado.erro, 'error');
                return;
            }

            ultimoResultadoDctfweb = resultado;
            listaArquivosDctfweb.innerHTML = `<li><span>${file.name}</span> <span style="color: var(--cor-text-success, #16a34a);">${resultado.debitos.length} débito(s) lido(s)</span></li>`;
            atualizarCruzamento();
            notificar('PDF da DCTFWeb lido com sucesso!', 'success');
        } catch (err) {
            listaArquivosDctfweb.innerHTML = `<li><span>${file.name}</span> <span style="color: var(--cor-text-danger, #dc2626);">Falha ao ler PDF</span></li>`;
            ultimoResultadoDctfweb = null;
            atualizarCruzamento();
            notificar(err.message || 'Erro ao processar PDF da DCTFWeb.', 'error');
        }
    }

    if (fileInput) {
        fileInput.addEventListener('change', (e) => {
            if (e.target.files && e.target.files[0]) {
                processarArquivo(e.target.files[0]);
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
            if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
                processarArquivo(e.dataTransfer.files[0]);
            }
        });
    }

    if (fileInputDctfweb) {
        fileInputDctfweb.addEventListener('change', (e) => {
            if (e.target.files && e.target.files[0]) {
                processarArquivoDctfweb(e.target.files[0]);
            }
        });
    }

    if (uploadZoneDctfweb) {
        uploadZoneDctfweb.addEventListener('dragover', (e) => {
            e.preventDefault();
            uploadZoneDctfweb.classList.add('dragover');
        });
        uploadZoneDctfweb.addEventListener('dragleave', () => {
            uploadZoneDctfweb.classList.remove('dragover');
        });
        uploadZoneDctfweb.addEventListener('drop', (e) => {
            e.preventDefault();
            uploadZoneDctfweb.classList.remove('dragover');
            if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
                processarArquivoDctfweb(e.dataTransfer.files[0]);
            }
        });
    }

    if (filtroCc) {
        filtroCc.addEventListener('input', () => {
            if (ultimoResultado) {
                renderizarTabela(ultimoResultado, filtroCc.value);
            }
        });
    }

    if (btnCopiarTotais) {
        btnCopiarTotais.addEventListener('click', async () => {
            if (!ultimoResultado) return;
            const cabecalho = [...ultimoResultado.colunas.map((c) => c.label), 'Total de Encargos'].join('\t');
            const valores = [
                ...ultimoResultado.colunas.map((c) => formatarMoeda(ultimoResultado.totaisGerais[c.key])),
                formatarMoeda(ultimoResultado.totalEncargos || 0)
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
            if (!ultimoResultado || typeof XLSX === 'undefined') return;

            const wb = XLSX.utils.book_new();

            // Aba 1: Resumo Total
            const resumoAoA = [
                ['Grupo', 'Campo', 'Total'],
                ...ultimoResultado.colunas.map((c) => [
                    c.grupo === 'base' ? 'Bases' : 'Encargos',
                    c.label,
                    ultimoResultado.totaisGerais[c.key] || 0
                ]),
                ['Encargos', 'Total de Encargos', ultimoResultado.totalEncargos || 0]
            ];
            const wsResumo = XLSX.utils.aoa_to_sheet(resumoAoA);
            XLSX.utils.book_append_sheet(wb, wsResumo, 'Total Geral');

            // Aba 2: Detalhamento por Centro de Custo
            const detalheHeader = ['Filial', 'Centro Custo', 'Descrição', ...ultimoResultado.colunas.map((c) => c.label)];
            const detalheRows = ultimoResultado.centrosCusto.map((cc) => [
                cc.filial,
                cc.codigo,
                cc.descricao,
                ...ultimoResultado.colunas.map((c) => cc.valores[c.key] || 0)
            ]);
            const detalheTotal = [
                '',
                '',
                'TOTAL GERAL',
                ...ultimoResultado.colunas.map((c) => ultimoResultado.totaisGerais[c.key] || 0)
            ];
            const wsDetalhe = XLSX.utils.aoa_to_sheet([detalheHeader, ...detalheRows, detalheTotal]);
            XLSX.utils.book_append_sheet(wb, wsDetalhe, 'Por Centro de Custo');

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
                    'Total Previdenciário',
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

            const sufixoData = (ultimoResultado.metadados.dtRef || '').replace(/\//g, '-') || 'totvs';
            XLSX.writeFile(wb, `analise-fechamento-${sufixoData}.xlsx`);
            notificar('Planilha exportada com sucesso!', 'success');
        });
    }
});
