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
            notificar('Planilha analisada com sucesso!', 'success');
        } catch (err) {
            listaArquivos.innerHTML = `<li><span>${file.name}</span> <span style="color: var(--cor-text-danger, #dc2626);">Falha ao ler arquivo</span></li>`;
            notificar(err.message || 'Erro ao processar arquivo.', 'error');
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

            const sufixoData = (ultimoResultado.metadados.dtRef || '').replace(/\//g, '-') || 'totvs';
            XLSX.writeFile(wb, `analise-fechamento-${sufixoData}.xlsx`);
            notificar('Planilha exportada com sucesso!', 'success');
        });
    }
});
