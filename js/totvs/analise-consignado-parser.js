// js/totvs/analise-consignado-parser.js
/**
 * Parser puro para o relatório Folha Analítica (SIGA/GPER106) do TOTVS Protheus.
 * Identifica dinamicamente todas as rubricas de desconto de consignado (eConsignado)
 * pela descrição na coluna DESCONTOS — sem depender de códigos fixos de rubrica —
 * consolidando os valores por colaborador, por rubrica e conferindo com o Total Empresa.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.TotvsConsignadoParser = factory();
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    function normalizarTexto(valor) {
        return String(valor == null ? '' : valor)
            .trim()
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/\s+/g, ' ');
    }

    function parseParaCentavos(valor) {
        if (valor == null || valor === '') return 0;
        if (typeof valor === 'number') {
            return Number.isFinite(valor) ? Math.round(valor * 100) : 0;
        }

        let texto = String(valor).trim().replace(/\s+/g, '').replace(/^R\$\s*/i, '');
        if (!texto) return 0;

        const temVirgula = texto.includes(',');
        const temPonto = texto.includes('.');

        if (temVirgula && temPonto) {
            if (texto.lastIndexOf(',') > texto.lastIndexOf('.')) {
                texto = texto.replace(/\./g, '').replace(',', '.');
            } else {
                texto = texto.replace(/,/g, '');
            }
        } else if (temVirgula) {
            texto = texto.replace(',', '.');
        }

        const numero = Number(texto);
        return Number.isFinite(numero) ? Math.round(numero * 100) : 0;
    }

    /**
     * Regra dinâmica de identificação de desconto de consignado:
     * - Aceita rubricas com ECONSIGNADO, E-CONSIGNADO, CONSIGNADO etc.
     * - Exclui explicitamente provisões (ex.: 876 PROV.ECONSIG.F),
     *   devoluções (ex.: DEV.PROV.ECONS) e bases/contribuições (ex.: CONT.PROV.ECON).
     */
    function ehRubricaConsignadoDesconto(descricao) {
        const norm = normalizarTexto(descricao);
        if (!norm) return false;

        if (
            /\b(prov|dev|cont)\b/.test(norm) ||
            norm.includes('prov.econsig') ||
            norm.includes('dev.prov') ||
            norm.includes('cont.prov')
        ) {
            return false;
        }

        return /\be?-?consignad[oa]?\b/.test(norm) || norm.includes('econsignad') || norm.includes('consignad');
    }

    function extrairMetadadosLinha(linha, meta) {
        const texto = String(linha || '').trim();
        if (!texto) return;

        if (!meta.dataEmissao) {
            const mEmissao = texto.match(/Emiss[aã]o\s*:\s*(\d{2}\/\d{2}\/\d{4})/i) ||
                texto.match(/Dt\.?\s*Emiss[aã]o\s*:\s*(\d{2}\/\d{2}\/\d{4})/i);
            if (mEmissao) meta.dataEmissao = mEmissao[1];
        }

        if (!meta.competencia) {
            const mRef = texto.match(/(?:Per[ií]odo|Compet[eê]ncia|Dt\.?\s*Ref\.?|M[eê]s\/Ano)\s*:\s*([0-9]{2}\/[0-9]{4}|[0-9]{2}\/[0-9]{2}\/[0-9]{4})/i);
            if (mRef) meta.competencia = mRef[1];
        }

        if (!meta.empresa) {
            const mEmp = texto.match(/Empresa\s*:\s*(.+?)(?:\s{2,}|Filial|CNPJ|$)/i);
            if (mEmp && !/total/i.test(mEmp[1])) {
                meta.empresa = mEmp[1].trim();
            }
        }
    }

    function extrairCabecalhoColaborador(linha) {
        const texto = String(linha || '').trim();
        const match = texto.match(/Filial\s+(\S+)\s+Nome\s+(.+?)\s+Matr[ií]cula\s+(\S+)/i);
        if (!match) return null;

        return {
            filial: match[1].trim(),
            nome: match[2].trim(),
            matricula: match[3].trim()
        };
    }

    function extrairCentroCustoLinha(linha) {
        const texto = String(linha || '').trim();
        const match = texto.match(/Centro\s+(?:de\s+)?Custo\s+(\S+)\s+Descri[cç][aã]o\s+(.+?)(?:\s+Fun[cç][aã]o|\s+Sal[aá]rio|\s+Admiss[aã]o|$)/i);
        if (!match) return null;

        return {
            codigo: match[1].trim(),
            descricao: match[2].trim()
        };
    }

    /**
     * Extrai rubrica de uma string já isolada da coluna DESCONTOS de um colaborador.
     * Ex.: "868 ECONSIGNADO 0,00 542,10", "868 ECONSIGNADO: 0,00 542,10" ou "869 ECONSIGNADO II 450,00"
     */
    function extrairRubricaColaboradorDaColuna(textoColuna) {
        const texto = String(textoColuna || '').trim();
        if (!texto) return null;

        const match = texto.match(/^(\d{2,4})\s+([A-ZÀ-Ú].+?):?\s+(?:\d+(?:[.,]\d+)?\s+(?:\d{2,4}:\s*)?)?(\d{1,3}(?:\.\d{3})*,\d{2})$/);
        if (!match) return null;

        const codigo = match[1].trim();
        const descricao = match[2].replace(/:+$/, '').trim();
        const valorCentavos = parseParaCentavos(match[3]);

        if (!ehRubricaConsignadoDesconto(descricao) || valorCentavos <= 0) {
            return null;
        }

        return {
            codigo,
            descricao,
            valorCentavos,
            valor: valorCentavos / 100
        };
    }

    /**
     * Fallback quando o texto não veio segmentado por coordenadas X:
     * procura ocorrências de "<COD> <DESCRICAO_CONSIGNADO>[:] [<QTD>] <VALOR>" na linha.
     */
    function extrairRubricasColaboradorTextoLivre(linha) {
        const texto = String(linha || '').trim();
        if (!texto) return [];

        const regex = /(?:^|[\s|])(\d{2,4})\s+([A-ZÀ-Ú][A-ZÀ-Ú0-9./\- ]*CONSIGNAD[A-ZÀ-Ú0-9./\- ]*?):?\s+(?:(\d{1,3}(?:\.\d{3})*,\d{2}|\d+(?:[.,]\d+)?)\s+(?:\d{2,4}:\s*)?)?(\d{1,3}(?:\.\d{3})*,\d{2})/gi;
        const encontrados = [];
        let m;
        while ((m = regex.exec(texto)) !== null) {
            const codigo = m[1].trim();
            const descricao = m[2].replace(/:+$/, '').trim();
            const valorCentavos = parseParaCentavos(m[4]);
            if (ehRubricaConsignadoDesconto(descricao) && valorCentavos > 0) {
                encontrados.push({
                    codigo,
                    descricao,
                    valorCentavos,
                    valor: valorCentavos / 100
                });
            }
        }
        return encontrados;
    }

    /**
     * Extrai rubrica do bloco Total Empresa -> Descontos.
     * Formato Protheus: "868 ECONSIGNADO: 0,00 868: 23.543,08"
     * Também aceita formato simplificado: "868 ECONSIGNADO: 23.543,08"
     */
    function extrairRubricaTotalEmpresa(textoColuna) {
        const texto = String(textoColuna || '').trim();
        if (!texto) return [];

        const encontrados = [];
        const regexDuplo = /(\d{2,4})\s+([A-ZÀ-Ú0-9./\- ]+?):\s*[\d.,]+\s+\d{2,4}:\s*(\d{1,3}(?:\.\d{3})*,\d{2})/gi;
        let m;
        while ((m = regexDuplo.exec(texto)) !== null) {
            const codigo = m[1].trim();
            const descricao = m[2].trim();
            const valorCentavos = parseParaCentavos(m[3]);
            if (ehRubricaConsignadoDesconto(descricao) && valorCentavos > 0) {
                encontrados.push({
                    codigo,
                    descricao,
                    valorCentavos,
                    valor: valorCentavos / 100
                });
            }
        }

        if (encontrados.length > 0) return encontrados;

        const regexSimples = /(\d{2,4})\s+([A-ZÀ-Ú0-9./\- ]+?):\s*(\d{1,3}(?:\.\d{3})*,\d{2})/gi;
        while ((m = regexSimples.exec(texto)) !== null) {
            const codigo = m[1].trim();
            const descricao = m[2].trim();
            const valorCentavos = parseParaCentavos(m[3]);
            if (ehRubricaConsignadoDesconto(descricao) && valorCentavos > 0) {
                encontrados.push({
                    codigo,
                    descricao,
                    valorCentavos,
                    valor: valorCentavos / 100
                });
            }
        }

        return encontrados;
    }

    function detectarLimitesColunas(itensLinha) {
        const linhaTexto = itensLinha.map((i) => i.str).join(' ');
        const norm = normalizarTexto(linhaTexto).replace(/\s+/g, '');

        const ehCabecalhoDetalhe = norm.includes('proventos') && norm.includes('descontos') && norm.includes('bases');
        const ehCabecalhoResumo = norm.includes('proventos') && norm.includes('descontos') && norm.includes('valor');

        if (!ehCabecalhoDetalhe && !ehCabecalhoResumo) {
            return null;
        }

        let xDescontos = null;
        let xBases = null;

        for (let i = 0; i < itensLinha.length; i++) {
            const token = normalizarTexto(itensLinha[i].str).replace(/\s+/g, '');
            const ehBlocoUnico = token.includes('proventos') && token.includes('descontos');
            if (ehBlocoUnico) continue;

            if (xDescontos === null && (token.includes('descontos') || token === 'd')) {
                const janela = itensLinha.slice(i, i + 9).map((it) => normalizarTexto(it.str)).join('');
                if (token.includes('descontos') || janela.startsWith('descontos')) {
                    xDescontos = itensLinha[i].x;
                }
            }
            if (xBases === null && (token.includes('bases') || token === 'b')) {
                const janela = itensLinha.slice(i, i + 5).map((it) => normalizarTexto(it.str)).join('');
                if (token.includes('bases') || janela.startsWith('bases')) {
                    xBases = itensLinha[i].x;
                }
            }
        }

        if (xDescontos === null) return null;
        if (xBases !== null && xBases <= xDescontos + 30) {
            xBases = null;
        }
        return { xDescontos, xBases };
    }

    function agruparItensPorLinhas(items) {
        const gruposY = new Map();
        for (const item of items || []) {
            const texto = String(item.str || '').trim();
            if (!texto) continue;
            const y = Math.round((item.y || 0) / 3) * 3;
            if (!gruposY.has(y)) gruposY.set(y, []);
            gruposY.get(y).push({ x: Number(item.x) || 0, str: texto });
        }

        const ysOrdenados = Array.from(gruposY.keys()).sort((a, b) => b - a);
        return ysOrdenados.map((y) => gruposY.get(y).sort((a, b) => a.x - b.x));
    }

    function consolidarResultado(meta, colaboradoresMap, totalEmpresaRubricasMap, totalColaboradoresAnalisados) {
        const colaboradores = Array.from(colaboradoresMap.values())
            .filter((col) => col.descontos.length > 0)
            .map((col) => ({
                filial: col.filial,
                matricula: col.matricula,
                nome: col.nome,
                centroCustoCodigo: col.centroCustoCodigo || '',
                centroCustoDescricao: col.centroCustoDescricao || '',
                descontos: col.descontos.map((d) => ({
                    codigo: d.codigo,
                    descricao: d.descricao,
                    valorCentavos: d.valorCentavos,
                    valor: d.valorCentavos / 100
                })),
                totalCentavos: col.totalCentavos,
                total: col.totalCentavos / 100
            }));

        const rubricasCalculadasMap = new Map();
        let totalGeralCentavos = 0;

        for (const col of colaboradores) {
            totalGeralCentavos += col.totalCentavos;
            const rubricasVistasNoColab = new Set();

            for (const desc of col.descontos) {
                const key = desc.codigo;
                if (!rubricasCalculadasMap.has(key)) {
                    rubricasCalculadasMap.set(key, {
                        codigo: desc.codigo,
                        descricao: desc.descricao,
                        quantidadeColaboradores: 0,
                        totalCalculadoCentavos: 0
                    });
                }
                const r = rubricasCalculadasMap.get(key);
                r.totalCalculadoCentavos += desc.valorCentavos;
                if (!rubricasVistasNoColab.has(key)) {
                    r.quantidadeColaboradores += 1;
                    rubricasVistasNoColab.add(key);
                }
            }
        }

        const todasChavesRubricas = new Set([
            ...rubricasCalculadasMap.keys(),
            ...totalEmpresaRubricasMap.keys()
        ]);

        const resumoRubricas = Array.from(todasChavesRubricas)
            .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }))
            .map((codigo) => {
                const calc = rubricasCalculadasMap.get(codigo);
                const emp = totalEmpresaRubricasMap.get(codigo);
                const totalCalculadoCentavos = calc ? calc.totalCalculadoCentavos : 0;
                const totalEmpresaPdfCentavos = emp ? emp.valorCentavos : null;
                const diferencaCentavos = totalEmpresaPdfCentavos != null
                    ? totalCalculadoCentavos - totalEmpresaPdfCentavos
                    : null;

                return {
                    codigo,
                    descricao: (calc && calc.descricao) || (emp && emp.descricao) || '',
                    quantidadeColaboradores: calc ? calc.quantidadeColaboradores : 0,
                    totalCalculadoCentavos,
                    totalCalculado: totalCalculadoCentavos / 100,
                    totalEmpresaPdfCentavos,
                    totalEmpresaPdf: totalEmpresaPdfCentavos != null ? totalEmpresaPdfCentavos / 100 : null,
                    diferencaCentavos,
                    diferenca: diferencaCentavos != null ? diferencaCentavos / 100 : null
                };
            });

        const temTotalEmpresa = totalEmpresaRubricasMap.size > 0;
        let totalEmpresaPdfCentavos = null;
        if (temTotalEmpresa) {
            totalEmpresaPdfCentavos = 0;
            for (const item of totalEmpresaRubricasMap.values()) {
                totalEmpresaPdfCentavos += item.valorCentavos;
            }
        }

        const diferencaGeralCentavos = totalEmpresaPdfCentavos != null
            ? totalGeralCentavos - totalEmpresaPdfCentavos
            : null;

        let statusConferencia = 'nao_encontrado';
        if (temTotalEmpresa) {
            statusConferencia = diferencaGeralCentavos === 0 ? 'ok' : 'divergente';
        }

        return {
            meta: {
                empresa: meta.empresa || '',
                filial: meta.filial || '',
                competencia: meta.competencia || '',
                dataEmissao: meta.dataEmissao || '',
                totalColaboradoresAnalisados
            },
            colaboradores,
            resumoRubricas,
            totalGeralCentavos,
            totalGeral: totalGeralCentavos / 100,
            totalEmpresaPdfCentavos,
            totalEmpresaPdf: totalEmpresaPdfCentavos != null ? totalEmpresaPdfCentavos / 100 : null,
            conferenciaTotalEmpresa: {
                encontrado: temTotalEmpresa,
                totalCalculado: totalGeralCentavos / 100,
                totalEmpresaPdf: totalEmpresaPdfCentavos != null ? totalEmpresaPdfCentavos / 100 : null,
                diferencaCentavos: diferencaGeralCentavos,
                diferenca: diferencaGeralCentavos != null ? diferencaGeralCentavos / 100 : null,
                status: statusConferencia
            }
        };
    }

    function criarEstadoParser() {
        return {
            meta: { empresa: '', filial: '', competencia: '', dataEmissao: '' },
            colaboradoresMap: new Map(),
            totalEmpresaRubricasMap: new Map(),
            colaboradorAtual: null,
            emTotalEmpresa: false,
            emBlocoTotalizadores: false,
            totalColaboradoresAnalisados: 0,
            colBounds: null
        };
    }

    function registrarDescontoColaborador(estado, rubrica) {
        if (!estado.colaboradorAtual || !rubrica) return;
        estado.colaboradorAtual.descontos.push(rubrica);
        estado.colaboradorAtual.totalCentavos += rubrica.valorCentavos;
    }

    function registrarRubricaTotalEmpresa(estado, rubrica) {
        if (!rubrica) return;
        const existente = estado.totalEmpresaRubricasMap.get(rubrica.codigo);
        if (existente) {
            existente.valorCentavos += rubrica.valorCentavos;
        } else {
            estado.totalEmpresaRubricasMap.set(rubrica.codigo, {
                codigo: rubrica.codigo,
                descricao: rubrica.descricao,
                valorCentavos: rubrica.valorCentavos
            });
        }
    }

    function processarLinhaEstruturada(estado, itensLinha) {
        const linhaCompleta = itensLinha.map((i) => i.str).join(' ').trim();
        if (!linhaCompleta) return;

        extrairMetadadosLinha(linhaCompleta, estado.meta);

        const novosLimites = detectarLimitesColunas(itensLinha);
        if (novosLimites) {
            estado.colBounds = novosLimites;
            return;
        }

        if (/Total\s+(?:da\s+)?Empresa/i.test(linhaCompleta)) {
            estado.emTotalEmpresa = true;
            estado.emBlocoTotalizadores = true;
            estado.colaboradorAtual = null;
            return;
        }

        if (/Total\s+(?:Centro\s+de\s+Custo|da\s+Filial|Filial)/i.test(linhaCompleta)) {
            estado.emBlocoTotalizadores = true;
            estado.emTotalEmpresa = false;
            estado.colaboradorAtual = null;
            return;
        }

        const cabColab = extrairCabecalhoColaborador(linhaCompleta);
        if (cabColab) {
            estado.emTotalEmpresa = false;
            estado.emBlocoTotalizadores = false;
            estado.totalColaboradoresAnalisados += 1;
            if (!estado.meta.filial) estado.meta.filial = cabColab.filial;

            const chave = `${cabColab.filial}::${cabColab.matricula}`;
            if (!estado.colaboradoresMap.has(chave)) {
                estado.colaboradoresMap.set(chave, {
                    filial: cabColab.filial,
                    matricula: cabColab.matricula,
                    nome: cabColab.nome,
                    centroCustoCodigo: '',
                    centroCustoDescricao: '',
                    descontos: [],
                    totalCentavos: 0
                });
            }
            estado.colaboradorAtual = estado.colaboradoresMap.get(chave);
            return;
        }

        if (estado.colaboradorAtual) {
            const cc = extrairCentroCustoLinha(linhaCompleta);
            if (cc) {
                estado.colaboradorAtual.centroCustoCodigo = cc.codigo;
                estado.colaboradorAtual.centroCustoDescricao = cc.descricao;
                return;
            }

            if (/Totais\s+Funcion[aá]rio/i.test(linhaCompleta)) {
                estado.colaboradorAtual = null;
                return;
            }
        }

        if (estado.emTotalEmpresa) {
            let textoDescontos = linhaCompleta;
            if (estado.colBounds && estado.colBounds.xDescontos != null) {
                const margem = 15;
                const itensDesc = itensLinha.filter((it) =>
                    it.x >= estado.colBounds.xDescontos - margem &&
                    (estado.colBounds.xBases == null || it.x < estado.colBounds.xBases - margem)
                );
                textoDescontos = itensDesc.map((i) => i.str).join(' ').trim();
            }

            const rubricasEmp = extrairRubricaTotalEmpresa(textoDescontos);
            for (const rub of rubricasEmp) {
                registrarRubricaTotalEmpresa(estado, rub);
            }
            return;
        }

        if (estado.colaboradorAtual && !estado.emBlocoTotalizadores) {
            let encontrouNaColuna = false;

            // Padrão nativo GPER106: colunas separadas por "|" (Proventos | Descontos | Bases)
            if (linhaCompleta.includes('|')) {
                const partes = linhaCompleta.split('|');
                if (partes.length >= 3) {
                    const colunaDescontos = partes[1].trim();
                    const rubricaPipe = extrairRubricaColaboradorDaColuna(colunaDescontos);
                    if (rubricaPipe) {
                        registrarDescontoColaborador(estado, rubricaPipe);
                        encontrouNaColuna = true;
                    }
                }
            }

            if (!encontrouNaColuna && estado.colBounds && estado.colBounds.xDescontos != null) {
                const margemEsq = 65;
                const margemDir = 30;
                const itensDesc = itensLinha.filter((it) =>
                    it.x >= estado.colBounds.xDescontos - margemEsq &&
                    (estado.colBounds.xBases == null || it.x < estado.colBounds.xBases - margemDir)
                );
                const textoDescontos = itensDesc.map((i) => i.str).join(' ').trim();
                const rubrica = extrairRubricaColaboradorDaColuna(textoDescontos);
                if (rubrica) {
                    registrarDescontoColaborador(estado, rubrica);
                    encontrouNaColuna = true;
                }
            }
            if (!encontrouNaColuna) {
                const rubricas = extrairRubricasColaboradorTextoLivre(linhaCompleta);
                for (const r of rubricas) {
                    registrarDescontoColaborador(estado, r);
                }
            }
        }
    }

    /**
     * Faz o parse a partir das páginas extraídas pelo pdf.js com coordenadas (x, y).
     * @param {Array<{pageNum: number, items: Array<{x: number, y: number, str: string}>}>} paginas
     */
    function parseFolhaAnaliticaPaginas(paginas) {
        if (!Array.isArray(paginas) || paginas.length === 0) {
            throw new Error('Nenhuma página válida foi encontrada no arquivo PDF.');
        }

        const estado = criarEstadoParser();

        for (const pagina of paginas) {
            const linhas = agruparItensPorLinhas(pagina.items || []);
            for (const itensLinha of linhas) {
                processarLinhaEstruturada(estado, itensLinha);
            }
        }

        if (estado.totalColaboradoresAnalisados === 0 && estado.totalEmpresaRubricasMap.size === 0) {
            throw new Error('O PDF não parece ser uma Folha Analítica do TOTVS Protheus (blocos de colaboradores e Total Empresa não identificados).');
        }

        return consolidarResultado(
            estado.meta,
            estado.colaboradoresMap,
            estado.totalEmpresaRubricasMap,
            estado.totalColaboradoresAnalisados
        );
    }

    /**
     * Faz o parse a partir de texto puro (útil para testes unitários e fallback).
     */
    function parseFolhaAnaliticaTexto(texto) {
        const linhas = String(texto || '').split(/\r?\n/);
        const estado = criarEstadoParser();

        for (const linha of linhas) {
            const limpa = linha.trim();
            if (!limpa) continue;
            processarLinhaEstruturada(estado, [{ x: 0, str: limpa }]);
        }

        if (estado.totalColaboradoresAnalisados === 0 && estado.totalEmpresaRubricasMap.size === 0) {
            throw new Error('O texto não contém estrutura reconhecida de Folha Analítica TOTVS Protheus.');
        }

        return consolidarResultado(
            estado.meta,
            estado.colaboradoresMap,
            estado.totalEmpresaRubricasMap,
            estado.totalColaboradoresAnalisados
        );
    }

    return {
        normalizarTexto,
        parseParaCentavos,
        ehRubricaConsignadoDesconto,
        extrairRubricaColaboradorDaColuna,
        extrairRubricaTotalEmpresa,
        parseFolhaAnaliticaPaginas,
        parseFolhaAnaliticaTexto
    };
}));
