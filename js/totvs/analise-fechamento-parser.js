// js/totvs/analise-fechamento-parser.js
/**
 * Parser puro para o relatório de GPS / Encargos por Centro de Custo do TOTVS Protheus.
 * Extrai metadados, totais por Centro de Custo e consolida o Total Geral das 12 colunas
 * usando aritmética em centavos inteiros para evitar imprecisões de ponto flutuante.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.TotvsFechamentoParser = factory();
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const COLUNAS_FECHAMENTO = [
        { key: 'salCAte', label: 'Sal.C.Ate', grupo: 'base', aliases: ['sal.c.ate', 'sal c ate', 'salcate'] },
        { key: 'salCAci', label: 'Sal.C.Aci.', grupo: 'base', aliases: ['sal.c.aci.', 'sal.c.aci', 'sal c aci', 'salcaci'] },
        { key: 'autPro', label: 'Aut/Pro', grupo: 'base', aliases: ['aut/pro', 'autpro'] },
        { key: 'autPro20', label: 'Aut/Pro 20%', grupo: 'encargo', aliases: ['aut/pro 20%', 'aut/pro20%', 'autpro 20%'] },
        { key: 'desInss', label: 'Des.INSS', grupo: 'encargo', aliases: ['des.inss', 'des inss', 'desinss'] },
        { key: 'empresa', label: 'Empresa', grupo: 'encargo', aliases: ['empresa'] },
        { key: 'acTrab', label: 'Ac.Trab.', grupo: 'encargo', aliases: ['ac.trab.', 'ac.trab', 'ac trab', 'actrab'] },
        { key: 'tercei', label: 'Tercei.', grupo: 'encargo', aliases: ['tercei.', 'tercei', 'terceiros'] },
        { key: 'matern', label: 'Matern.', grupo: 'encargo', aliases: ['matern.', 'matern', 'maternidade'] },
        { key: 'salFam', label: 'Sal.Fam.', grupo: 'encargo', aliases: ['sal.fam.', 'sal.fam', 'sal fam', 'salfam'] },
        { key: 'devoluc', label: 'Devoluc.', grupo: 'encargo', aliases: ['devoluc.', 'devoluc', 'devolucao'] },
        { key: 'dissid', label: 'Dissid.', grupo: 'encargo', aliases: ['dissid.', 'dissid', 'dissidio'] }
    ];

    function normalizarTexto(valor) {
        return String(valor == null ? '' : valor)
            .trim()
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/\s+/g, ' ');
    }

    /**
     * Converte string ou número para centavos inteiros.
     * Suporta formato brasileiro ("1.234,56") e formato americano ("1234.56").
     */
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

    function criarObjetoCentavosVazio() {
        const obj = {};
        for (const col of COLUNAS_FECHAMENTO) {
            obj[col.key] = 0;
        }
        return obj;
    }

    function centavosParaReais(centavosObj) {
        const obj = {};
        for (const col of COLUNAS_FECHAMENTO) {
            obj[col.key] = (centavosObj[col.key] || 0) / 100;
        }
        return obj;
    }

    function mapearColunasCabecalho(row) {
        if (!Array.isArray(row)) return null;
        const mapa = {};
        let encontradas = 0;

        row.forEach((celula, idx) => {
            const norm = normalizarTexto(celula);
            if (!norm) return;
            for (const col of COLUNAS_FECHAMENTO) {
                if (mapa[col.key] === undefined && col.aliases.includes(norm)) {
                    mapa[col.key] = idx;
                    encontradas++;
                    break;
                }
            }
        });

        return encontradas >= 4 ? mapa : null;
    }

    function linhaTemValoresNumericos(row, mapaColunas) {
        if (!Array.isArray(row) || !mapaColunas) return false;
        return Object.values(mapaColunas).some((idx) => {
            const val = row[idx];
            return val !== undefined && val !== null && String(val).trim() !== '';
        });
    }

    function extrairValoresLinha(row, mapaColunas) {
        const valoresCentavos = criarObjetoCentavosVazio();
        for (const col of COLUNAS_FECHAMENTO) {
            const idx = mapaColunas[col.key];
            if (idx !== undefined) {
                valoresCentavos[col.key] = parseParaCentavos(row[idx]);
            }
        }
        return valoresCentavos;
    }

    /**
     * Analisa uma matriz 2D de células (vinda de SheetJS ou CSV) do relatório TOTVS Protheus.
     * @param {Array<Array<any>>} rows
     */
    function parseFechamentoRows(rows) {
        if (!Array.isArray(rows) || rows.length === 0) {
            return {
                valido: false,
                erro: 'O arquivo está vazio ou não contém linhas legíveis.',
                metadados: { dtRef: '', hora: '', emissao: '', filial: '' },
                centrosCusto: [],
                totaisGerais: centavosParaReais(criarObjetoCentavosVazio()),
                colunas: COLUNAS_FECHAMENTO
            };
        }

        const metadados = { dtRef: '', hora: '', emissao: '', filial: '' };
        const centrosCusto = [];
        const totaisCentavos = criarObjetoCentavosVazio();

        let centroAtual = null;
        let mapaColunasAtual = null;
        let aguardandoCabecalhoCentro = false;
        let aguardandoLinhaCentro = false;
        let aguardandoLinhaTotalCentro = false;
        let aguardandoFilialGeral = false;

        for (let i = 0; i < rows.length; i++) {
            const row = Array.isArray(rows[i]) ? rows[i] : [];
            const primeiraCelula = String(row[0] == null ? '' : row[0]).trim();
            const primeiraNorm = normalizarTexto(primeiraCelula);

            if (!primeiraNorm && !aguardandoLinhaTotalCentro) {
                continue;
            }

            // Metadados do cabeçalho
            if (primeiraNorm.startsWith('dt.ref:')) {
                metadados.dtRef = primeiraCelula.replace(/^dt\.ref:\s*/i, '').trim();
                continue;
            }
            if (primeiraNorm.startsWith('hora:')) {
                metadados.hora = primeiraCelula.replace(/^hora:\s*/i, '').trim();
                continue;
            }
            if (primeiraNorm.startsWith('emissao:')) {
                metadados.emissao = primeiraCelula.replace(/^emiss[aã]o:\s*/i, '').trim();
                continue;
            }

            if (primeiraNorm === 'dados da filial') {
                aguardandoFilialGeral = true;
                continue;
            }
            if (aguardandoFilialGeral) {
                if (primeiraNorm === 'filial') {
                    continue;
                }
                if (primeiraCelula) {
                    metadados.filial = primeiraCelula;
                }
                aguardandoFilialGeral = false;
                continue;
            }

            // Início de bloco de Centro de Custo
            if (primeiraNorm === 'dados do centro de custo') {
                aguardandoCabecalhoCentro = true;
                aguardandoLinhaCentro = false;
                aguardandoLinhaTotalCentro = false;
                centroAtual = { filial: metadados.filial || '', codigo: '', descricao: '' };
                continue;
            }

            if (aguardandoCabecalhoCentro) {
                if (primeiraNorm === 'filial' || row.some(c => normalizarTexto(c) === 'centro custo')) {
                    aguardandoCabecalhoCentro = false;
                    aguardandoLinhaCentro = true;
                    continue;
                }
            }

            if (aguardandoLinhaCentro) {
                centroAtual = {
                    filial: String(row[0] == null ? '' : row[0]).trim(),
                    codigo: String(row[1] == null ? '' : row[1]).trim(),
                    descricao: String(row[2] == null ? '' : row[2]).trim()
                };
                if (!metadados.filial && centroAtual.filial) {
                    metadados.filial = centroAtual.filial;
                }
                aguardandoLinhaCentro = false;
                continue;
            }

            // Cabeçalho das colunas de encargos
            const mapaDetectado = mapearColunasCabecalho(row);
            if (mapaDetectado) {
                mapaColunasAtual = mapaDetectado;
                continue;
            }

            // Linha marcadora de total do centro de custo
            if (primeiraNorm === 'total dos encargos do centro de custo') {
                if (mapaColunasAtual && linhaTemValoresNumericos(row, mapaColunasAtual)) {
                    const valores = extrairValoresLinha(row, mapaColunasAtual);
                    for (const col of COLUNAS_FECHAMENTO) {
                        totaisCentavos[col.key] += valores[col.key];
                    }
                    centrosCusto.push({
                        filial: centroAtual ? centroAtual.filial : (metadados.filial || ''),
                        codigo: centroAtual ? centroAtual.codigo : '-',
                        descricao: centroAtual ? centroAtual.descricao : 'Sem descrição',
                        valores: centavosParaReais(valores)
                    });
                    aguardandoLinhaTotalCentro = false;
                } else {
                    aguardandoLinhaTotalCentro = true;
                }
                continue;
            }

            if (aguardandoLinhaTotalCentro && mapaColunasAtual) {
                if (linhaTemValoresNumericos(row, mapaColunasAtual)) {
                    const valores = extrairValoresLinha(row, mapaColunasAtual);
                    for (const col of COLUNAS_FECHAMENTO) {
                        totaisCentavos[col.key] += valores[col.key];
                    }
                    centrosCusto.push({
                        filial: centroAtual ? centroAtual.filial : (metadados.filial || ''),
                        codigo: centroAtual ? centroAtual.codigo : '-',
                        descricao: centroAtual ? centroAtual.descricao : 'Sem descrição',
                        valores: centavosParaReais(valores)
                    });
                    aguardandoLinhaTotalCentro = false;
                }
                continue;
            }
        }

        if (centrosCusto.length === 0) {
            return {
                valido: false,
                erro: 'Nenhum bloco "Total dos Encargos do Centro de Custo" com as colunas esperadas (Sal.C.Ate, Empresa, Des.INSS, etc.) foi encontrado no arquivo.',
                metadados,
                centrosCusto: [],
                totaisGerais: centavosParaReais(totaisCentavos),
                totalEncargos: 0,
                colunas: COLUNAS_FECHAMENTO
            };
        }

        const totalEncargosCentavos = COLUNAS_FECHAMENTO
            .filter((col) => col.grupo === 'encargo')
            .reduce((acc, col) => acc + (totaisCentavos[col.key] || 0), 0);

        return {
            valido: true,
            erro: null,
            metadados,
            centrosCusto,
            totaisGerais: centavosParaReais(totaisCentavos),
            totalEncargos: totalEncargosCentavos / 100,
            colunas: COLUNAS_FECHAMENTO
        };
    }

    return {
        COLUNAS_FECHAMENTO,
        parseParaCentavos,
        parseFechamentoRows
    };
}));
