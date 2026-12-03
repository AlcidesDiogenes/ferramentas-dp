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
        { key: 'matern', label: 'Matern.', grupo: 'abatimento', aliases: ['matern.', 'matern', 'maternidade'] },
        { key: 'salFam', label: 'Sal.Fam.', grupo: 'abatimento', aliases: ['sal.fam.', 'sal.fam', 'sal fam', 'salfam'] },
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
                totalEncargosBruto: 0,
                totalAbatimentos: 0,
                totalEncargos: 0,
                colunas: COLUNAS_FECHAMENTO
            };
        }

        const totalEncargosBrutoCentavos = COLUNAS_FECHAMENTO
            .filter((col) => col.grupo === 'encargo')
            .reduce((acc, col) => acc + (totaisCentavos[col.key] || 0), 0);

        const totalAbatimentosCentavos = COLUNAS_FECHAMENTO
            .filter((col) => col.grupo === 'abatimento')
            .reduce((acc, col) => acc + (totaisCentavos[col.key] || 0), 0);

        const totalEncargosLiquidoCentavos = totalEncargosBrutoCentavos - totalAbatimentosCentavos;

        return {
            valido: true,
            erro: null,
            metadados,
            centrosCusto,
            totaisGerais: centavosParaReais(totaisCentavos),
            totalEncargosBruto: totalEncargosBrutoCentavos / 100,
            totalAbatimentos: totalAbatimentosCentavos / 100,
            totalEncargos: totalEncargosLiquidoCentavos / 100,
            colunas: COLUNAS_FECHAMENTO
        };
    }

    /**
     * Classifica um código/descrição de débito da DCTFWeb para o cruzamento.
     */
    function classificarDebitoDctfweb(codigo, descricao, grupoAtual) {
        const descNorm = normalizarTexto(descricao);
        const grupoNorm = normalizarTexto(grupoAtual);

        if (codigo.startsWith('0561') || codigo.startsWith('0588') || codigo.startsWith('3562') || grupoNorm.includes('irrf') || descNorm.startsWith('irrf')) {
            return 'irrf';
        }
        if (codigo.startsWith('1082') || codigo.startsWith('1099') || descNorm.includes('segurados') || grupoNorm.includes('segurados')) {
            return 'desInss';
        }
        if (codigo.startsWith('1646') || descNorm.includes('gilrat')) {
            return 'acTrab';
        }
        if (
            grupoNorm.includes('outras entidades') ||
            descNorm.includes('terceiros') ||
            /^(1170|1176|1181|1184|1191|1196|1200|1205|1213|1162)-/.test(codigo)
        ) {
            return 'tercei';
        }
        if (descNorm.includes('contribuintes individuais') || descNorm.includes('autonomo') || descNorm.includes('pro-labore')) {
            return 'autPro20';
        }
        if (codigo.startsWith('1138') || descNorm.includes('patronal') || grupoNorm.includes('patronal')) {
            return 'empresa';
        }
        return 'outros';
    }

    /**
     * Faz o parsing do texto extraído do PDF "Relatório de Débitos - DCTFWeb".
     * @param {string} textoCompleto
     */
    function parseDctfwebTexto(textoCompleto) {
        const texto = String(textoCompleto || '').replace(/\r/g, '\n');
        if (!texto.trim()) {
            return {
                valido: false,
                erro: 'O PDF da DCTFWeb está vazio ou não possui texto selecionável.',
                metadados: { contribuinte: '', cnpj: '', periodoApuracao: '', recibo: '' },
                debitos: [],
                resumo: {
                    desInss: 0,
                    empresa: 0,
                    autPro20: 0,
                    acTrab: 0,
                    tercei: 0,
                    salFam: 0,
                    matern: 0,
                    irrf: 0,
                    totalPrevidenciario: 0
                }
            };
        }

        const metadados = { contribuinte: '', cnpj: '', periodoApuracao: '', recibo: '' };

        const matchCnpj = texto.match(/CNPJ\s+(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})/i);
        if (matchCnpj) metadados.cnpj = matchCnpj[1].trim();

        const matchContrib = texto.match(/Nome do Contribuinte\s+(.+?)\s+CNPJ/i);
        if (matchContrib) metadados.contribuinte = matchContrib[1].trim();

        const matchPa = texto.match(/Per[ií]odo de Apura[cç][aã]o\s+(\d{2}\/\d{4})/i);
        if (matchPa) metadados.periodoApuracao = matchPa[1].trim();

        const matchRecibo = texto.match(/N[uú]mero do Recibo\s+([0-9.\-]+)/i);
        if (matchRecibo) metadados.recibo = matchRecibo[1].trim();

        // Normaliza múltiplos espaços/quebras de linha para facilitar captura de cada código XXXX-XX
        const linhas = texto.split('\n').map((l) => l.trim()).filter(Boolean);
        let grupoAtual = '';
        const blocos = [];
        let blocoAtual = null;

        for (const linha of linhas) {
            const matchGrupo = linha.match(/^Grupo:\s*(.+)$/i);
            if (matchGrupo) {
                grupoAtual = matchGrupo[1].trim();
                if (blocoAtual) {
                    blocos.push(blocoAtual);
                    blocoAtual = null;
                }
                continue;
            }

            if (/^\d{4}-\d{2}\b/.test(linha)) {
                if (blocoAtual) blocos.push(blocoAtual);
                blocoAtual = { grupo: grupoAtual, texto: linha };
            } else if (blocoAtual) {
                // Evita incorporar cabeçalhos de página repetidos dentro de um bloco
                if (/^(MINIST[EÉ]RIO|SECRETARIA|RELAT[ÓO]RIO|C[óo]digo\s+Descri[cç][aã]o|Nome do Contribuinte)/i.test(linha)) {
                    blocos.push(blocoAtual);
                    blocoAtual = null;
                } else {
                    blocoAtual.texto += ' ' + linha;
                }
            }
        }
        if (blocoAtual) blocos.push(blocoAtual);

        const debitos = [];
        const resumoCentavos = {
            desInss: 0,
            empresa: 0,
            autPro20: 0,
            acTrab: 0,
            tercei: 0,
            salFam: 0,
            matern: 0,
            irrf: 0
        };

        const regexDebito = /^(\d{4}-\d{2})\s+(.+?)\s+(\d{2}\/\d{4})\s+((?:-?[\d.]*,\d{2}\s*){2,10})/;

        for (const bloco of blocos) {
            const match = bloco.texto.replace(/\s+/g, ' ').match(regexDebito);
            if (!match) continue;

            const codigo = match[1];
            const descricao = match[2].trim();
            const paDebito = match[3];
            const numerosStr = match[4].trim().split(/\s+/);
            const numerosCentavos = numerosStr.map((n) => parseParaCentavos(n));

            const valorOriginalCentavos = numerosCentavos[0] || 0;
            const salFamCentavos = numerosCentavos.length >= 10 ? (numerosCentavos[5] || 0) : 0;
            const maternCentavos = numerosCentavos.length >= 10 ? (numerosCentavos[6] || 0) : 0;
            const saldoPagarCentavos = numerosCentavos[numerosCentavos.length - 1] || 0;

            const categoria = classificarDebitoDctfweb(codigo, descricao, bloco.grupo);

            if (resumoCentavos[categoria] !== undefined) {
                resumoCentavos[categoria] += valorOriginalCentavos;
            }
            if (categoria !== 'irrf') {
                resumoCentavos.salFam += salFamCentavos;
                resumoCentavos.matern += maternCentavos;
            }

            debitos.push({
                grupo: bloco.grupo,
                codigo,
                descricao,
                paDebito,
                categoria,
                valorOriginal: valorOriginalCentavos / 100,
                salFam: salFamCentavos / 100,
                matern: maternCentavos / 100,
                saldoPagar: saldoPagarCentavos / 100
            });
        }

        if (debitos.length === 0) {
            return {
                valido: false,
                erro: 'Nenhum débito (código XXXX-XX) foi reconhecido no PDF da DCTFWeb.',
                metadados,
                debitos: [],
                resumo: {
                    desInss: 0,
                    empresa: 0,
                    autPro20: 0,
                    acTrab: 0,
                    tercei: 0,
                    salFam: 0,
                    matern: 0,
                    irrf: 0,
                    totalPrevidenciario: 0
                }
            };
        }

        const totalPrevidenciarioCentavos =
            resumoCentavos.desInss +
            resumoCentavos.empresa +
            resumoCentavos.autPro20 +
            resumoCentavos.acTrab +
            resumoCentavos.tercei;

        return {
            valido: true,
            erro: null,
            metadados,
            debitos,
            resumo: {
                desInss: resumoCentavos.desInss / 100,
                empresa: resumoCentavos.empresa / 100,
                autPro20: resumoCentavos.autPro20 / 100,
                acTrab: resumoCentavos.acTrab / 100,
                tercei: resumoCentavos.tercei / 100,
                salFam: resumoCentavos.salFam / 100,
                matern: resumoCentavos.matern / 100,
                irrf: resumoCentavos.irrf / 100,
                totalPrevidenciario: totalPrevidenciarioCentavos / 100
            }
        };
    }

    /**
     * Faz o parsing do relatório "Dirf Mensal" (CSV/Excel do TOTVS Protheus).
     * @param {Array<Array<any>>} rows
     */
    function parseDirfMensalRows(rows) {
        if (!Array.isArray(rows) || rows.length === 0) {
            return {
                valido: false,
                erro: 'O arquivo de Dirf Mensal está vazio.',
                colaboradores: [],
                totais: {
                    folhaBase: 0, folhaIr: 0, adiantBase: 0, adiantIr: 0,
                    feriasBase: 0, feriasIr: 0, decimoBase: 0, decimoIr: 0,
                    plrBase: 0, plrIr: 0, totBase: 0, totIr: 0
                }
            };
        }

        const colunasDirf = [
            { key: 'folhaBase', aliases: ['folha bs.', 'folha bs', 'folha base'] },
            { key: 'folhaIr', aliases: ['folha ir'] },
            { key: 'adiantBase', aliases: ['adiant.bs.', 'adiant.bs', 'adiant bs'] },
            { key: 'adiantIr', aliases: ['adiant.ir', 'adiant ir'] },
            { key: 'feriasBase', aliases: ['fer.base', 'fer base'] },
            { key: 'feriasIr', aliases: ['fer.ir', 'fer ir'] },
            { key: 'decimoBase', aliases: ['13.sal.bs.', '13.sal.bs', '13 sal bs'] },
            { key: 'decimoIr', aliases: ['13.sal.ir', '13 sal ir'] },
            { key: 'plrBase', aliases: ['plr bs.', 'plr bs'] },
            { key: 'plrIr', aliases: ['plr ir'] },
            { key: 'totBase', aliases: ['tot.base', 'tot base'] },
            { key: 'totIr', aliases: ['tot.ir', 'tot ir'] }
        ];

        let headerIdx = -1;
        let mapa = null;
        let idxFilial = -1;
        let idxCc = -1;
        let idxDesc = -1;
        let idxMatr = -1;
        let idxNome = -1;

        for (let i = 0; i < rows.length; i++) {
            const row = Array.isArray(rows[i]) ? rows[i] : [];
            const cand = {};
            let achadas = 0;

            row.forEach((cel, idx) => {
                const norm = normalizarTexto(cel);
                if (!norm) return;
                if (norm === 'fil.' || norm === 'filial') idxFilial = idx;
                else if (norm === 'c.custo' || norm === 'centro custo') idxCc = idx;
                else if (norm === 'descricao' || norm === 'descrição') idxDesc = idx;
                else if (norm === 'matr.' || norm === 'matricula') idxMatr = idx;
                else if (norm === 'nome') idxNome = idx;

                for (const col of colunasDirf) {
                    if (cand[col.key] === undefined && col.aliases.includes(norm)) {
                        cand[col.key] = idx;
                        achadas++;
                        break;
                    }
                }
            });

            if (cand.totBase !== undefined && cand.totIr !== undefined && achadas >= 4) {
                headerIdx = i;
                mapa = cand;
                break;
            }
        }

        if (headerIdx === -1 || !mapa) {
            return {
                valido: false,
                erro: 'Cabeçalho da Dirf Mensal (Tot.Base, Tot.IR, Folha Bs., etc.) não encontrado.',
                colaboradores: [],
                totais: {
                    folhaBase: 0, folhaIr: 0, adiantBase: 0, adiantIr: 0,
                    feriasBase: 0, feriasIr: 0, decimoBase: 0, decimoIr: 0,
                    plrBase: 0, plrIr: 0, totBase: 0, totIr: 0
                }
            };
        }

        const colaboradores = [];
        const somaColabCentavos = {};
        colunasDirf.forEach((c) => { somaColabCentavos[c.key] = 0; });
        let linhaTotalCentavos = null;

        for (let i = headerIdx + 1; i < rows.length; i++) {
            const row = Array.isArray(rows[i]) ? rows[i] : [];
            if (row.every((c) => String(c == null ? '' : c).trim() === '')) continue;

            const nome = idxNome >= 0 ? String(row[idxNome] == null ? '' : row[idxNome]).trim() : '';
            const matr = idxMatr >= 0 ? String(row[idxMatr] == null ? '' : row[idxMatr]).trim() : '';
            const totBaseVal = parseParaCentavos(row[mapa.totBase]);
            const totIrVal = parseParaCentavos(row[mapa.totIr]);

            const valoresCent = {};
            colunasDirf.forEach((c) => {
                valoresCent[c.key] = mapa[c.key] !== undefined ? parseParaCentavos(row[mapa[c.key]]) : 0;
            });

            // Linha sem matrícula e sem nome no final do arquivo costuma ser a linha de Total Geral
            if (!matr && !nome) {
                if (totBaseVal !== 0 || totIrVal !== 0) {
                    linhaTotalCentavos = valoresCent;
                }
                continue;
            }

            colunasDirf.forEach((c) => {
                somaColabCentavos[c.key] += valoresCent[c.key];
            });

            const valoresReais = {};
            colunasDirf.forEach((c) => { valoresReais[c.key] = valoresCent[c.key] / 100; });

            colaboradores.push({
                filial: idxFilial >= 0 ? String(row[idxFilial] == null ? '' : row[idxFilial]).trim() : '',
                centroCusto: idxCc >= 0 ? String(row[idxCc] == null ? '' : row[idxCc]).trim() : '',
                descricao: idxDesc >= 0 ? String(row[idxDesc] == null ? '' : row[idxDesc]).trim() : '',
                matricula: matr,
                nome,
                valores: valoresReais
            });
        }

        if (colaboradores.length === 0 && !linhaTotalCentavos) {
            return {
                valido: false,
                erro: 'Nenhum lançamento ou total foi encontrado na Dirf Mensal.',
                colaboradores: [],
                totais: {
                    folhaBase: 0, folhaIr: 0, adiantBase: 0, adiantIr: 0,
                    feriasBase: 0, feriasIr: 0, decimoBase: 0, decimoIr: 0,
                    plrBase: 0, plrIr: 0, totBase: 0, totIr: 0
                }
            };
        }

        const baseTotaisCentavos = colaboradores.length > 0 ? somaColabCentavos : linhaTotalCentavos;
        const totaisReais = {};
        colunasDirf.forEach((c) => { totaisReais[c.key] = (baseTotaisCentavos[c.key] || 0) / 100; });

        return {
            valido: true,
            erro: null,
            colaboradores,
            totais: totaisReais
        };
    }

    /**
     * Realiza o cruzamento entre os relatórios disponíveis:
     * - Encargos/GPS (Protheus) × DCTFWeb (Previdenciário)
     * - Dirf Mensal (Protheus) × DCTFWeb (IRRF)
     */
    function cruzarProtheusDctfweb(resProtheus, resDctfweb, resDirf) {
        const temGps = Boolean(resProtheus && resProtheus.valido);
        const temDctf = Boolean(resDctfweb && resDctfweb.valido);
        const temDirf = Boolean(resDirf && resDirf.valido);

        if (!temDctf || (!temGps && !temDirf)) {
            return null;
        }

        const d = resDctfweb.resumo;
        const itens = [];
        let totalProtheusCentavos = 0;
        let totalDctfwebCentavos = 0;
        let divergencias = 0;

        if (temGps) {
            const p = resProtheus.totaisGerais;
            const regrasPrevidenciarias = [
                {
                    key: 'desInss',
                    label: 'Des.INSS × CP Segurados (1082-01)',
                    protheus: p.desInss || 0,
                    dctfweb: d.desInss || 0,
                    sempreExibir: true,
                    compoeTotal: true
                },
                {
                    key: 'empresa',
                    label: 'Empresa × CP Patronal (1138-01)',
                    protheus: p.empresa || 0,
                    dctfweb: d.empresa || 0,
                    sempreExibir: true,
                    compoeTotal: true
                },
                {
                    key: 'autPro20',
                    label: 'Aut/Pro 20% × CP Patronal Indiv.',
                    protheus: p.autPro20 || 0,
                    dctfweb: d.autPro20 || 0,
                    sempreExibir: false,
                    compoeTotal: true
                },
                {
                    key: 'acTrab',
                    label: 'Ac.Trab. × GILRAT Ajustado (1646-01)',
                    protheus: p.acTrab || 0,
                    dctfweb: d.acTrab || 0,
                    sempreExibir: true,
                    compoeTotal: true
                },
                {
                    key: 'tercei',
                    label: 'Tercei. × Outras Entidades (Terceiros)',
                    protheus: p.tercei || 0,
                    dctfweb: d.tercei || 0,
                    sempreExibir: true,
                    compoeTotal: true,
                    sinal: 1
                },
                {
                    key: 'deducoes',
                    label: '(-) Abatimentos (Matern. + Sal.Fam.)',
                    protheus: (p.matern || 0) + (p.salFam || 0),
                    dctfweb: (d.matern || 0) + (d.salFam || 0),
                    sempreExibir: false,
                    compoeTotal: true,
                    sinal: -1
                }
            ];

            for (const r of regrasPrevidenciarias) {
                const pCent = Math.round(r.protheus * 100);
                const dCent = Math.round(r.dctfweb * 100);
                const difCent = dCent - pCent;

                if (!r.sempreExibir && pCent === 0 && dCent === 0) {
                    continue;
                }

                if (r.compoeTotal) {
                    const multiplicador = r.sinal || 1;
                    totalProtheusCentavos += pCent * multiplicador;
                    totalDctfwebCentavos += dCent * multiplicador;
                }

                const status = difCent === 0 ? 'Igual' : 'Divergente';
                if (status === 'Divergente') divergencias++;

                itens.push({
                    key: r.key,
                    label: r.label,
                    protheus: (pCent * (r.sinal || 1)) / 100,
                    dctfweb: (dCent * (r.sinal || 1)) / 100,
                    diferenca: difCent / 100,
                    isAbatimento: r.sinal === -1,
                    status
                });
            }
        }

        if (temDirf) {
            const pCent = Math.round((resDirf.totais.totIr || 0) * 100);
            const dCent = Math.round((d.irrf || 0) * 100);
            const difCent = dCent - pCent;

            totalProtheusCentavos += pCent;
            totalDctfwebCentavos += dCent;

            const status = difCent === 0 ? 'Igual' : 'Divergente';
            if (status === 'Divergente') divergencias++;

            itens.push({
                key: 'irrf',
                label: 'IRRF (Dirf Mensal) × IRRF (DCTFWeb)',
                protheus: pCent / 100,
                dctfweb: dCent / 100,
                diferenca: difCent / 100,
                status
            });
        }

        const diferencaTotalCentavos = totalDctfwebCentavos - totalProtheusCentavos;

        return {
            itens,
            temGps,
            temDirf,
            totalProtheus: totalProtheusCentavos / 100,
            totalDctfweb: totalDctfwebCentavos / 100,
            diferencaTotal: diferencaTotalCentavos / 100,
            statusGeral: divergencias === 0 && diferencaTotalCentavos === 0 ? 'Igual' : 'Divergente',
            qtdDivergencias: divergencias,
            irrfDctfweb: temDirf ? 0 : (d.irrf || 0)
        };
    }

    return {
        COLUNAS_FECHAMENTO,
        parseParaCentavos,
        parseFechamentoRows,
        parseDctfwebTexto,
        parseDirfMensalRows,
        cruzarProtheusDctfweb
    };
}));
