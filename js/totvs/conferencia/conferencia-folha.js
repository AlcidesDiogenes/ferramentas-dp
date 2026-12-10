// js/totvs/conferencia/conferencia-folha.js
import { MODELOS_RELATORIO, obterModeloPorId } from './modelos-registry.js';
import {
    VERBAS_PADRAO,
    carregarMapeamentoCustomizado,
    salvarMapeamentoCustomizado
} from './verbas-config.js';
import { extrairLinhasPDF } from './pdf-extractor.js';
import { parseGper106 } from './modelos/gper106-13-2p-parser.js';
import { parseGper080 } from './modelos/gper080-medias-parser.js';
import { auditarGper106 } from './modelos/gper106-13-2p-auditor.js';
import { auditarGper106PrimeiraParcela } from './modelos/gper106-13-1p-auditor.js';
import { auditarGper106Mensal } from './modelos/gper106-mensal-auditor.js';
import { auditarGper106Adiantamento } from './modelos/gper106-adiantamento-auditor.js';
import { exportarConferenciaExcel, exportarConferenciaPDF } from './conferencia-export.js';

function escapeHtml(str) {
    return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function fmtMoeda(v) {
    return (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function notificar(msg, tipo = 'info') {
    if (typeof window.showToast === 'function') {
        window.showToast(msg, tipo);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const selectModelo = document.getElementById('select-modelo-relatorio');
    const modeloDesc = document.getElementById('modelo-descricao');
    const dropPrincipal = document.getElementById('drop-principal');
    const inputPrincipal = document.getElementById('input-pdf-principal');
    const statusPrincipal = document.getElementById('status-pdf-principal');
    const listaPrincipal = document.getElementById('lista-pdf-principal');
    const btnProcessar = document.getElementById('btn-processar-conferencia');
    const btnLimpar = document.getElementById('btn-limpar-conferencia');
    const inputTerceiros = document.getElementById('input-terceiros');
    const inputRat = document.getElementById('input-rat');
    const containerVerbas = document.getElementById('container-verbas-config');
    const btnResetVerbas = document.getElementById('btn-reset-verbas');

    const emptyState = document.getElementById('conf-empty-state');
    const resultadosWrap = document.getElementById('conf-resultados');
    const tituloEmpresa = document.getElementById('titulo-empresa-conf');
    const subtituloEmpresa = document.getElementById('subtitulo-empresa-conf');
    const kpisWrap = document.getElementById('conf-kpis');
    const batimentoWrap = document.getElementById('conf-batimento-empresa');
    const filtroStatus = document.getElementById('filtro-status');
    const filtroSituacao = document.getElementById('filtro-situacao');
    const buscaColaborador = document.getElementById('busca-colaborador');
    const contadorFiltrados = document.getElementById('contador-filtrados');
    const tbody = document.getElementById('tabela-conferencia-body');
    const secAusentes = document.getElementById('sec-ausentes-folha');
    const tbodyAusentes = document.getElementById('tabela-ausentes-body');
    const btnExportExcel = document.getElementById('btn-export-excel');
    const btnExportPdf = document.getElementById('btn-export-pdf');

    let arquivosPrincipais = [];
    let arquivosComplementares = [];
    let ultimoResultado = null;
    let expandirFiltradosAuto = false;

    // Popula seletor de modelos
    MODELOS_RELATORIO.forEach((m) => {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = m.status === 'em_breve' ? `${m.nome} (Em breve)` : m.nome;
        opt.disabled = m.status === 'em_breve';
        selectModelo.appendChild(opt);
    });

    function atualizarModeloUI() {
        const mod = obterModeloPorId(selectModelo.value);
        modeloDesc.textContent = mod.descricao;
    }
    selectModelo.addEventListener('change', atualizarModeloUI);
    atualizarModeloUI();

    // Renderiza inputs de mapeamento de verbas
    function renderizarConfigVerbas() {
        const custom = carregarMapeamentoCustomizado();
        containerVerbas.innerHTML = VERBAS_PADRAO.map((v) => {
            const val = custom[v.id] || v.codigos.join(', ');
            return `
                <div>
                    <label for="verba-${v.id}" style="display:block; font-size:0.78rem; font-weight:600; margin-bottom:3px; color:var(--cor-texto-secundario, #64748b);">
                        ${escapeHtml(v.nome)}
                    </label>
                    <input type="text" id="verba-${v.id}" data-verba-id="${v.id}" class="form-control input-verba-map" value="${escapeHtml(val)}" placeholder="${escapeHtml(v.codigos.join(', '))}">
                </div>
            `;
        }).join('');

        containerVerbas.querySelectorAll('.input-verba-map').forEach((inp) => {
            inp.addEventListener('change', () => {
                const mapa = carregarMapeamentoCustomizado();
                mapa[inp.dataset.verbaId] = inp.value.trim();
                salvarMapeamentoCustomizado(mapa);
            });
        });
    }
    renderizarConfigVerbas();

    btnResetVerbas.addEventListener('click', () => {
        salvarMapeamentoCustomizado({});
        renderizarConfigVerbas();
        notificar('Códigos de verba restaurados para o padrão TOTVS.', 'success');
    });

    function atualizarUIFiles() {
        listaPrincipal.innerHTML = arquivosPrincipais.map((f, idx) => `
            <div class="conf-file-chip">
                <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(f.name)} (${(f.size / 1024).toFixed(1)} KB)</span>
                <button type="button" class="conf-file-remove" data-idx="${idx}" title="Remover arquivo" aria-label="Remover ${escapeHtml(f.name)}">&times;</button>
            </div>
        `).join('');

        listaPrincipal.querySelectorAll('.conf-file-remove').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                arquivosPrincipais.splice(Number(btn.dataset.idx), 1);
                atualizarUIFiles();
            });
        });

        if (arquivosPrincipais.length > 0) {
            statusPrincipal.textContent = `${arquivosPrincipais.length} arquivo(s) selecionado(s)`;
            statusPrincipal.style.color = 'var(--cor-text-success, #047857)';
        } else {
            statusPrincipal.textContent = 'Clique ou arraste os PDFs aqui (ex: Folha SIGA/GPER106 e Demonstrativo de Médias SIGA/GPER080) — identificação automática';
            statusPrincipal.style.color = 'var(--cor-texto-secundario, #64748b)';
        }

        btnProcessar.disabled = arquivosPrincipais.length === 0;
        btnLimpar.style.display = arquivosPrincipais.length > 0 ? '' : 'none';
    }

    // Helper para drag-and-drop e clique no upload (múltiplos arquivos)
    function configurarDropzone(box, input, onFiles) {
        input.addEventListener('click', (e) => {
            e.stopPropagation();
        });
        box.addEventListener('click', (e) => {
            if (e.target === input || e.target.closest('.conf-file-remove')) return;
            input.click();
        });
        box.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                input.click();
            }
        });
        input.addEventListener('change', () => {
            if (input.files && input.files.length > 0) {
                const selecionados = Array.from(input.files);
                input.value = '';
                requestAnimationFrame(() => onFiles(selecionados));
            }
        });
        box.addEventListener('dragover', (e) => {
            e.preventDefault();
            if (!box.classList.contains('dragover')) {
                box.classList.add('dragover');
            }
        });
        box.addEventListener('dragleave', (e) => {
            if (!box.contains(e.relatedTarget)) {
                box.classList.remove('dragover');
            }
        });
        box.addEventListener('drop', (e) => {
            e.preventDefault();
            box.classList.remove('dragover');
            const files = Array.from(e.dataTransfer?.files || []).filter(f => f.name.toLowerCase().endsWith('.pdf'));
            if (files.length > 0) onFiles(files);
        });
    }

    function adicionarSemDuplicar(destino, novos) {
        for (const f of novos) {
            if (!destino.some(x => x.name === f.name && x.size === f.size)) {
                destino.push(f);
            }
        }
    }

    configurarDropzone(dropPrincipal, inputPrincipal, (files) => {
        adicionarSemDuplicar(arquivosPrincipais, files);
        atualizarUIFiles();
    });

    btnLimpar.addEventListener('click', () => {
        arquivosPrincipais = [];
        ultimoResultado = null;
        expandirFiltradosAuto = false;
        inputPrincipal.value = '';
        atualizarUIFiles();
        emptyState.style.display = '';
        resultadosWrap.style.display = 'none';
    });

    function lerVerbasCustomDaUI() {
        const mapa = {};
        containerVerbas.querySelectorAll('.input-verba-map').forEach((inp) => {
            if (inp.value.trim()) mapa[inp.dataset.verbaId] = inp.value.trim();
        });
        return mapa;
    }

    btnProcessar.addEventListener('click', async () => {
        if (arquivosPrincipais.length === 0) return;
        btnProcessar.disabled = true;
        btnProcessar.textContent = 'Processando PDF(s)...';

        try {
            const listaFolhas = [];
            const listaMedias = [];
            const arquivosSemTexto = [];
            let ehFolhaMensalDetectada = false;
            let eh13PrimeiraDetectado = false;
            let eh13Detectado = false;
            let ehAdiantamentoDetectado = false;

            for (const arq of arquivosPrincipais) {
                const pdf = await extrairLinhasPDF(arq);
                if (!pdf.linhas || pdf.linhas.length === 0) {
                    arquivosSemTexto.push(arq.name);
                    continue;
                }
                const amostra = pdf.linhas.slice(0, 15).join('\n');
                if (/GPER080|DEMONSTRATIVO DE MEDIA/i.test(amostra)) {
                    listaMedias.push(parseGper080(pdf.linhas));
                } else {
                    const parsed = parseGper106(pdf.linhas);
                    if (/1a\.?\s*Parcela\s+do\s+13o/i.test(amostra)) {
                        eh13PrimeiraDetectado = true;
                    } else if (/2a\.?\s*Parcela\s+do\s+13o/i.test(amostra)) {
                        eh13Detectado = true;
                    } else if (/Adiantamento\s*-\s*Periodo/i.test(amostra)) {
                        ehAdiantamentoDetectado = true;
                    } else if (/Folha\s*-\s*Periodo/i.test(amostra)) {
                        ehFolhaMensalDetectada = true;
                    }
                    listaFolhas.push(parsed);
                }
            }

            if (listaFolhas.length === 0 || listaFolhas.every(f => f.colaboradores.length === 0)) {
                if (arquivosSemTexto.length > 0 && listaFolhas.length === 0) {
                    throw new Error(`O(s) PDF(s) enviado(s) (${arquivosSemTexto.join(', ')}) não possui(em) texto selecionável (gerado como imagem ou via "Microsoft Print to PDF"). Exporte o PDF diretamente do TOTVS Protheus em formato texto ou aplique OCR antes de importar.`);
                }
                throw new Error('Não foi possível identificar colaboradores do relatório SIGA/GPER106 nos PDFs enviados.');
            }

            if (ehAdiantamentoDetectado && !ehFolhaMensalDetectada && !eh13Detectado && !eh13PrimeiraDetectado) {
                selectModelo.value = 'gper106-adiantamento';
                atualizarModeloUI();
            } else if (ehFolhaMensalDetectada && !eh13Detectado && !ehAdiantamentoDetectado && !eh13PrimeiraDetectado) {
                selectModelo.value = 'gper106-folha-mensal';
                atualizarModeloUI();
            } else if (eh13PrimeiraDetectado && !eh13Detectado && !ehFolhaMensalDetectada && !ehAdiantamentoDetectado) {
                selectModelo.value = 'gper106-13-1p';
                atualizarModeloUI();
            } else if (eh13Detectado && !ehFolhaMensalDetectada && !ehAdiantamentoDetectado && !eh13PrimeiraDetectado) {
                selectModelo.value = 'gper106-13-2p';
                atualizarModeloUI();
            }

            // Consolida múltiplos PDFs de GPER106 (ex: matriz + filiais)
            const dadosFolha = {
                meta: listaFolhas[0].meta,
                colaboradores: listaFolhas.flatMap(f => f.colaboradores),
                totalEmpresa: {
                    totalProventos: listaFolhas.reduce((a, f) => a + (f.totalEmpresa?.totalProventos || 0), 0),
                    totalDescontos: listaFolhas.reduce((a, f) => a + (f.totalEmpresa?.totalDescontos || 0), 0),
                    liquido: listaFolhas.reduce((a, f) => a + (f.totalEmpresa?.liquido || 0), 0),
                    situacoes: listaFolhas[0].totalEmpresa?.situacoes || {}
                }
            };

            let dadosMedias = null;
            if (listaMedias.length > 0) {
                dadosMedias = {
                    modelo: 'SIGA/GPER080',
                    colaboradores: listaMedias.flatMap(m => m.colaboradores),
                    porMatricula: Object.assign({}, ...listaMedias.map(m => m.porMatricula))
                };
            }

            const configUsuario = {
                verbasCustom: lerVerbasCustomDaUI()
            };
            if (inputTerceiros.value !== '') configUsuario.aliquotaTerceiros = Number(inputTerceiros.value);
            if (inputRat.value !== '') configUsuario.aliquotaRat = Number(inputRat.value);

            expandirFiltradosAuto = false;
            const modeloSel = selectModelo.value;
            if (modeloSel === 'gper106-adiantamento') {
                ultimoResultado = auditarGper106Adiantamento(dadosFolha, configUsuario);
            } else if (modeloSel === 'gper106-folha-mensal') {
                ultimoResultado = auditarGper106Mensal(dadosFolha, configUsuario);
            } else if (modeloSel === 'gper106-13-1p') {
                ultimoResultado = auditarGper106PrimeiraParcela(dadosFolha, dadosMedias, configUsuario);
            } else {
                ultimoResultado = auditarGper106(dadosFolha, dadosMedias, configUsuario);
            }
            ultimoResultado.modeloId = modeloSel;
            renderizarResultado(ultimoResultado);
            const nomeModeloNotif = modeloSel === 'gper106-adiantamento'
                ? 'Adiantamento'
                : modeloSel === 'gper106-folha-mensal'
                    ? 'Folha Mensal'
                    : modeloSel === 'gper106-13-1p'
                        ? '1ª Parcela 13º'
                        : '2ª Parcela 13º';
            notificar(`Conferência (${nomeModeloNotif}) concluída: ${ultimoResultado.kpis.totalColaboradores} colaboradores analisados.`, 'success');
        } catch (err) {
            console.error(err);
            notificar(err.message || 'Erro ao processar os PDFs.', 'error');
        } finally {
            btnProcessar.disabled = arquivosPrincipais.length === 0;
            btnProcessar.textContent = 'Executar Conferência';
        }
    });

    function aplicarFiltroPorKPI(status) {
        if (!ultimoResultado) return;
        filtroStatus.value = status;
        expandirFiltradosAuto = (status === 'alerta' || status === 'erro');
        renderizarTabela();
        atualizarDestaqueKPIs();
        const tabelaEl = document.getElementById('tabela-conferencia');
        if (tabelaEl) {
            tabelaEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }

    function atualizarDestaqueKPIs() {
        const atual = filtroStatus.value;
        kpisWrap.querySelectorAll('[data-kpi-filtro]').forEach((card) => {
            card.classList.toggle('conf-kpi-card--ativo', card.dataset.kpiFiltro === atual);
        });
    }

    function renderizarResultado(res) {
        emptyState.style.display = 'none';
        resultadosWrap.style.display = '';

        const ehMensal = res.modeloId === 'gper106-folha-mensal';
        const ehAdto = res.modeloId === 'gper106-adiantamento';
        const eh13Primeira = res.modeloId === 'gper106-13-1p';
        const thRefAvos = document.getElementById('th-ref-avos');
        if (thRefAvos) thRefAvos.textContent = ehAdto ? 'Dias' : ((ehMensal || eh13Primeira) ? 'Ref.' : 'Avos');

        let textoEncargos = `Empresa ${res.parametrosEncargos.aliquotaInssEmpresa}% · Terceiros ${res.parametrosEncargos.aliquotaTerceiros}% · RAT ${res.parametrosEncargos.aliquotaRat}%`;
        if (ehMensal && res.parametrosEncargos.porFilial && Object.keys(res.parametrosEncargos.porFilial).length > 1) {
            const resumoFiliais = Object.entries(res.parametrosEncargos.porFilial)
                .map(([fil, p]) => `${fil}: RAT ${p.aliquotaRat}%`)
                .join(', ');
            textoEncargos = `Por filial (${resumoFiliais})`;
        }

        tituloEmpresa.textContent = `${res.meta.grupoEmpresa || 'Empresa'} — Filial ${res.meta.filialNome || ''}`;
        subtituloEmpresa.textContent = ehAdto
            ? `Competência: ${res.meta.competencia || '-'} | Dt.Ref: ${res.meta.dtRef || '-'} | Dt.Pagto: ${res.meta.dtPagto || '-'} | Conferência de Adiantamento Salarial`
            : eh13Primeira
                ? `Competência: ${res.meta.competencia || '-'} | Dt.Ref: ${res.meta.dtRef || '-'} | Dt.Pagto: ${res.meta.dtPagto || '-'} | Conferência 1ª Parcela 13º (sem encargos patronais na 1ª parcela)`
                : `Competência: ${res.meta.competencia || '-'} | Dt.Ref: ${res.meta.dtRef || '-'} | Dt.Pagto: ${res.meta.dtPagto || '-'} | Encargos (${res.parametrosEncargos.detectadoAutomaticamente ? 'auto-detectados' : 'configurados'}): ${textoEncargos}`;

        const k = res.kpis;
        kpisWrap.innerHTML = `
            <div class="conf-kpi-card conf-kpi-card--clicavel" data-kpi-filtro="todos" role="button" tabindex="0" title="Clique para ver todos os colaboradores">
                <div class="conf-kpi-label">Colaboradores</div>
                <div class="conf-kpi-value">${k.totalColaboradores}</div>
            </div>
            <div class="conf-kpi-card conf-kpi-card--clicavel" data-kpi-filtro="ok" role="button" tabindex="0" title="Clique para filtrar aprovados">
                <div class="conf-kpi-label">Aprovados (100% OK)</div>
                <div class="conf-kpi-value" style="color: var(--cor-text-success, #047857);">${k.aprovados}</div>
            </div>
            <div class="conf-kpi-card conf-kpi-card--clicavel" data-kpi-filtro="alerta" role="button" tabindex="0" title="Clique para ver quais colaboradores têm alertas">
                <div class="conf-kpi-label">Com Alertas (ver quais)</div>
                <div class="conf-kpi-value" style="color: var(--cor-text-info, #1e3a8a);">${k.comAlertas}</div>
            </div>
            <div class="conf-kpi-card conf-kpi-card--clicavel" data-kpi-filtro="erro" role="button" tabindex="0" title="Clique para ver quais colaboradores têm erros">
                <div class="conf-kpi-label">Com Erros (ver quais)</div>
                <div class="conf-kpi-value" style="color: var(--cor-text-danger, #b91c1c);">${k.comErros}</div>
            </div>
            <div class="conf-kpi-card">
                <div class="conf-kpi-label">Líquido Total</div>
                <div class="conf-kpi-value">R$ ${fmtMoeda(k.liquido)}</div>
            </div>
            <div class="conf-kpi-card">
                <div class="conf-kpi-label">${ehAdto ? 'Adiantamento Bruto' : (ehMensal ? 'FGTS Total' : 'FGTS 13º Total')}</div>
                <div class="conf-kpi-value">R$ ${fmtMoeda(ehAdto ? k.proventos : k.fgts)}</div>
            </div>
            <div class="conf-kpi-card">
                <div class="conf-kpi-label">${ehAdto ? 'Desc. Prov. eConsig' : (eh13Primeira ? 'Total Descontos' : (ehMensal ? 'INSS + IRRF Total' : 'Ded. Maternidade (E12)'))}</div>
                <div class="conf-kpi-value">R$ ${fmtMoeda((ehAdto || eh13Primeira) ? k.descontos : (ehMensal ? (k.inss + k.irrf) : k.deducaoMaternidade))}</div>
            </div>
        `;

        kpisWrap.querySelectorAll('[data-kpi-filtro]').forEach((card) => {
            const acao = () => aplicarFiltroPorKPI(card.dataset.kpiFiltro);
            card.addEventListener('click', acao);
            card.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    acao();
                }
            });
        });
        atualizarDestaqueKPIs();

        const bat = res.batimentoEmpresa;
        batimentoWrap.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <strong>Batimento Vertical (Soma dos Colaboradores × Total Empresa no PDF):</strong>
                <span class="conf-badge ${bat.ok ? 'conf-badge--ok' : 'conf-badge--erro'}">
                    ${bat.ok ? 'Batimento OK' : 'Divergência no Total'}
                </span>
            </div>
            <div style="font-size:0.84rem; color:var(--cor-texto-secundario, #64748b); margin-top:6px;">
                Proventos: <strong>R$ ${fmtMoeda(bat.calculado.proventos)}</strong> (PDF: R$ ${fmtMoeda(bat.informado.proventos)}) ·
                Descontos: <strong>R$ ${fmtMoeda(bat.calculado.descontos)}</strong> (PDF: R$ ${fmtMoeda(bat.informado.descontos)}) ·
                Líquido: <strong>R$ ${fmtMoeda(bat.calculado.liquido)}</strong> (PDF: R$ ${fmtMoeda(bat.informado.liquido)})
            </div>
        `;

        renderizarTabela();

        if (res.ausentesNaFolha.length > 0) {
            secAusentes.style.display = '';
            tbodyAusentes.innerHTML = res.ausentesNaFolha.map(a => `
                <tr>
                    <td>${escapeHtml(a.matricula)}</td>
                    <td>${escapeHtml(a.nome)}</td>
                    <td>${escapeHtml(a.admissao)}</td>
                    <td style="text-align:right;">R$ ${fmtMoeda(a.mediaTotal)}</td>
                    <td style="text-align:right;">R$ ${fmtMoeda(a.adiantamento)}</td>
                </tr>
            `).join('');
        } else {
            secAusentes.style.display = 'none';
        }
    }

    function renderizarTabela() {
        if (!ultimoResultado) return;
        const st = filtroStatus.value;
        const sit = filtroSituacao.value;
        const termo = buscaColaborador.value.trim().toLowerCase();

        const filtrados = ultimoResultado.colaboradores.filter((c) => {
            const sitCol = c.sitFolha || c.situacao || 'NORMAL';
            if (st !== 'todos' && c.statusGeral !== st) return false;
            if (sit === 'MATERNIDADE' && (c.deducaoMaternidade || 0) <= 0) return false;
            if (sit !== 'todos' && sit !== 'MATERNIDADE' && sitCol !== sit) return false;
            if (termo && !c.nome.toLowerCase().includes(termo) && !c.matricula.toLowerCase().includes(termo)) return false;
            return true;
        });

        contadorFiltrados.textContent = `(${filtrados.length} de ${ultimoResultado.colaboradores.length})`;

        if (!filtrados.length) {
            tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:24px; color:var(--cor-texto-secundario, #64748b);">Nenhum colaborador encontrado para os filtros aplicados.</td></tr>`;
            return;
        }

        tbody.innerHTML = filtrados.map((c, idx) => {
            const errosCount = c.errosCount ?? c.checks.filter(ck => ck.status === 'erro').length;
            const alertasCount = c.alertasCount ?? c.checks.filter(ck => ck.status === 'alerta').length;
            const sitCol = c.sitFolha || c.situacao || 'NORMAL';
            const badgeClass = c.statusGeral === 'erro' ? 'conf-badge--erro' : (c.statusGeral === 'alerta' ? 'conf-badge--alerta' : 'conf-badge--ok');
            const badgeText = c.statusGeral === 'erro' ? `${errosCount} Erro(s)` : (c.statusGeral === 'alerta' ? `${alertasCount} Alerta(s)` : 'OK');
            const sitLabel = (c.deducaoMaternidade || 0) > 0 ? `${sitCol} · MATERN.` : sitCol;
            const refAvosTexto = typeof c.avos === 'number' ? `${c.avos}/12` : escapeHtml(String(c.avos ?? '-'));

            const checksHtml = c.checks.map((ck) => {
                const bCls = ck.status === 'erro' ? 'conf-badge--erro' : (ck.status === 'alerta' ? 'conf-badge--alerta' : 'conf-badge--ok');
                return `
                    <div class="conf-check-item">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
                            <strong style="font-size:0.8rem;">${escapeHtml(ck.regra)}</strong>
                            <span class="conf-badge ${bCls}">${ck.status.toUpperCase()}</span>
                        </div>
                        <div style="color:var(--cor-texto-secundario, #64748b); font-size:0.79rem;">
                            ${escapeHtml(ck.mensagem)}
                        </div>
                    </div>
                `;
            }).join('');

            const mediasExtra = c.mediasDetalhe
                ? `<div style="margin-top:10px; font-size:0.8rem; color:var(--cor-texto-secundario, #64748b);">
                        <strong>Memória GPER080:</strong> Verbas apuradas: ${c.mediasDetalhe.verbas.map(v => `${escapeHtml(v.codigo)} ${escapeHtml(v.descricao)} (Média Pgto: R$ ${fmtMoeda(v.mediaPgtoValorAtual)})`).join(' · ') || 'Sem variáveis'}
                   </div>`
                : '';

            return `
                <tr class="conf-row-clicavel" data-detalhe-id="det-${idx}" tabindex="0">
                    <td><code>${escapeHtml(c.matricula)}</code></td>
                    <td><strong>${escapeHtml(c.nome)}</strong><br><small style="color:var(--cor-texto-secundario, #64748b);">${escapeHtml(c.funcao)}</small></td>
                    <td>${escapeHtml(sitLabel)}</td>
                    <td style="text-align:right;">${refAvosTexto}</td>
                    <td style="text-align:right;">R$ ${fmtMoeda(c.totalProventos)}</td>
                    <td style="text-align:right;">R$ ${fmtMoeda(c.totalDescontos)}</td>
                    <td style="text-align:right;"><strong>R$ ${fmtMoeda(c.liquido)}</strong></td>
                    <td style="text-align:right;">R$ ${fmtMoeda(c.fgts)}</td>
                    <td style="text-align:center;"><span class="conf-badge ${badgeClass}">${badgeText}</span></td>
                </tr>
                <tr id="det-${idx}" class="conf-detalhe-row" style="${expandirFiltradosAuto ? '' : 'display:none;'}">
                    <td colspan="9">
                        <div class="conf-checks-list">${checksHtml}</div>
                        ${mediasExtra}
                    </td>
                </tr>
            `;
        }).join('');

        tbody.querySelectorAll('.conf-row-clicavel').forEach((tr) => {
            const toggle = () => {
                const det = document.getElementById(tr.dataset.detalheId);
                if (det) det.style.display = det.style.display === 'none' ? '' : 'none';
            };
            tr.addEventListener('click', toggle);
            tr.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggle();
                }
            });
        });
    }

    filtroStatus.addEventListener('change', () => {
        expandirFiltradosAuto = false;
        atualizarDestaqueKPIs();
        renderizarTabela();
    });
    filtroSituacao.addEventListener('change', renderizarTabela);
    buscaColaborador.addEventListener('input', renderizarTabela);

    btnExportExcel.addEventListener('click', () => {
        if (!ultimoResultado) return;
        try {
            const nome = ultimoResultado.modeloId === 'gper106-adiantamento'
                ? 'Adiantamento'
                : ultimoResultado.modeloId === 'gper106-folha-mensal'
                    ? 'Folha_Mensal'
                    : '2a_Parcela_13';
            exportarConferenciaExcel(ultimoResultado, nome);
        } catch (err) {
            notificar(err.message, 'error');
        }
    });

    btnExportPdf.addEventListener('click', () => {
        if (!ultimoResultado) return;
        try {
            const nome = ultimoResultado.modeloId === 'gper106-adiantamento'
                ? 'Adiantamento Salarial'
                : ultimoResultado.modeloId === 'gper106-folha-mensal'
                    ? 'Folha Mensal'
                    : '2ª Parcela do 13º Salário';
            exportarConferenciaPDF(ultimoResultado, nome);
        } catch (err) {
            notificar(err.message, 'error');
        }
    });
});
