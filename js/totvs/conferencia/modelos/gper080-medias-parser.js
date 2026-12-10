// js/totvs/conferencia/modelos/gper080-medias-parser.js
/**
 * Parser puro para o relatório TOTVS Protheus SIGA/GPER080
 * (Demonstrativo de Média de Horas Extras e Adicionais para 13º Salário).
 * Usado como relatório complementar opcional para auditar as médias (317/319/326)
 * e o adiantamento (946) do GPER106.
 */

import { parseValorBR } from './gper106-13-2p-parser.js';

/**
 * Compacta espaços inseridos entre letras por OCR (ex: "F u n c i o n a r i o" -> "Funcionario"),
 * mantendo texto normal intacto.
 */
function normalizarLinhaGper080(linha) {
    // Remove bordas verticais '|' e pipes duplos '||' substituindo por delimitador claro
    let s = String(linha || '').replace(/\|\|/g, '  ||  ').replace(/^\|+|\|+$/g, '').trim();
    // Detecta se a linha tem padrão espaçado letra-a-letra (muitos tokens de 1 caractere)
    const tokens = s.split(/\s+/);
    const singleCharCount = tokens.filter(t => t.length === 1 && /[A-Za-z0-9.,:/*-]/.test(t)).length;
    if (tokens.length > 8 && singleCharCount / tokens.length > 0.55) {
        // Reconstrói palavras separadas por 2+ espaços
        s = s
            .split(/\s{2,}/)
            .map(bloco => bloco.replace(/\s+/g, ''))
            .join('  ');
    }
    return s;
}

function criarColaboradorMediasVazio() {
    return {
        filial: '',
        nome: '',
        matricula: '',
        admissao: '',
        salarioBase: 0,
        verbas: [], // [{ codigo, descricao, divisorAvos, totalValorAtual, mediaValorAtual, mediaPgtoValorAtual, mesesCount }]
        totalAdiantamento: 0,
        totais: {
            totOutros: 0,
            medOutros: 0,
            outrosPgto: 0,
            totHExt: 0,
            medHExt: 0,
            hExtPgto: 0,
            totalGeral: 0,
            mediaGeral: 0,
            mediaPgtoGeral: 0
        }
    };
}

/**
 * Faz o parse completo do relatório SIGA/GPER080.
 * @param {string[]|string} entrada
 */
export function parseGper080(entrada) {
    const linhasBrutas = Array.isArray(entrada)
        ? entrada
        : String(entrada || '').split(/\r?\n/);

    const colaboradores = [];
    const porMatricula = {};
    let atual = null;
    let blocoEsq = null;
    let blocoDir = null;

    function garantirVerba(lado, codigo, descricao) {
        const v = {
            codigo,
            descricao: descricao.trim(),
            divisorAvos: 0,
            lancamentos: [],
            totalValorAtual: 0,
            mediaValorAtual: 0,
            mediaPgtoValorAtual: 0
        };
        if (atual) atual.verbas.push(v);
        if (lado === 'esq') blocoEsq = { tipo: 'verba', ref: v };
        else blocoDir = { tipo: 'verba', ref: v };
    }

    function processarColuna(texto, lado) {
        const t = texto.trim();
        if (!t || /^REF\.\s*DATA/i.test(t) || /^_+/.test(t) || /^VALOR$/i.test(t)) return;

        // Cabeçalho de verba: "*** 050 - COMISSOES ***"
        const mVerba = t.match(/\*{2,3}\s*(\d{3})\s*-\s*(.+?)\s*\*{2,3}/);
        if (mVerba) {
            garantirVerba(lado, mVerba[1], mVerba[2]);
            return;
        }

        // Cabeçalho TOTAL ADTO.
        if (/\*{2,3}\s*TOTAL\s*ADTO/i.test(t)) {
            if (lado === 'esq') blocoEsq = { tipo: 'adto' };
            else blocoDir = { tipo: 'adto' };
            return;
        }

        // Cabeçalho TOTAIS - 13o Salario
        if (/\*{2,3}\s*TOTAIS\s*-\s*13/i.test(t)) {
            if (lado === 'esq') blocoEsq = { tipo: 'totais' };
            else blocoDir = { tipo: 'totais' };
            return;
        }

        const bloco = lado === 'esq' ? blocoEsq : blocoDir;
        if (!bloco || !atual) return;

        if (bloco.tipo === 'adto') {
            const mTotAdto = t.match(/^\*{2}\s*TOTAL\s+[\d.,]+\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})/i);
            if (mTotAdto) {
                atual.totalAdiantamento = parseValorBR(mTotAdto[2]);
                return;
            }
            const mTotAdtoSimples = t.match(/^\*{2}\s*TOTAL\s+[\d.,]+\s+([\d.]+,\d{2})$/i);
            if (mTotAdtoSimples) {
                atual.totalAdiantamento = parseValorBR(mTotAdtoSimples[1]);
            }
            return;
        }

        if (bloco.tipo === 'totais') {
            const mLinhaTot = t.match(/^(\*{1,2})\s*([A-Z.\s]+?)\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})$/i);
            if (mLinhaTot) {
                const rotulo = mLinhaTot[2].replace(/\s+/g, ' ').trim().toUpperCase();
                const valAtual = parseValorBR(mLinhaTot[5]);
                if (rotulo === 'TOT OUTROS') atual.totais.totOutros = valAtual;
                else if (rotulo === 'MED OUTROS') atual.totais.medOutros = valAtual;
                else if (rotulo === 'OUTROS PGTO') atual.totais.outrosPgto = valAtual;
                else if (rotulo === 'TOT H.EXT') atual.totais.totHExt = valAtual;
                else if (rotulo === 'MED H.EXT') atual.totais.medHExt = valAtual;
                else if (rotulo === 'H.EXT PGTO') atual.totais.hExtPgto = valAtual;
                else if (rotulo === 'TOTAL') atual.totais.totalGeral = valAtual;
                else if (rotulo === 'MEDIA') atual.totais.mediaGeral = valAtual;
                else if (rotulo === 'MEDIA PGTO') atual.totais.mediaPgtoGeral = valAtual;
            }
            return;
        }

        if (bloco.tipo === 'verba') {
            const v = bloco.ref;
            // Lançamento mensal: "05/26 29/05/2026 0,00 582,00 582,00"
            const mMes = t.match(/^(\d{2}\/\d{2})\s+(\d{2}\/\d{2}\/\d{4})\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})$/);
            if (mMes) {
                v.lancamentos.push({
                    ref: mMes[1],
                    dataPgto: mMes[2],
                    horas: parseValorBR(mMes[3]),
                    valorOrig: parseValorBR(mMes[4]),
                    valorAtual: parseValorBR(mMes[5])
                });
                return;
            }

            const mTot = t.match(/^\*{2}\s*TOTAL\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})$/i);
            if (mTot) {
                v.totalValorAtual = parseValorBR(mTot[3]);
                return;
            }

            const mMed = t.match(/^\*{2}\s*MEDIA\s*\((\d+)\)\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})$/i);
            if (mMed) {
                v.divisorAvos = Number(mMed[1]);
                v.mediaValorAtual = parseValorBR(mMed[4]);
                return;
            }

            const mMedPgto = t.match(/^\*{2}\s*MEDIA\s*PGTO\s*\((\d+)\)\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})$/i);
            if (mMedPgto) {
                v.mediaPgtoValorAtual = parseValorBR(mMedPgto[4]);
            }
        }
    }

    for (const raw of linhasBrutas) {
        const l = normalizarLinhaGper080(raw);
        if (!l) continue;

        if (/^(Folha|SIGA|Hora|DATA\s*BASE|_+$)/i.test(l)) continue;

        // Novo funcionário no GPER080
        if (/^Filial\s*:/i.test(l)) {
            if (atual && atual.matricula) {
                colaboradores.push(atual);
                porMatricula[atual.matricula] = atual;
            }
            atual = criarColaboradorMediasVazio();
            atual.filial = l.replace(/^Filial\s*:\s*/i, '').trim();
            blocoEsq = null;
            blocoDir = null;
            continue;
        }

        if (!atual) continue;

        if (/^Funcionario/i.test(l)) {
            const mFunc = l.match(/Funcionario\.+:\s*(.+?)\s+Cart\.Trab\..*?Registro:\s*(\S+)\s+Admissao:\s*(\d{2}\/\d{2}\/\d{4})/i);
            if (mFunc) {
                atual.nome = mFunc[1].trim();
                atual.matricula = mFunc[2].trim();
                atual.admissao = mFunc[3].trim();
            }
            continue;
        }

        if (/^Centro\s*de\s*Custo/i.test(l)) continue;

        if (/^Salario\s*Base/i.test(l)) {
            const mSal = l.match(/Salario\s*Base\.+:\s*([\d.]+,\d{2})/i);
            if (mSal) atual.salarioBase = parseValorBR(mSal[1]);
            continue;
        }

        // Divide em coluna esquerda e direita usando '||' quando presente
        if (l.includes('||')) {
            const [esq, dir] = l.split('||');
            if (esq) processarColuna(esq, 'esq');
            if (dir) processarColuna(dir, 'dir');
        } else {
            processarColuna(l, 'esq');
        }
    }

    if (atual && atual.matricula) {
        colaboradores.push(atual);
        porMatricula[atual.matricula] = atual;
    }

    return {
        modelo: 'SIGA/GPER080',
        colaboradores,
        porMatricula
    };
}
