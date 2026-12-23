// js/simuladores/estabilidade-provisoria.js
//
// Controlador da tela "Multa de Estabilidade Provisória".
// A lógica de cálculo vive em `./calculo-estabilidade.js` (funções puras).

import { calcularIndenizacaoEstabilidade } from './calculo-estabilidade.js';
import { gerarPDFEstabilidade } from '../pdf-generators/estabilidade-pdf.js';

const moeda = (v) => `R$ ${(Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dataBR = (d) => d ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : '—';

let ultimoResultado = null;

function mostrarErro(mensagem) {
    const erroEl = document.getElementById('estabilidade-erro');
    const painelEl = document.getElementById('painel-resultado-estabilidade');
    erroEl.textContent = mensagem;
    erroEl.classList.remove('hidden');
    painelEl.classList.add('hidden');
}

function limparErro() {
    const erroEl = document.getElementById('estabilidade-erro');
    erroEl.textContent = '';
    erroEl.classList.add('hidden');
}

function notificar(mensagem, tipo = 'info') {
    if (typeof window.mostrarToast === 'function') {
        window.mostrarToast(mensagem, tipo);
    }
}

function obterEntradasDoFormulario() {
    const form = document.getElementById('form-estabilidade');
    const avisoRadio = form.querySelector('input[name="tipoAvisoPrevio"]:checked');
    const criterioRadio = form.querySelector('input[name="criterioPadrao"]:checked');

    return {
        salarioMensal: document.getElementById('salarioMensal').value,
        mediasAdicionais: document.getElementById('mediasAdicionais').value || 0,
        dataAdmissao: document.getElementById('dataAdmissao').value || null,
        dataRescisao: document.getElementById('dataRescisao').value,
        dataInicioEstabilidade: document.getElementById('dataInicioEstabilidade').value || null,
        dataFimEstabilidade: document.getElementById('dataFimEstabilidade').value,
        tipoAvisoPrevio: avisoRadio ? avisoRadio.value : 'indenizado',
        criterioPadrao: criterioRadio ? criterioRadio.value : 'corridos',
        incluirReflexos: document.getElementById('incluirReflexos').checked,
        incluirFgts: document.getElementById('incluirFgts').checked
    };
}

function renderizarResultado(res) {
    ultimoResultado = res;
    limparErro();

    const p = res.parametros;
    const ehComercial = p.criterioPadrao === 'comercial';
    const destaque = ehComercial ? res.comercial : res.corridos;
    const labelDestaque = ehComercial ? 'Base Comercial' : 'Dias Corridos';

    const infoAdmissao = p.dataAdmissao ? ` · Admissão: ${dataBR(p.dataAdmissao)}` : '';
    document.getElementById('resumo-periodo-estabilidade').textContent =
        `Período indenizado: ${dataBR(p.inicioIndenizacao)} a ${dataBR(p.dataFimEstabilidade)}${infoAdmissao} · Valor diário: ${moeda(p.valorDiarioArredondado)} (${p.valorDiarioExato.toFixed(5).replace('.', ',')} exato)`;

    const avisoEl = document.getElementById('aviso-periodo-estabilidade');
    if (res.semPeriodoRestante) {
        avisoEl.textContent = 'A data de rescisão é igual ou posterior ao fim da estabilidade. Não há dias restantes a indenizar.';
        avisoEl.classList.remove('hidden');
    } else if (res.rescisaoAntesDoInicio) {
        avisoEl.textContent = 'Atenção: a data de rescisão informada é anterior ao início da estabilidade. Confira as datas antes de emitir o relatório.';
        avisoEl.classList.remove('hidden');
    } else if (p.tipoAvisoPrevio === 'trabalhado') {
        avisoEl.textContent = 'Atenção: conforme a Súmula 348 do TST, a concessão de aviso prévio trabalhado durante a fluência da garantia de emprego é inválida.';
        avisoEl.classList.remove('hidden');
    } else {
        avisoEl.classList.add('hidden');
        avisoEl.textContent = '';
    }

    document.getElementById('kpi-total-label').textContent = `Total Geral (${labelDestaque})`;
    document.getElementById('kpi-total-valor').textContent = moeda(destaque.totalGeral);
    document.getElementById('kpi-subtotal-valor').textContent = moeda(destaque.subtotalIndenizacao);
    document.getElementById('kpi-dias-valor').textContent = `${destaque.dias} dias`;
    document.getElementById('kpi-avos-valor').textContent =
        res.avos13 === res.avosFerias
            ? `${res.avos13}/12`
            : `13º: ${res.avos13}/12 | Fér.: ${res.avosFerias}/12`;

    document.getElementById('th-criterio-selecionado').textContent = `${labelDestaque} (${destaque.dias} dias)`;
    document.getElementById('th-meses-dias').textContent = ehComercial ? 'Dias comerciais' : 'Dias corridos';

    const linhas = [
        {
            rubrica: 'Salários do período restante',
            formula: '(Base ÷ 30) × Dias',
            valor: moeda(destaque.salarios)
        },
        {
            rubrica: `13º salário proporcional (${res.avos13}/12)`,
            formula: p.incluirReflexos ? `(Base ÷ 12) × ${res.avos13}` : 'Desabilitado (CCT)',
            valor: moeda(destaque.decimoTerceiro)
        },
        {
            rubrica: `Férias proporcionais (${res.avosFerias}/12)`,
            formula: p.incluirReflexos
                ? `(Base ÷ 12) × ${res.avosFerias}${p.dataAdmissao ? ` (p. aquisitivo: ${res.avosFeriasFim} − ${res.avosFeriasRescisao})` : ''}`
                : 'Desabilitado (CCT)',
            valor: moeda(destaque.ferias)
        },
        {
            rubrica: '1/3 constitucional sobre férias',
            formula: p.incluirReflexos ? 'Férias ÷ 3' : 'Desabilitado (CCT)',
            valor: moeda(destaque.tercoFerias)
        },
        {
            rubrica: 'Subtotal da Indenização',
            formula: 'Soma das verbas acima',
            valor: moeda(destaque.subtotalIndenizacao),
            destaque: true
        },
        {
            rubrica: 'FGTS (8%) sobre estabilidade',
            formula: p.incluirFgts ? '(Salários + 13º) × 0,08' : 'Desabilitado (CCT)',
            valor: moeda(destaque.fgts)
        },
        {
            rubrica: 'Multa 40% FGTS (estabilidade)',
            formula: p.incluirFgts ? 'FGTS estabilidade × 0,40' : 'Desabilitado (CCT)',
            valor: moeda(destaque.multa40)
        },
        {
            rubrica: 'Total Geral (com FGTS + 40%)',
            formula: 'Subtotal + FGTS + Multa 40%',
            valor: moeda(destaque.totalGeral),
            total: true
        }
    ];

    const tbody = document.getElementById('tbody-memoria-estabilidade');
    tbody.innerHTML = linhas.map((l) => {
        const styleRow = l.total
            ? 'font-weight: 800; background: var(--cor-card-subtle-bg, #f8fafc); border-top: 2px solid var(--cor-borda, #e2e8f0);'
            : (l.destaque ? 'font-weight: 700; background: var(--cor-card-subtle-bg, #f8fafc);' : '');
        return `
            <tr style="${styleRow}">
                <td>${l.rubrica}</td>
                <td style="color: var(--cor-texto-secundario, #64748b); font-size: 0.82rem;">${l.formula}</td>
                <td style="text-align: right; font-variant-numeric: tabular-nums; color: var(--cor-text-info, #1e3a8a); font-weight: ${l.total || l.destaque ? '800' : '600'};">${l.valor}</td>
            </tr>
        `;
    }).join('');

    const tbodyMeses = document.getElementById('tbody-meses-estabilidade');
    if (res.meses.length === 0) {
        tbodyMeses.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--cor-texto-secundario, #64748b);">Nenhum mês restante no período de estabilidade.</td></tr>';
    } else {
        tbodyMeses.innerHTML = res.meses.map((m) => `
            <tr>
                <td>${m.label}</td>
                <td>${String(m.diaInicio).padStart(2, '0')} a ${String(m.diaFim).padStart(2, '0')}</td>
                <td style="text-align: right; font-variant-numeric: tabular-nums;">${ehComercial ? m.diasComerciais : m.diasCorridos}</td>
                <td style="text-align: center; font-weight: 600; color: ${m.avo ? 'var(--cor-text-success, #047857)' : 'var(--cor-texto-secundario, #64748b)'};">${m.avo ? '1/12' : '0/12'}</td>
            </tr>
        `).join('');
    }

    const blocoMemoriaFerias = document.getElementById('detalhe-memoria-ferias');
    const tbodyMemoriaFerias = document.getElementById('tbody-memoria-ferias');
    if (p.dataAdmissao && Array.isArray(res.memoriaFerias) && res.memoriaFerias.length > 0) {
        document.getElementById('resumo-memoria-ferias').textContent =
            `Admissão em ${dataBR(p.dataAdmissao)}: ${res.avosFeriasRescisao} avos acumulados até a rescisão (${dataBR(p.dataRescisao)}) e ${res.avosFeriasFim} avos até o fim da estabilidade (${dataBR(p.dataFimEstabilidade)}). Diferença indenizada: ${res.avosFerias}/12.`;

        tbodyMemoriaFerias.innerHTML = res.memoriaFerias.map((pa) => `
            <tr>
                <td style="text-align: left; white-space: nowrap;">${dataBR(pa.inicio)} a ${dataBR(pa.fim)}</td>
                <td style="text-align: center; font-variant-numeric: tabular-nums; white-space: nowrap;">${pa.avosNaRescisao}/12</td>
                <td style="text-align: center; font-variant-numeric: tabular-nums; white-space: nowrap;">${pa.avosNoFim}/12</td>
                <td style="text-align: center; font-weight: 700; white-space: nowrap; color: ${pa.avosIndenizados > 0 ? 'var(--cor-text-success, #047857)' : 'var(--cor-texto-secundario, #64748b)'};">+${pa.avosIndenizados}/12</td>
                <td style="text-align: left; font-size: 0.84rem; color: var(--cor-texto-secundario, #64748b);">${pa.observacao}</td>
            </tr>
        `).join('');
        blocoMemoriaFerias.classList.remove('hidden');
    } else {
        tbodyMemoriaFerias.innerHTML = '';
        blocoMemoriaFerias.classList.add('hidden');
    }

    document.getElementById('alerta-prazo-data').textContent = dataBR(p.prazoPagamento);
    document.getElementById('alerta-prazo-pagamento').textContent =
        `Pagamento até ${dataBR(p.prazoPagamento)} (10 dias corridos após o término do contrato). O atraso gera multa equivalente a 1 salário mensal.`;

    document.getElementById('painel-resultado-estabilidade').classList.remove('hidden');
}

function executarCalculo() {
    const entradas = obterEntradasDoFormulario();
    const res = calcularIndenizacaoEstabilidade(entradas);
    if (!res.valido) {
        mostrarErro(res.erro);
        return false;
    }
    renderizarResultado(res);
    return true;
}

function carregarExemploBase() {
    document.getElementById('salarioMensal').value = '1769.57';
    document.getElementById('mediasAdicionais').value = '0';
    document.getElementById('dataAdmissao').value = '2026-10-06';
    document.getElementById('dataRescisao').value = '2026-12-28';
    document.getElementById('dataInicioEstabilidade').value = '2026-10-06';
    document.getElementById('dataFimEstabilidade').value = '2027-10-05';
    document.getElementById('incluirReflexos').checked = true;
    document.getElementById('incluirFgts').checked = true;

    const avisoIndenizado = document.querySelector('input[name="tipoAvisoPrevio"][value="indenizado"]');
    if (avisoIndenizado) avisoIndenizado.checked = true;

    const criterioCorridos = document.querySelector('input[name="criterioPadrao"][value="corridos"]');
    if (criterioCorridos) criterioCorridos.checked = true;

    executarCalculo();
}

function limparFormulario() {
    document.getElementById('form-estabilidade').reset();
    document.getElementById('mediasAdicionais').value = '0';
    limparErro();
    document.getElementById('painel-resultado-estabilidade').classList.add('hidden');
    ultimoResultado = null;
}

async function copiarResumoTexto() {
    if (!ultimoResultado) return;
    const p = ultimoResultado.parametros;
    const ehComercial = p.criterioPadrao === 'comercial';
    const sel = ehComercial ? ultimoResultado.comercial : ultimoResultado.corridos;
    const labelCriterio = ehComercial ? 'Base Comercial' : 'Dias Corridos';

    const texto = [
        'MEMÓRIA DE CÁLCULO — INDENIZAÇÃO DE ESTABILIDADE PROVISÓRIA',
        `Base salarial: ${moeda(p.baseSalarial)}${p.dataAdmissao ? ` | Admissão: ${dataBR(p.dataAdmissao)}` : ''} | Rescisão: ${dataBR(p.dataRescisao)} | Fim estabilidade: ${dataBR(p.dataFimEstabilidade)}`,
        `Período indenizado: ${dataBR(p.inicioIndenizacao)} a ${dataBR(p.dataFimEstabilidade)} | Avos 13º: ${ultimoResultado.avos13}/12 | Avos Férias: ${ultimoResultado.avosFerias}/12`,
        '',
        `${labelCriterio} (${sel.dias} dias): Subtotal ${moeda(sel.subtotalIndenizacao)} | FGTS ${moeda(sel.fgts)} | Multa 40% ${moeda(sel.multa40)} | Total ${moeda(sel.totalGeral)}`,
        '',
        `Prazo legal de pagamento (art. 477 § 6º CLT): ${dataBR(p.prazoPagamento)}`
    ].join('\n');

    try {
        await navigator.clipboard.writeText(texto);
        notificar('Resumo copiado para a área de transferência.', 'success');
    } catch {
        notificar('Não foi possível copiar automaticamente.', 'error');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('form-estabilidade');
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        const ok = executarCalculo();
        if (!ok) {
            const primeiroInvalido = form.querySelector(':invalid');
            if (primeiroInvalido) primeiroInvalido.focus();
        }
    });

    document.getElementById('btn-carregar-exemplo').addEventListener('click', carregarExemploBase);
    document.getElementById('btn-limpar-estabilidade').addEventListener('click', limparFormulario);
    document.getElementById('btn-copiar-resumo').addEventListener('click', copiarResumoTexto);

    // Atualiza a exibição imediatamente ao alternar entre Base Comercial e Dias Corridos
    form.querySelectorAll('input[name="criterioPadrao"]').forEach((radio) => {
        radio.addEventListener('change', () => {
            if (ultimoResultado) {
                ultimoResultado.parametros.criterioPadrao = radio.value;
                renderizarResultado(ultimoResultado);
            }
        });
    });

    document.getElementById('btn-exportar-pdf').addEventListener('click', () => {
        if (!ultimoResultado) {
            notificar('Calcule a indenização antes de exportar o PDF.', 'warning');
            return;
        }
        if (!window.pdfMake) {
            notificar('Biblioteca pdfMake não carregada nesta página.', 'error');
            return;
        }
        gerarPDFEstabilidade(ultimoResultado);
    });
});
