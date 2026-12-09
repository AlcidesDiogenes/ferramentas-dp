// js/totvs/analise-fgts-parser.js
/**
 * Parsers puros (sem dependência de DOM) para:
 * 1. FGTS Digital - Detalhe da Guia a Ser Emitida (FGTS)
 * 2. FGTS Digital - Detalhe da Guia a Ser Emitida (Consignado)
 * 3. Relatório Conferência de FGTS (RE do FGTS / Folha)
 * e motor de cruzamento automático entre Folha Analítica, FGTS Digital e RE do FGTS.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.TotvsFgtsParser = factory();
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

    function normalizarCpf(cpf) {
        const digitos = String(cpf || '').replace(/\D/g, '');
        return digitos.length === 11 ? digitos : '';
    }

    function formatarCpf(digitos) {
        const d = normalizarCpf(digitos);
        if (!d) return '';
        return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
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

    function centavosParaReais(centavos) {
        return Math.round(centavos || 0) / 100;
    }

    function agruparItensPorLinha(items, toleranciaY = 2.8) {
        if (!Array.isArray(items) || items.length === 0) return [];
        const ordenados = [...items]
            .filter((it) => it && String(it.str || '').trim() !== '')
            .sort((a, b) => {
                const dy = (b.y || 0) - (a.y || 0);
                if (Math.abs(dy) > toleranciaY) return dy;
                return (a.x || 0) - (b.x || 0);
            });

        const linhas = [];
        for (const item of ordenados) {
            const ultima = linhas[linhas.length - 1];
            if (!ultima || Math.abs((ultima.y || 0) - (item.y || 0)) > toleranciaY) {
                linhas.push({ y: item.y || 0, items: [item] });
            } else {
                ultima.items.push(item);
            }
        }

        return linhas.map((linha) => {
            linha.items.sort((a, b) => (a.x || 0) - (b.x || 0));
            return linha.items.map((it) => String(it.str || '').trim()).join(' ').replace(/\s+/g, ' ').trim();
        }).filter(Boolean);
    }

    function extrairLinhasDePaginasOuTexto(paginasOuTexto) {
        if (typeof paginasOuTexto === 'string') {
            return paginasOuTexto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        }
        if (!Array.isArray(paginasOuTexto)) return [];

        const linhas = [];
        for (const pag of paginasOuTexto) {
            if (pag && Array.isArray(pag.items)) {
                linhas.push(...agruparItensPorLinha(pag.items));
            } else if (typeof pag === 'string') {
                linhas.push(...pag.split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
            }
        }
        return linhas;
    }

    /**
     * Detecta automaticamente qual dos 4 tipos de relatório foi enviado.
     * @returns {'folha_analitica'|'fgts_digital_consignado'|'fgts_digital_fgts'|'re_fgts'|'desconhecido'}
     */
    function detectarTipoRelatorio(paginasOuTexto) {
        const linhas = extrairLinhasDePaginasOuTexto(paginasOuTexto);
        const amostra = normalizarTexto(linhas.slice(0, 120).join(' '));

        if (amostra.includes('detalhe da guia a ser emitida')) {
            if (amostra.includes('qtd. trabalhadores consignado') || amostra.includes('valor consignado na guia')) {
                return 'fgts_digital_consignado';
            }
            if (amostra.includes('qtd. trabalhadores fgts') || amostra.includes('valor fgts na guia')) {
                return 'fgts_digital_fgts';
            }
        }

        if (amostra.includes('relatorio conferencia de fgts') || amostra.includes('matricula esocial') && amostra.includes('dt. deslig.')) {
            return 're_fgts';
        }

        if (
            amostra.includes('folha analitica') ||
            amostra.includes('gper106') ||
            (amostra.includes('proventos') && amostra.includes('descontos') && amostra.includes('totais funcionario'))
        ) {
            return 'folha_analitica';
        }

        return 'desconhecido';
    }

    function extrairCabecalhoFgtsDigital(linhas, meta) {
        for (const linha of linhas.slice(0, 25)) {
            const mEmp = linha.match(/Empregador:\s*([0-9./-]+)/i);
            if (mEmp && !meta.empregador) meta.empregador = mEmp[1].trim();

            const mNome = linha.match(/Nome\s+Empregador:\s*(.+?)(?:\s+Qtd\.|\s+Origem:|$)/i);
            if (mNome && !meta.nomeEmpregador) meta.nomeEmpregador = mNome[1].trim();

            const mVenc = linha.match(/Vencimento\s+da\s+Guia:\s*(\d{2}\/\d{2}\/\d{4})/i);
            if (mVenc && !meta.vencimento) meta.vencimento = mVenc[1].trim();

            const mTotalGuia = linha.match(/Total\s+da\s+Guia\s*\(FGTS\s*\+\s*Consignado\)\s*:\s*([0-9.,]+)/i);
            if (mTotalGuia) meta.totalGuiaCentavos = parseParaCentavos(mTotalGuia[1]);

            const mQtdFgts = linha.match(/Qtd\.\s*Trabalhadores\s*FGTS:\s*(\d+)/i);
            if (mQtdFgts) meta.qtdTrabalhadoresDeclarada = Number(mQtdFgts[1]);

            const mQtdConsig = linha.match(/Qtd\.\s*Trabalhadores\s*Consignado:\s*(\d+)/i);
            if (mQtdConsig) meta.qtdTrabalhadoresDeclarada = Number(mQtdConsig[1]);

            const mEmitido = linha.match(/Relat[oó]rio\s+Emitido\s+em:\s*([0-9/:\s]+(?:\([^)]+\))?)/i);
            if (mEmitido && !meta.emitidoEm) meta.emitidoEm = mEmitido[1].trim();
        }
    }

    /**
     * Parser para FGTS Digital — Consignado ("Detalhe da Guia a Ser Emitida").
     */
    function parseFgtsDigitalConsignado(paginasOuTexto) {
        const linhas = extrairLinhasDePaginasOuTexto(paginasOuTexto);
        const meta = {
            tipo: 'fgts_digital_consignado',
            empregador: '',
            nomeEmpregador: '',
            vencimento: '',
            emitidoEm: '',
            competencia: '',
            qtdTrabalhadoresDeclarada: 0,
            totalGuiaCentavos: 0,
            totalConsignadoDeclaradoCentavos: 0
        };

        extrairCabecalhoFgtsDigital(linhas, meta);

        const contratos = [];
        const porTrabalhador = new Map();

        // Linha: Comp(11/2026) Venc(18/12/2026) Nome Matricula CPF Contrato InstFinanc Recibo Valor
        const regexLinha = /^(\d{2}\/\d{4})\s+(\d{2}\/\d{2}\/\d{4})\s+(.+?)\s+(\S+)\s+(\d{3}\.\d{3}\.\d{3}-\d{2})\s+(\S+)\s+(\d+)\s+(\S+)\s+([0-9.,]+)$/;

        for (const linha of linhas) {
            const mTotal = linha.match(/^Total\s+Consignado\s+([0-9.,]+)$/i);
            if (mTotal) {
                meta.totalConsignadoDeclaradoCentavos = parseParaCentavos(mTotal[1]);
                continue;
            }

            const m = linha.match(regexLinha);
            if (!m) continue;

            const competencia = m[1];
            const vencimento = m[2];
            const nome = m[3].trim();
            const matricula = m[4].trim();
            const cpf = m[5].trim();
            const cpfLimpo = normalizarCpf(cpf);
            const numeroContrato = m[6].trim();
            const instituicaoFinanceira = m[7].trim();
            const reciboEsocial = m[8].trim();
            const valorCentavos = parseParaCentavos(m[9]);

            if (!meta.competencia) meta.competencia = competencia;

            const itemContrato = {
                competencia,
                vencimento,
                nome,
                matricula,
                cpf,
                cpfLimpo,
                numeroContrato,
                instituicaoFinanceira,
                reciboEsocial,
                valorCentavos,
                valor: centavosParaReais(valorCentavos)
            };
            contratos.push(itemContrato);

            const chave = cpfLimpo || `${normalizarTexto(nome)}::${matricula}`;
            if (!porTrabalhador.has(chave)) {
                porTrabalhador.set(chave, {
                    nome,
                    matricula,
                    cpf,
                    cpfLimpo,
                    qtdContratos: 0,
                    contratos: [],
                    totalCentavos: 0,
                    total: 0
                });
            }
            const trab = porTrabalhador.get(chave);
            trab.qtdContratos += 1;
            trab.contratos.push(itemContrato);
            trab.totalCentavos += valorCentavos;
            trab.total = centavosParaReais(trab.totalCentavos);
        }

        const trabalhadores = Array.from(porTrabalhador.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        const totalCalculadoCentavos = trabalhadores.reduce((acc, t) => acc + t.totalCentavos, 0);
        const totalConsignadoCentavos = meta.totalConsignadoDeclaradoCentavos || totalCalculadoCentavos;

        return {
            meta: {
                ...meta,
                qtdTrabalhadoresCalculada: trabalhadores.length,
                qtdContratos: contratos.length,
                totalGuia: centavosParaReais(meta.totalGuiaCentavos)
            },
            trabalhadores,
            contratos,
            totalCentavos: totalConsignadoCentavos,
            total: centavosParaReais(totalConsignadoCentavos),
            totalCalculadoCentavos,
            totalCalculado: centavosParaReais(totalCalculadoCentavos)
        };
    }

    /**
     * Parser para FGTS Digital — FGTS ("Detalhe da Guia a Ser Emitida").
     */
    function parseFgtsDigitalFgts(paginasOuTexto) {
        const linhas = extrairLinhasDePaginasOuTexto(paginasOuTexto);
        const meta = {
            tipo: 'fgts_digital_fgts',
            empregador: '',
            nomeEmpregador: '',
            vencimento: '',
            emitidoEm: '',
            competencia: '',
            qtdTrabalhadoresDeclarada: 0,
            totalGuiaCentavos: 0,
            totalFgtsDeclaradoCentavos: 0,
            totalBaseDeclaradaCentavos: 0
        };

        extrairCabecalhoFgtsDigital(linhas, meta);

        let estabelecimentoAtual = '';
        let emRelacaoEstabelecimentos = false;
        const trabalhadores = [];
        const estabelecimentosMap = new Map();

        // Linha de trabalhador no FGTS Digital:
        // 11/2026 [ref opcional] NOME MATRICULA CPF CATEGORIA VENCIMENTO TIPO_DEP BASE FGTS JUROS ATUALIZ MULTA TOTAL
        const regexTrabalhador = /^(\d{2}\/\d{4})\s+(?:(\d{2}\/\d{4})\s+)?(.+?)\s+(\S+)\s+(\d{3}\.\d{3}\.\d{3}-\d{2})\s+(\d{3})\s+(\d{2}\/\d{2}\/\d{4})\s+(.+?)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)$/;

        for (const linha of linhas) {
            if (/^Rela[cç][aã]o\s+de\s+Estabelecimentos/i.test(linha)) {
                emRelacaoEstabelecimentos = true;
                continue;
            }
            if (/^Rela[cç][aã]o\s+de\s+Tipos\s+de\s+Valor/i.test(linha) || /^Rela[cç][aã]o\s+de\s+Tomadores/i.test(linha)) {
                emRelacaoEstabelecimentos = false;
                continue;
            }

            const mEstab = linha.match(/^Estabelecimento:\s*([0-9./-]+)/i);
            if (mEstab) {
                estabelecimentoAtual = mEstab[1].trim();
                continue;
            }

            const mTotalEstab = linha.match(/^Total\s+do\s+Estabelecimento\s+([0-9./-]+)\s+([0-9.,]+)\s+([0-9.,]+)/i);
            if (mTotalEstab) {
                const cnpj = mTotalEstab[1].trim();
                const baseCentavos = parseParaCentavos(mTotalEstab[2]);
                const fgtsCentavos = parseParaCentavos(mTotalEstab[3]);
                const existente = estabelecimentosMap.get(cnpj) || { estabelecimento: cnpj, qtdTrabalhadores: 0 };
                estabelecimentosMap.set(cnpj, {
                    ...existente,
                    estabelecimento: cnpj,
                    baseCentavos,
                    base: centavosParaReais(baseCentavos),
                    fgtsCentavos,
                    fgts: centavosParaReais(fgtsCentavos)
                });
                continue;
            }

            if (emRelacaoEstabelecimentos) {
                const mRelEstab = linha.match(/^(\d{2}\/\d{4})\s+([0-9./-]+)\s+(\d+)\s+([0-9.,]+)\s+([0-9.,]+)/);
                if (mRelEstab) {
                    const cnpj = mRelEstab[2].trim();
                    const qtd = Number(mRelEstab[3]);
                    const baseCentavos = parseParaCentavos(mRelEstab[4]);
                    const fgtsCentavos = parseParaCentavos(mRelEstab[5]);
                    estabelecimentosMap.set(cnpj, {
                        estabelecimento: cnpj,
                        qtdTrabalhadores: qtd,
                        baseCentavos,
                        base: centavosParaReais(baseCentavos),
                        fgtsCentavos,
                        fgts: centavosParaReais(fgtsCentavos)
                    });
                    continue;
                }
            }

            const mTotalFgts = linha.match(/^Total\s+FGTS\s+([0-9.,]+)\s+([0-9.,]+)/i);
            if (mTotalFgts) {
                meta.totalBaseDeclaradaCentavos = parseParaCentavos(mTotalFgts[1]);
                meta.totalFgtsDeclaradoCentavos = parseParaCentavos(mTotalFgts[2]);
                continue;
            }

            const mTrab = linha.match(regexTrabalhador);
            if (mTrab) {
                const competencia = mTrab[1];
                const nome = mTrab[3].trim();
                const matricula = mTrab[4].trim();
                const cpf = mTrab[5].trim();
                const cpfLimpo = normalizarCpf(cpf);
                const categoria = mTrab[6].trim();
                const vencimento = mTrab[7].trim();
                const tipoDeposito = mTrab[8].trim();
                const baseCentavos = parseParaCentavos(mTrab[9]);
                const fgtsCentavos = parseParaCentavos(mTrab[10]);

                if (!meta.competencia) meta.competencia = competencia;

                trabalhadores.push({
                    estabelecimento: estabelecimentoAtual,
                    competencia,
                    nome,
                    matricula,
                    cpf,
                    cpfLimpo,
                    categoria,
                    vencimento,
                    tipoDeposito,
                    baseCentavos,
                    base: centavosParaReais(baseCentavos),
                    fgtsCentavos,
                    fgts: centavosParaReais(fgtsCentavos)
                });
            }
        }

        // Preenche qtdTrabalhadores nos estabelecimentos caso não tenha vindo da tabela resumo
        for (const t of trabalhadores) {
            if (!t.estabelecimento) continue;
            const est = estabelecimentosMap.get(t.estabelecimento);
            if (est && !est._contadoPorResumo) {
                // Contagem será atualizada abaixo
            }
        }
        const contagemPorEstab = new Map();
        for (const t of trabalhadores) {
            if (!t.estabelecimento) continue;
            contagemPorEstab.set(t.estabelecimento, (contagemPorEstab.get(t.estabelecimento) || 0) + 1);
        }
        for (const [cnpj, est] of estabelecimentosMap.entries()) {
            if (!est.qtdTrabalhadores) {
                est.qtdTrabalhadores = contagemPorEstab.get(cnpj) || 0;
            }
        }

        const estabelecimentos = Array.from(estabelecimentosMap.values());
        const totalBaseCalculadaCentavos = trabalhadores.reduce((acc, t) => acc + t.baseCentavos, 0);
        const totalFgtsCalculadoCentavos = trabalhadores.reduce((acc, t) => acc + t.fgtsCentavos, 0);

        const totalBaseCentavos = meta.totalBaseDeclaradaCentavos || totalBaseCalculadaCentavos;
        const totalFgtsCentavos = meta.totalFgtsDeclaradoCentavos || totalFgtsCalculadoCentavos;
        const consignadoImplicitoCentavos = meta.totalGuiaCentavos > totalFgtsCentavos
            ? meta.totalGuiaCentavos - totalFgtsCentavos
            : 0;

        return {
            meta: {
                ...meta,
                qtdTrabalhadoresCalculada: trabalhadores.length,
                totalGuia: centavosParaReais(meta.totalGuiaCentavos),
                consignadoImplicitoCentavos,
                consignadoImplicito: centavosParaReais(consignadoImplicitoCentavos)
            },
            trabalhadores,
            estabelecimentos,
            totalBaseCentavos,
            totalBase: centavosParaReais(totalBaseCentavos),
            totalFgtsCentavos,
            totalFgts: centavosParaReais(totalFgtsCentavos)
        };
    }

    /**
     * Parser para Relatório Conferência de FGTS (RE do FGTS / Folha).
     * Separa automaticamente trabalhadores desligados (Dt. Deslig. preenchida) e ativos.
     */
    function parseReFgts(paginasOuTexto) {
        const linhas = extrairLinhasDePaginasOuTexto(paginasOuTexto);
        const meta = {
            tipo: 're_fgts',
            grupoEmpresa: '',
            competencia: '',
            dataReferencia: ''
        };

        let filialAtual = '';
        let cnpjAtual = '';
        let esperandoLinhaFilial = false;
        let trabalhadorAtual = null;
        let emTotalizadorGeral = false;
        let emTotalizadorFilial = false;

        const trabalhadores = [];
        const filiaisMap = new Map();
        const totalizadorGeral = { baseCentavos: 0, fgtsCentavos: 0 };

        function garantirFilial(codigo, cnpj) {
            const chave = codigo || cnpj || 'SEM_FILIAL';
            if (!filiaisMap.has(chave)) {
                filiaisMap.set(chave, {
                    filial: codigo,
                    cnpj: cnpj || '',
                    qtdTotal: 0,
                    qtdDesligados: 0,
                    qtdAtivos: 0,
                    baseTotalCentavos: 0,
                    fgtsTotalCentavos: 0,
                    baseDesligadosCentavos: 0,
                    fgtsDesligadosCentavos: 0,
                    baseAtivosCentavos: 0,
                    fgtsAtivosCentavos: 0
                });
            }
            return filiaisMap.get(chave);
        }

        function finalizarTrabalhador() {
            if (!trabalhadorAtual) return;
            if (trabalhadorAtual.totalBaseCentavos === 0 && trabalhadorAtual.itens.length > 0) {
                trabalhadorAtual.totalBaseCentavos = trabalhadorAtual.itens.reduce((acc, i) => acc + i.baseCentavos, 0);
            }
            if (trabalhadorAtual.totalFgtsCentavos === 0 && trabalhadorAtual.itens.length > 0) {
                trabalhadorAtual.totalFgtsCentavos = trabalhadorAtual.itens.reduce((acc, i) => acc + i.fgtsCentavos, 0);
            }
            trabalhadorAtual.totalBase = centavosParaReais(trabalhadorAtual.totalBaseCentavos);
            trabalhadorAtual.totalFgts = centavosParaReais(trabalhadorAtual.totalFgtsCentavos);
            trabalhadores.push(trabalhadorAtual);

            const f = garantirFilial(trabalhadorAtual.filial, trabalhadorAtual.cnpj);
            f.qtdTotal += 1;
            f.baseTotalCentavos += trabalhadorAtual.totalBaseCentavos;
            f.fgtsTotalCentavos += trabalhadorAtual.totalFgtsCentavos;
            if (trabalhadorAtual.desligado) {
                f.qtdDesligados += 1;
                f.baseDesligadosCentavos += trabalhadorAtual.totalBaseCentavos;
                f.fgtsDesligadosCentavos += trabalhadorAtual.totalFgtsCentavos;
            } else {
                f.qtdAtivos += 1;
                f.baseAtivosCentavos += trabalhadorAtual.totalBaseCentavos;
                f.fgtsAtivosCentavos += trabalhadorAtual.totalFgtsCentavos;
            }

            trabalhadorAtual = null;
        }

        const regexTrabalhador = /^(.+?)\s+(\S+)\s+(\d{3}\.\d{3}\.\d{3}-\d{2})\s+(\d{3})\s+(?:(\d{2}\/\d{2}\/\d{4})\s+)?(\d+(?:[.,]\d+)?%)$/;
        const regexRubrica = /^(11|12|15|16)\s*-\s*(.+?)\s+R\$\s*([0-9.,]+)\s+R\$\s*([0-9.,]+)$/i;

        for (const linha of linhas) {
            const mGrupo = linha.match(/Grupo\s+de\s+Empresa:\s*(.+?)\s+Compet[eê]ncia:\s*(\d{2}\/\d{4})/i);
            if (mGrupo) {
                if (!meta.grupoEmpresa) meta.grupoEmpresa = mGrupo[1].trim();
                if (!meta.competencia) meta.competencia = mGrupo[2].trim();
                continue;
            }

            const mDataRef = linha.match(/Data\s+de\s+refer[eê]ncia:\s*([0-9/|\s:]+)/i);
            if (mDataRef && !meta.dataReferencia) {
                meta.dataReferencia = mDataRef[1].trim();
                continue;
            }

            if (/^Filial\s+CNPJ\/CPF\s+Endere[cç]o/i.test(linha)) {
                finalizarTrabalhador();
                emTotalizadorFilial = false;
                emTotalizadorGeral = false;
                esperandoLinhaFilial = true;
                continue;
            }

            if (esperandoLinhaFilial) {
                const mFilial = linha.match(/^([A-Za-z0-9]+)\s+(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})/);
                if (mFilial) {
                    filialAtual = mFilial[1].trim();
                    cnpjAtual = mFilial[2].trim();
                    garantirFilial(filialAtual, cnpjAtual);
                    esperandoLinhaFilial = false;
                    continue;
                }
            }

            if (/^Totalizador\s+da\s+Filial/i.test(linha)) {
                finalizarTrabalhador();
                emTotalizadorFilial = true;
                emTotalizadorGeral = false;
                continue;
            }

            if (/^Totalizador\s+Geral/i.test(linha)) {
                finalizarTrabalhador();
                emTotalizadorGeral = true;
                emTotalizadorFilial = false;
                continue;
            }

            if (emTotalizadorGeral) {
                const mTot = linha.match(/^TOTAL\s+R\$\s*([0-9.,]+)\s+R\$\s*([0-9.,]+)$/i);
                if (mTot) {
                    totalizadorGeral.baseCentavos = parseParaCentavos(mTot[1]);
                    totalizadorGeral.fgtsCentavos = parseParaCentavos(mTot[2]);
                }
                continue;
            }

            if (emTotalizadorFilial) {
                continue;
            }

            const mTrab = linha.match(regexTrabalhador);
            if (mTrab) {
                finalizarTrabalhador();
                const dtDeslig = mTrab[5] ? mTrab[5].trim() : '';
                const cpf = mTrab[3].trim();
                trabalhadorAtual = {
                    filial: filialAtual,
                    cnpj: cnpjAtual,
                    nome: mTrab[1].trim(),
                    matricula: mTrab[2].trim(),
                    cpf,
                    cpfLimpo: normalizarCpf(cpf),
                    categoria: mTrab[4].trim(),
                    dtDeslig,
                    desligado: Boolean(dtDeslig),
                    aliquota: mTrab[6].trim(),
                    itens: [],
                    fgtsMensalCentavos: 0,
                    fgts13Centavos: 0,
                    totalBaseCentavos: 0,
                    totalFgtsCentavos: 0,
                    totalBase: 0,
                    totalFgts: 0
                };
                continue;
            }

            if (trabalhadorAtual) {
                const mRub = linha.match(regexRubrica);
                if (mRub) {
                    const codigo = mRub[1];
                    const descricao = mRub[2].trim();
                    const baseCentavos = parseParaCentavos(mRub[3]);
                    const fgtsCentavos = parseParaCentavos(mRub[4]);

                    trabalhadorAtual.itens.push({
                        codigo,
                        descricao,
                        baseCentavos,
                        base: centavosParaReais(baseCentavos),
                        fgtsCentavos,
                        fgts: centavosParaReais(fgtsCentavos)
                    });

                    if (codigo === '11' || codigo === '15') {
                        trabalhadorAtual.fgtsMensalCentavos += fgtsCentavos;
                    } else if (codigo === '12' || codigo === '16') {
                        trabalhadorAtual.fgts13Centavos += fgtsCentavos;
                    }
                    continue;
                }

                const mTotTrab = linha.match(/^TOTAL\s+R\$\s*([0-9.,]+)\s+R\$\s*([0-9.,]+)$/i);
                if (mTotTrab) {
                    trabalhadorAtual.totalBaseCentavos = parseParaCentavos(mTotTrab[1]);
                    trabalhadorAtual.totalFgtsCentavos = parseParaCentavos(mTotTrab[2]);
                    finalizarTrabalhador();
                }
            }
        }

        finalizarTrabalhador();

        const desligados = trabalhadores.filter((t) => t.desligado);
        const ativos = trabalhadores.filter((t) => !t.desligado);

        const totalBaseCentavos = trabalhadores.reduce((acc, t) => acc + t.totalBaseCentavos, 0);
        const totalFgtsCentavos = trabalhadores.reduce((acc, t) => acc + t.totalFgtsCentavos, 0);
        const desligadosBaseCentavos = desligados.reduce((acc, t) => acc + t.totalBaseCentavos, 0);
        const desligadosFgtsCentavos = desligados.reduce((acc, t) => acc + t.totalFgtsCentavos, 0);
        const semDesligadosBaseCentavos = totalBaseCentavos - desligadosBaseCentavos;
        const semDesligadosFgtsCentavos = totalFgtsCentavos - desligadosFgtsCentavos;

        const filiais = Array.from(filiaisMap.values()).map((f) => ({
            ...f,
            baseTotal: centavosParaReais(f.baseTotalCentavos),
            fgtsTotal: centavosParaReais(f.fgtsTotalCentavos),
            baseDesligados: centavosParaReais(f.baseDesligadosCentavos),
            fgtsDesligados: centavosParaReais(f.fgtsDesligadosCentavos),
            baseAtivos: centavosParaReais(f.baseAtivosCentavos),
            fgtsAtivos: centavosParaReais(f.fgtsAtivosCentavos)
        }));

        return {
            meta: {
                ...meta,
                qtdTotal: trabalhadores.length,
                qtdDesligados: desligados.length,
                qtdAtivos: ativos.length
            },
            trabalhadores,
            desligados,
            ativos,
            filiais,
            totalBaseCentavos,
            totalBase: centavosParaReais(totalBaseCentavos),
            totalFgtsCentavos,
            totalFgts: centavosParaReais(totalFgtsCentavos),
            desligadosBaseCentavos,
            desligadosBase: centavosParaReais(desligadosBaseCentavos),
            desligadosFgtsCentavos,
            desligadosFgts: centavosParaReais(desligadosFgtsCentavos),
            semDesligadosBaseCentavos,
            semDesligadosBase: centavosParaReais(semDesligadosBaseCentavos),
            semDesligadosFgtsCentavos,
            semDesligadosFgts: centavosParaReais(semDesligadosFgtsCentavos),
            totalizadorGeralDeclarado: {
                baseCentavos: totalizadorGeral.baseCentavos,
                base: centavosParaReais(totalizadorGeral.baseCentavos),
                fgtsCentavos: totalizadorGeral.fgtsCentavos,
                fgts: centavosParaReais(totalizadorGeral.fgtsCentavos)
            }
        };
    }

    function nomesCompativeis(nomeA, nomeB) {
        const a = normalizarTexto(nomeA);
        const b = normalizarTexto(nomeB);
        if (!a || !b) return false;
        if (a === b) return true;
        // Nomes no TOTVS ou RE às vezes são truncados em ~30 caracteres
        const menor = a.length <= b.length ? a : b;
        const maior = a.length <= b.length ? b : a;
        if (menor.length >= 18 && maior.startsWith(menor)) return true;

        const tokensA = a.split(' ');
        const tokensB = b.split(' ');
        if (tokensA.length >= 2 && tokensB.length >= 2 && tokensA[0] === tokensB[0] && tokensA[1] === tokensB[1]) {
            const minLen = Math.min(tokensA.length, tokensB.length);
            let iguais = 0;
            for (let i = 0; i < minLen; i++) {
                if (tokensA[i] === tokensB[i] || tokensA[i].startsWith(tokensB[i]) || tokensB[i].startsWith(tokensA[i])) {
                    iguais += 1;
                }
            }
            if (iguais >= minLen) return true;
        }
        return false;
    }

    function matriculasCompativeis(matFolha, matEsocial) {
        const a = String(matFolha || '').trim().toUpperCase();
        const b = String(matEsocial || '').trim().toUpperCase();
        if (!a || !b) return false;
        if (a === b) return true;
        // Matrícula eSocial típica: 01F500224020241018154000 contém 002240
        if (a.length >= 4 && b.includes(a)) return true;
        if (b.length >= 4 && a.includes(b)) return true;
        return false;
    }

    /**
     * Cruza Folha Analítica × FGTS Digital (Consignado) colaborador a colaborador.
     */
    function cruzarConsignadoFolhaVsGuia(folha, fgtsConsignado) {
        if (!folha || !fgtsConsignado) return null;

        const colabsFolha = Array.isArray(folha.colaboradores) ? folha.colaboradores : [];
        const colabsGuia = Array.isArray(fgtsConsignado.trabalhadores) ? fgtsConsignado.trabalhadores : [];

        const usadosGuia = new Set();
        const comparacoes = [];

        for (const cf of colabsFolha) {
            const folhaCentavos = Math.round((cf.total || 0) * 100);
            let idxMatch = -1;

            // 1. Tenta casar por nome + matrícula compatível
            idxMatch = colabsGuia.findIndex((cg, i) =>
                !usadosGuia.has(i) &&
                nomesCompativeis(cf.nome, cg.nome) &&
                matriculasCompativeis(cf.matricula, cg.matricula)
            );

            // 2. Fallback: nome compatível único
            if (idxMatch === -1) {
                const candidatos = [];
                colabsGuia.forEach((cg, i) => {
                    if (!usadosGuia.has(i) && nomesCompativeis(cf.nome, cg.nome)) {
                        candidatos.push(i);
                    }
                });
                if (candidatos.length === 1) {
                    idxMatch = candidatos[0];
                }
            }

            if (idxMatch !== -1) {
                usadosGuia.add(idxMatch);
                const cg = colabsGuia[idxMatch];
                const guiaCentavos = cg.totalCentavos || 0;
                const difCentavos = folhaCentavos - guiaCentavos;
                comparacoes.push({
                    nome: cg.nome || cf.nome,
                    cpf: cg.cpf || '',
                    matriculaFolha: cf.matricula,
                    matriculaGuia: cg.matricula,
                    folhaCentavos,
                    folha: centavosParaReais(folhaCentavos),
                    guiaCentavos,
                    guia: centavosParaReais(guiaCentavos),
                    diferencaCentavos: difCentavos,
                    diferenca: centavosParaReais(difCentavos),
                    status: difCentavos === 0 ? 'ok' : 'divergente'
                });
            } else {
                comparacoes.push({
                    nome: cf.nome,
                    cpf: '',
                    matriculaFolha: cf.matricula,
                    matriculaGuia: '',
                    folhaCentavos,
                    folha: centavosParaReais(folhaCentavos),
                    guiaCentavos: 0,
                    guia: 0,
                    diferencaCentavos: folhaCentavos,
                    diferenca: centavosParaReais(folhaCentavos),
                    status: 'so_folha'
                });
            }
        }

        colabsGuia.forEach((cg, i) => {
            if (usadosGuia.has(i)) return;
            const guiaCentavos = cg.totalCentavos || 0;
            comparacoes.push({
                nome: cg.nome,
                cpf: cg.cpf || '',
                matriculaFolha: '',
                matriculaGuia: cg.matricula,
                folhaCentavos: 0,
                folha: 0,
                guiaCentavos,
                guia: centavosParaReais(guiaCentavos),
                diferencaCentavos: -guiaCentavos,
                diferenca: centavosParaReais(-guiaCentavos),
                status: 'so_guia'
            });
        });

        comparacoes.sort((a, b) => {
            const ordem = { divergente: 0, so_folha: 1, so_guia: 2, ok: 3 };
            const da = ordem[a.status] ?? 9;
            const db = ordem[b.status] ?? 9;
            if (da !== db) return da - db;
            return a.nome.localeCompare(b.nome, 'pt-BR');
        });

        const totalFolhaCentavos = Math.round((folha.totalGeral || 0) * 100);
        const totalGuiaCentavos = fgtsConsignado.totalCentavos || 0;
        const diferencaTotalCentavos = totalFolhaCentavos - totalGuiaCentavos;

        return {
            totalFolhaCentavos,
            totalFolha: centavosParaReais(totalFolhaCentavos),
            totalGuiaCentavos,
            totalGuia: centavosParaReais(totalGuiaCentavos),
            diferencaTotalCentavos,
            diferencaTotal: centavosParaReais(diferencaTotalCentavos),
            status: diferencaTotalCentavos === 0 && comparacoes.every((c) => c.status === 'ok') ? 'ok' : 'divergente',
            qtdOk: comparacoes.filter((c) => c.status === 'ok').length,
            qtdDivergentes: comparacoes.filter((c) => c.status === 'divergente').length,
            qtdSoFolha: comparacoes.filter((c) => c.status === 'so_folha').length,
            qtdSoGuia: comparacoes.filter((c) => c.status === 'so_guia').length,
            comparacoes
        };
    }

    /**
     * Cruza RE do FGTS × FGTS Digital (FGTS) por CPF, separando desligados,
     * apontando faltantes/sobras e conciliando arredondamento por estabelecimento/filial.
     */
    function cruzarReVsFgtsDigital(reFgts, fgtsDigital) {
        if (!reFgts || !fgtsDigital) return null;

        const ativosRe = Array.isArray(reFgts.ativos) ? reFgts.ativos : [];
        const trabGuia = Array.isArray(fgtsDigital.trabalhadores) ? fgtsDigital.trabalhadores : [];

        // Agrupa FGTS Digital por CPF (caso um trabalhador tenha mais de um vínculo/tipo)
        const mapaGuiaPorCpf = new Map();
        for (const t of trabGuia) {
            const chave = t.cpfLimpo || normalizarTexto(t.nome);
            if (!mapaGuiaPorCpf.has(chave)) {
                mapaGuiaPorCpf.set(chave, {
                    ...t,
                    baseCentavos: 0,
                    fgtsCentavos: 0
                });
            }
            const agg = mapaGuiaPorCpf.get(chave);
            agg.baseCentavos += t.baseCentavos || 0;
            agg.fgtsCentavos += t.fgtsCentavos || 0;
            agg.base = centavosParaReais(agg.baseCentavos);
            agg.fgts = centavosParaReais(agg.fgtsCentavos);
        }

        const chavesReAtivos = new Set();
        const faltantesNoFgtsDigital = [];
        const divergentesValor = [];

        for (const r of ativosRe) {
            const chave = r.cpfLimpo || normalizarTexto(r.nome);
            chavesReAtivos.add(chave);
            const g = mapaGuiaPorCpf.get(chave);
            if (!g) {
                faltantesNoFgtsDigital.push({
                    filial: r.filial,
                    cnpj: r.cnpj,
                    nome: r.nome,
                    cpf: r.cpf,
                    matricula: r.matricula,
                    baseCentavos: r.totalBaseCentavos,
                    base: r.totalBase,
                    fgtsCentavos: r.totalFgtsCentavos,
                    fgts: r.totalFgts
                });
            } else if (r.totalBaseCentavos !== g.baseCentavos) {
                divergentesValor.push({
                    filial: r.filial,
                    cnpj: r.cnpj,
                    nome: r.nome,
                    cpf: r.cpf,
                    baseReCentavos: r.totalBaseCentavos,
                    baseRe: r.totalBase,
                    baseGuiaCentavos: g.baseCentavos,
                    baseGuia: g.base,
                    fgtsReCentavos: r.totalFgtsCentavos,
                    fgtsRe: r.totalFgts,
                    fgtsGuiaCentavos: g.fgtsCentavos,
                    fgtsGuia: g.fgts
                });
            }
        }

        const sobrandoNoFgtsDigital = [];
        for (const [chave, g] of mapaGuiaPorCpf.entries()) {
            if (!chavesReAtivos.has(chave)) {
                sobrandoNoFgtsDigital.push({
                    estabelecimento: g.estabelecimento,
                    nome: g.nome,
                    cpf: g.cpf,
                    matricula: g.matricula,
                    baseCentavos: g.baseCentavos,
                    base: g.base,
                    fgtsCentavos: g.fgtsCentavos,
                    fgts: g.fgts
                });
            }
        }

        const faltantesBaseCentavos = faltantesNoFgtsDigital.reduce((acc, f) => acc + f.baseCentavos, 0);
        const faltantesFgtsCentavos = faltantesNoFgtsDigital.reduce((acc, f) => acc + f.fgtsCentavos, 0);
        const sobrandoBaseCentavos = sobrandoNoFgtsDigital.reduce((acc, s) => acc + s.baseCentavos, 0);
        const sobrandoFgtsCentavos = sobrandoNoFgtsDigital.reduce((acc, s) => acc + s.fgtsCentavos, 0);

        const difBaseSemDesligadosCentavos = (reFgts.semDesligadosBaseCentavos || 0) - (fgtsDigital.totalBaseCentavos || 0);
        const difFgtsSemDesligadosCentavos = (reFgts.semDesligadosFgtsCentavos || 0) - (fgtsDigital.totalFgtsCentavos || 0);
        const difArredondamentoCentavos = difFgtsSemDesligadosCentavos - (faltantesFgtsCentavos - sobrandoFgtsCentavos);

        // Conciliação por Filial / Estabelecimento (usando CNPJ como elo)
        const porEstabelecimento = [];
        const estabMap = new Map((fgtsDigital.estabelecimentos || []).map((e) => [e.estabelecimento, e]));
        for (const f of reFgts.filiais || []) {
            const est = estabMap.get(f.cnpj);
            const faltFilial = faltantesNoFgtsDigital.filter((x) => x.cnpj === f.cnpj || x.filial === f.filial);
            const faltBaseFilial = faltFilial.reduce((acc, x) => acc + x.baseCentavos, 0);
            const faltFgtsFilial = faltFilial.reduce((acc, x) => acc + x.fgtsCentavos, 0);

            const baseReAjustadaCentavos = f.baseAtivosCentavos - faltBaseFilial;
            const fgtsReAjustadoCentavos = f.fgtsAtivosCentavos - faltFgtsFilial;
            const fgtsDigitalCentavos = est ? est.fgtsCentavos : 0;
            const baseDigitalCentavos = est ? est.baseCentavos : 0;

            porEstabelecimento.push({
                filial: f.filial,
                cnpj: f.cnpj,
                qtdAtivosRe: f.qtdAtivos,
                qtdDesligadosRe: f.qtdDesligados,
                qtdFaltantes: faltFilial.length,
                baseReAjustada: centavosParaReais(baseReAjustadaCentavos),
                baseDigital: centavosParaReais(baseDigitalCentavos),
                fgtsReAjustado: centavosParaReais(fgtsReAjustadoCentavos),
                fgtsDigital: centavosParaReais(fgtsDigitalCentavos),
                difArredondamentoCentavos: fgtsReAjustadoCentavos - fgtsDigitalCentavos,
                difArredondamento: centavosParaReais(fgtsReAjustadoCentavos - fgtsDigitalCentavos)
            });
        }

        return {
            reTotalBase: reFgts.totalBase,
            reTotalFgts: reFgts.totalFgts,
            desligadosQtd: reFgts.desligados.length,
            desligadosFgts: reFgts.desligadosFgts,
            reSemDesligadosBase: reFgts.semDesligadosBase,
            reSemDesligadosFgts: reFgts.semDesligadosFgts,
            fgtsDigitalBase: fgtsDigital.totalBase,
            fgtsDigitalFgts: fgtsDigital.totalFgts,
            difBaseSemDesligados: centavosParaReais(difBaseSemDesligadosCentavos),
            difFgtsSemDesligados: centavosParaReais(difFgtsSemDesligadosCentavos),
            faltantesBase: centavosParaReais(faltantesBaseCentavos),
            faltantesFgts: centavosParaReais(faltantesFgtsCentavos),
            sobrandoBase: centavosParaReais(sobrandoBaseCentavos),
            sobrandoFgts: centavosParaReais(sobrandoFgtsCentavos),
            difArredondamentoCentavos,
            difArredondamento: centavosParaReais(difArredondamentoCentavos),
            faltantesNoFgtsDigital,
            sobrandoNoFgtsDigital,
            divergentesValor,
            porEstabelecimento
        };
    }

    /**
     * Orquestra todos os cruzamentos disponíveis conforme os relatórios carregados.
     */
    function cruzarRelatoriosConsignadoFgts({ folha = null, fgtsConsignado = null, fgtsDigital = null, reFgts = null } = {}) {
        const consignadoFolhaVsGuia = cruzarConsignadoFolhaVsGuia(folha, fgtsConsignado);
        const reVsFgtsDigital = cruzarReVsFgtsDigital(reFgts, fgtsDigital);

        // Cruzamento parcial caso tenha Folha + FGTS Digital (FGTS) sem o detalhado de Consignado
        let consignadoFolhaVsImplicito = null;
        if (folha && !fgtsConsignado && fgtsDigital && fgtsDigital.meta && fgtsDigital.meta.consignadoImplicitoCentavos > 0) {
            const folhaCentavos = Math.round((folha.totalGeral || 0) * 100);
            const implicitoCentavos = fgtsDigital.meta.consignadoImplicitoCentavos;
            consignadoFolhaVsImplicito = {
                totalFolha: centavosParaReais(folhaCentavos),
                consignadoImplicitoGuia: centavosParaReais(implicitoCentavos),
                diferenca: centavosParaReais(folhaCentavos - implicitoCentavos)
            };
        }

        return {
            consignadoFolhaVsGuia,
            consignadoFolhaVsImplicito,
            reVsFgtsDigital
        };
    }

    return {
        normalizarTexto,
        normalizarCpf,
        formatarCpf,
        parseParaCentavos,
        centavosParaReais,
        agruparItensPorLinha,
        detectarTipoRelatorio,
        parseFgtsDigitalConsignado,
        parseFgtsDigitalFgts,
        parseReFgts,
        cruzarConsignadoFolhaVsGuia,
        cruzarReVsFgtsDigital,
        cruzarRelatoriosConsignadoFgts
    };
}));
