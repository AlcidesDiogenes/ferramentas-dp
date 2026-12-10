// js/totvs/conferencia/pdf-extractor.js
/**
 * Extrator de texto de PDF no navegador via PDF.js.
 * Preserva a ordem visual das linhas (agrupando itens por coordenada Y e
 * ordenando por X), adicionando separadores claros quando há grandes saltos
 * horizontais entre colunas.
 */

const PDFJS_WORKER_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

/**
 * Agrupa os itens de texto de uma página PDF em linhas ordenadas de cima para baixo,
 * e dentro de cada linha da esquerda para a direita.
 * @param {Array<{str: string, transform: number[], width?: number}>} items
 * @param {number} toleranciaY
 * @returns {string[]}
 */
export function agruparItensEmLinhas(items, toleranciaY = 2.5) {
    if (!Array.isArray(items) || items.length === 0) return [];

    const validos = items
        .filter(it => it && typeof it.str === 'string' && it.str.length > 0 && Array.isArray(it.transform))
        .map(it => ({
            str: it.str,
            x: it.transform[4],
            y: it.transform[5],
            width: it.width || 0
        }));

    // Ordena de cima para baixo (Y decrescente no sistema de coordenadas PDF)
    validos.sort((a, b) => {
        if (Math.abs(a.y - b.y) > toleranciaY) return b.y - a.y;
        return a.x - b.x;
    });

    const grupos = [];
    for (const item of validos) {
        const ultimo = grupos[grupos.length - 1];
        if (!ultimo || Math.abs(ultimo.y - item.y) > toleranciaY) {
            grupos.push({ y: item.y, itens: [item] });
        } else {
            ultimo.itens.push(item);
        }
    }

    return grupos.map((grupo) => {
        grupo.itens.sort((a, b) => a.x - b.x);
        let linha = '';
        let prevEndX = null;
        for (const item of grupo.itens) {
            const texto = item.str;
            if (!texto.trim()) {
                if (linha && !linha.endsWith(' ')) linha += ' ';
                continue;
            }
            if (prevEndX !== null) {
                const gap = item.x - prevEndX;
                if (gap > 14 && !linha.endsWith(' ')) {
                    linha += '  ';
                } else if (gap > 2.5 && !linha.endsWith(' ')) {
                    linha += ' ';
                }
            }
            linha += texto;
            prevEndX = item.x + (item.width || texto.length * 4.2);
        }
        return linha.trimEnd();
    }).filter(l => l.trim().length > 0);
}

/**
 * Extrai todas as linhas de um arquivo PDF (File/ArrayBuffer) no navegador.
 * @param {File|ArrayBuffer} arquivoOuBuffer
 * @returns {Promise<{ totalPaginas: number, paginas: Array<{numero: number, linhas: string[]}>, linhas: string[] }>}
 */
export async function extrairLinhasPDF(arquivoOuBuffer) {
    const lib = (typeof window !== 'undefined' && window.pdfjsLib) || (typeof pdfjsLib !== 'undefined' ? pdfjsLib : null);
    if (!lib) {
        throw new Error('A biblioteca de leitura de PDF (PDF.js) ainda não terminou de carregar. Aguarde alguns segundos e tente novamente.');
    }
    lib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;

    const buffer = arquivoOuBuffer instanceof ArrayBuffer
        ? arquivoOuBuffer
        : await arquivoOuBuffer.arrayBuffer();

    const pdf = await lib.getDocument({ data: buffer }).promise;
    const paginas = [];
    const todasLinhas = [];

    for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        const linhasPagina = agruparItensEmLinhas(content.items);
        paginas.push({ numero: i, linhas: linhasPagina });
        todasLinhas.push(...linhasPagina);
    }

    return {
        totalPaginas: pdf.numPages,
        paginas,
        linhas: todasLinhas
    };
}
