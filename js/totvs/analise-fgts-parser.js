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

    function agruparItensPorLinha(items, toleranciaY = 3.5) {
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
     * Detecta automaticamente qual dos relatórios foi enviado.
     * @returns {'folha_analitica'|'fgts_digital_consignado'|'fgts_digital_fgts'|'gfd_guia_fgts'|'re_fgts'|'desconhecido'}
     */
    function detectarTipoRelatorio(paginasOuTexto) {
        const linhas = extrairLinhasDePaginasOuTexto(paginasOuTexto);
        const amostra = normalizarTexto(linhas.slice(0, 250).join(' '));

        if (
            amostra.includes('gfd - guia do fgts digital') ||
            (amostra.includes('composicao do documento') && amostra.includes('informacoes de recolhimentos do fgts')) ||
            (amostra.includes('valor a recolher') && amostra.includes('informacoes de recolhimentos do consignado'))
        ) {
            return 'gfd_guia_fgts';
        }

        const ehCabecalhoFgtsDigital =
            amostra.includes('detalhe da guia emitida') ||
            amostra.includes('detalhe da guia a ser emitida') ||
            amostra.includes('relacao de trabalhadores') ||
            amostra.includes('total da guia (fgts + consignado)');

        if (
            (ehCabecalhoFgtsDigital && (
                amostra.includes('qtd. trabalhadores consignado') ||
                amostra.includes('valor consignado na guia')
            )) ||
            (amostra.includes('numero do contrato') && amostra.includes('instituicao financeira'))
        ) {
            return 'fgts_digital_consignado';
        }

        if (
            (ehCabecalhoFgtsDigital && (
                amostra.includes('qtd. trabalhadores fgts') ||
                amostra.includes('valor fgts na guia')
            )) ||
            (amostra.includes('relacao de estabelecimentos') && amostra.includes('base remuneracao')) ||
            (amostra.includes('tipo de deposito') && amostra.includes('base remuneracao'))
        ) {
            return 'fgts_digital_fgts';
        }

        if (
            amostra.includes('relatorio conferencia de fgts') ||
            (amostra.includes('matricula esocial') && amostra.includes('dt. deslig.'))
        ) {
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
        const cabecalho = linhas.slice(0, 35);
        for (let i = 0; i < cabecalho.length; i++) {
            const linha = cabecalho[i];
            const proxLinha = cabecalho[i + 1] || '';

            const mEmp = linha.match(/Empregador:\s*([0-9./-]+)/i);
            if (mEmp && !meta.empregador) meta.empregador = mEmp[1].trim();

            const mNome = linha.match(/Nome\s+Empregador:\s*(.+?)(?:\s+Qtd\.|\s+Origem:|$)/i);
            if (mNome && !meta.nomeEmpregador) meta.nomeEmpregador = mNome[1].trim();

            const mGuia = linha.match(/N[uú]mero\s+da\s+Guia:\s*([0-9]{10,}-\d)?/i);
            if (mGuia && !meta.numeroGuia) {
                const num = mGuia[1] || (proxLinha.match(/\b([0-9]{10,}-\d)\b/) || [])[1];
                if (num) meta.numeroGuia = num.trim();
            }
            if (!meta.numeroGuia) {
                const mSolto = linha.match(/\b(\d{16}-\d)\b/);
                if (mSolto) meta.numeroGuia = mSolto[1];
            }

            const mVenc = linha.match(/Vencimento\s+da\s+Guia:\s*(\d{2}\/\d{2}\/\d{4})?/i);
            if (mVenc && !meta.vencimento) {
                const v = mVenc[1] || (proxLinha.match(/\b(\d{2}\/\d{2}\/\d{4})\b/) || [])[1];
                if (v) meta.vencimento = v.trim();
            }

            const mTotalGuia = linha.match(/Total\s+da\s+Guia\s*\(FGTS\s*\+\s*Consignado\)\s*:\s*([0-9.,]+)?/i);
            if (mTotalGuia) {
                const val = mTotalGuia[1] || (proxLinha.match(/([0-9]{1,3}(?:\.[0-9]{3})*,\d{2})/) || [])[1];
                if (val) meta.totalGuiaCentavos = parseParaCentavos(val);
            }

            const mQtdFgts = linha.match(/Qtd\.\s*Trabalhadores\s*FGTS:\s*(\d+)?/i);
            if (mQtdFgts) {
                const qtd = mQtdFgts[1] || (proxLinha.match(/(\d+)\s*$/) || [])[1];
                if (qtd) meta.qtdTrabalhadoresDeclarada = Number(qtd);
            }

            const mQtdConsig = linha.match(/Qtd\.\s*Trabalhadores\s*Consignado:\s*(\d+)?/i);
            if (mQtdConsig) {
                const qtd = mQtdConsig[1] || (proxLinha.match(/(\d+)\s*$/) || [])[1];
                if (qtd) meta.qtdTrabalhadoresDeclarada = Number(qtd);
            }

            const mEmitido = linha.match(/Relat[oó]rio\s+Emitido\s+em:\s*([0-9/:\s]+(?:\([^)]+\))?)/i);
            if (mEmitido && !meta.emitidoEm) meta.emitidoEm = mEmitido[1].trim();
        }
    }

    function extrairFragmentoNome(linha) {
        if (!linha) return '';
        let l = linha.trim();
        if (!l || l.length < 2) return '';
        if (/\d{3}\.\d{3}\.\d{3}-\d{2}/.test(l)) return '';
        if (/^(Estabelecimento|Tomador|Comp\.|Relat|Detalhe|Empregador|Vencimento|Total|Todos os valores|Rela[cç][aã]o)/i.test(l)) return '';

        // Remove prefixo opcional de competência / data de vencimento quando o PDF junta na 1ª linha do nome
        l = l.replace(/^(?:\d{2}\/\d{4}\s+)(?:(?:\d{2}\/\d{4}|\d{2}\/\d{2}\/\d{4})\s+)?/, '').trim();
        if (!l || l.length < 2) return '';
        if (/\d{2}\/\d{2}\/\d{4}|\d{2}\/\d{4}/.test(l)) return '';
        if (/^[A-ZÀ-Ú][A-ZÀ-Ú\s.'-]+$/i.test(l) && !/[0-9]/.test(l)) {
            return l;
        }
        return '';
    }

    function reconstruirNomeQuebrado(linhas, idx, nomeInicial, regexLinha) {
        let nome = (nomeInicial || '').trim();
        if (!nome) {
            const partes = [];
            const fragAnt = idx > 0 ? extrairFragmentoNome(linhas[idx - 1]) : '';
            if (fragAnt) {
                const fragAnt2 = idx > 1 && !regexLinha.test(linhas[idx - 2]) ? extrairFragmentoNome(linhas[idx - 2]) : '';
                if (fragAnt2) partes.push(fragAnt2);
                partes.push(fragAnt);
            }

            const fragProx = idx + 1 < linhas.length ? extrairFragmentoNome(linhas[idx + 1]) : '';
            if (fragProx) {
                const proxEhSemNome = idx + 2 < linhas.length && (() => {
                    const mProx = linhas[idx + 2].match(regexLinha);
                    return Boolean(mProx && !(mProx[3] || '').trim());
                })();
                if (!proxEhSemNome) {
                    partes.push(fragProx);
                }
            }
            return partes.join(' ').trim() || 'TRABALHADOR NÃO IDENTIFICADO';
        }
        const fragProx = idx + 1 < linhas.length ? extrairFragmentoNome(linhas[idx + 1]) : '';
        if (fragProx) {
            const proxEhSemNome = idx + 2 < linhas.length && (() => {
                const mProx = linhas[idx + 2].match(regexLinha);
                return Boolean(mProx && !(mProx[3] || '').trim());
            })();
            if (!proxEhSemNome) {
                nome = `${nome} ${fragProx}`.replace(/\s+/g, ' ').trim();
            }
        }
        return nome;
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
            numeroGuia: '',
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

        // Linha: Comp(11/2026) Venc(18/12/2026) [Nome opcional se quebrou em 2 linhas] Matricula CPF Contrato InstFinanc Recibo Valor
        const regexLinha = /^(\d{2}\/\d{4})\s+(\d{2}\/\d{2}\/\d{4})\s+(?:(.+?)\s+)?(\S+)\s+(\d{3}\.\d{3}\.\d{3}-\d{2})\s+(\S+)\s+(\d+)\s+(\S+)\s+([0-9.,]+)$/;

        for (let idx = 0; idx < linhas.length; idx++) {
            const linha = linhas[idx];
            const mTotal = linha.match(/^Total\s+Consignado\s+([0-9.,]+)$/i);
            if (mTotal) {
                meta.totalConsignadoDeclaradoCentavos = parseParaCentavos(mTotal[1]);
                continue;
            }

            const m = linha.match(regexLinha);
            if (!m) continue;

            const competencia = m[1];
            const vencimento = m[2];
            const nome = reconstruirNomeQuebrado(linhas, idx, m[3], regexLinha);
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
            numeroGuia: '',
            vencimento: '',
            emitidoEm: '',
            competencia: '',
            qtdTrabalhadoresDeclarada: 0,
            totalGuiaCentavos: 0,
            totalFgtsDeclaradoCentavos: 0,
            totalFgtsComEncargosDeclaradoCentavos: 0,
            totalEncargosDeclaradoCentavos: 0,
            totalBaseDeclaradaCentavos: 0
        };

        extrairCabecalhoFgtsDigital(linhas, meta);

        let estabelecimentoAtual = '';
        let secaoAtual = 'trabalhadores';
        const trabalhadores = [];
        const estabelecimentosMap = new Map();
        const tiposValorPorEstab = new Map();
        const categoriasPorEstab = new Map();

        // Linha de trabalhador no FGTS Digital (nome opcional caso quebre em 2 linhas no PDF):
        // 11/2026 [ref opcional] [NOME opcional] MATRICULA CPF CATEGORIA VENCIMENTO TIPO_DEP BASE FGTS JUROS ATUALIZ MULTA TOTAL
        const regexTrabalhador = /^(\d{2}\/\d{4})\s+(?:(\d{2}\/\d{4})\s+)?(?:(.+?)\s+)?(\S+)\s+(\d{3}\.\d{3}\.\d{3}-\d{2})\s+(\d{3})\s+(\d{2}\/\d{2}\/\d{4})\s+(.+?)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)$/;
        const regexTipoValor = /^(\d{2}\/\d{4})\s+(\d+\s*-\s*.+?)\s+(\d+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)$/;
        const regexCategoriaResumo = /^(\d{2}\/\d{4})\s+(\d{3})\s+(\d+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)$/;

        for (let idx = 0; idx < linhas.length; idx++) {
            const linha = linhas[idx];
            if (/^Rela[cç][aã]o\s+de\s+Trabalhadores/i.test(linha)) {
                secaoAtual = 'trabalhadores';
                continue;
            }
            if (/^Rela[cç][aã]o\s+de\s+Categorias/i.test(linha)) {
                secaoAtual = 'categorias';
                continue;
            }
            if (/^Rela[cç][aã]o\s+de\s+Estabelecimentos/i.test(linha)) {
                secaoAtual = 'estabelecimentos';
                continue;
            }
            if (/^Rela[cç][aã]o\s+de\s+Tipos\s+de\s+Valor/i.test(linha)) {
                secaoAtual = 'tipos_valor';
                continue;
            }
            if (/^Rela[cç][aã]o\s+de\s+Tomadores/i.test(linha)) {
                secaoAtual = 'tomadores';
                continue;
            }

            const mEstab = linha.match(/Estabelecimento:\s*([0-9./-]+)/i);
            if (mEstab) {
                estabelecimentoAtual = mEstab[1].trim();
                continue;
            }
            if (/^Estabelecimento:\s*$/i.test(linha)) {
                const prox = linhas[idx + 1] || '';
                const mProxCnpj = prox.match(/^([0-9]{2}\.[0-9]{3}\.[0-9]{3}\/[0-9]{4}-[0-9]{2})/);
                if (mProxCnpj) {
                    estabelecimentoAtual = mProxCnpj[1].trim();
                    continue;
                }
            }

            const mTotalEstab = linha.match(/^Total\s+do\s+Estabelecimento\s+([0-9./-]+)\s+([0-9.,]+)\s+([0-9.,]+)(.*)$/i);
            if (mTotalEstab) {
                const cnpj = mTotalEstab[1].trim();
                const baseCentavos = parseParaCentavos(mTotalEstab[2]);
                const fgtsCentavos = parseParaCentavos(mTotalEstab[3]);
                const extras = (mTotalEstab[4] || '').match(/[0-9]{1,3}(?:\.[0-9]{3})*,\d{2}/g) || [];
                const totalLinhaEstabCentavos = extras.length > 0 ? parseParaCentavos(extras[extras.length - 1]) : fgtsCentavos;
                const existente = estabelecimentosMap.get(cnpj) || { estabelecimento: cnpj, qtdTrabalhadores: 0 };
                estabelecimentosMap.set(cnpj, {
                    ...existente,
                    estabelecimento: cnpj,
                    baseCentavos,
                    base: centavosParaReais(baseCentavos),
                    fgtsCentavos: existente.fgtsCentavos || fgtsCentavos,
                    fgts: centavosParaReais(existente.fgtsCentavos || fgtsCentavos),
                    totalCentavos: existente.totalCentavos || totalLinhaEstabCentavos,
                    total: centavosParaReais(existente.totalCentavos || totalLinhaEstabCentavos)
                });
                continue;
            }

            if (secaoAtual === 'estabelecimentos') {
                const mRelEstabCompleto = linha.match(/^(\d{2}\/\d{4})\s+([0-9./-]+)\s+(\d+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)$/);
                if (mRelEstabCompleto) {
                    const cnpj = mRelEstabCompleto[2].trim();
                    const qtd = Number(mRelEstabCompleto[3]);
                    const baseCentavos = parseParaCentavos(mRelEstabCompleto[4]);
                    const fgtsMensalCentavos = parseParaCentavos(mRelEstabCompleto[5]);
                    const fgtsRescisorioCentavos = parseParaCentavos(mRelEstabCompleto[6]);
                    const indCompensatoriaCentavos = parseParaCentavos(mRelEstabCompleto[7]);
                    const fgtsProcessoCentavos = parseParaCentavos(mRelEstabCompleto[8]);
                    const jurosCentavos = parseParaCentavos(mRelEstabCompleto[9]);
                    const atualizCentavos = parseParaCentavos(mRelEstabCompleto[10]);
                    const multaCentavos = parseParaCentavos(mRelEstabCompleto[11]);
                    const encargosCentavos = jurosCentavos + atualizCentavos + multaCentavos;
                    const totalEstabCentavos = parseParaCentavos(mRelEstabCompleto[12]);
                    const fgtsSemEncargosCentavos = fgtsMensalCentavos + fgtsRescisorioCentavos + indCompensatoriaCentavos + fgtsProcessoCentavos;

                    estabelecimentosMap.set(cnpj, {
                        estabelecimento: cnpj,
                        qtdTrabalhadores: qtd,
                        baseCentavos,
                        base: centavosParaReais(baseCentavos),
                        fgtsMensalCentavos,
                        fgtsMensal: centavosParaReais(fgtsMensalCentavos),
                        fgtsRescisorioCentavos,
                        fgtsRescisorio: centavosParaReais(fgtsRescisorioCentavos),
                        indCompensatoriaCentavos,
                        indCompensatoria: centavosParaReais(indCompensatoriaCentavos),
                        fgtsProcessoCentavos,
                        fgtsProcesso: centavosParaReais(fgtsProcessoCentavos),
                        jurosCentavos,
                        atualizCentavos,
                        multaCentavos,
                        encargosCentavos,
                        encargos: centavosParaReais(encargosCentavos),
                        fgtsCentavos: fgtsSemEncargosCentavos,
                        fgts: centavosParaReais(fgtsSemEncargosCentavos),
                        totalCentavos: totalEstabCentavos,
                        total: centavosParaReais(totalEstabCentavos)
                    });
                    continue;
                }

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
                        fgts: centavosParaReais(fgtsCentavos),
                        totalCentavos: fgtsCentavos,
                        total: centavosParaReais(fgtsCentavos)
                    });
                    continue;
                }
            }

            if (secaoAtual === 'tipos_valor' && estabelecimentoAtual) {
                const mTipoVal = linha.match(regexTipoValor);
                if (mTipoVal) {
                    const codigoMatch = mTipoVal[2].match(/^(\d+)/);
                    const jurosC = parseParaCentavos(mTipoVal[9]);
                    const atualizC = parseParaCentavos(mTipoVal[10]);
                    const multaC = parseParaCentavos(mTipoVal[11]);
                    const itemTipo = {
                        competencia: mTipoVal[1],
                        codigo: codigoMatch ? codigoMatch[1] : '',
                        tipoValor: mTipoVal[2].trim(),
                        qtdTrabalhadores: Number(mTipoVal[3]),
                        baseCentavos: parseParaCentavos(mTipoVal[4]),
                        base: centavosParaReais(parseParaCentavos(mTipoVal[4])),
                        fgtsMensalCentavos: parseParaCentavos(mTipoVal[5]),
                        fgtsMensal: centavosParaReais(parseParaCentavos(mTipoVal[5])),
                        fgtsRescisorioCentavos: parseParaCentavos(mTipoVal[6]),
                        fgtsRescisorio: centavosParaReais(parseParaCentavos(mTipoVal[6])),
                        indCompensatoriaCentavos: parseParaCentavos(mTipoVal[7]),
                        indCompensatoria: centavosParaReais(parseParaCentavos(mTipoVal[7])),
                        fgtsProcessoCentavos: parseParaCentavos(mTipoVal[8]),
                        fgtsProcesso: centavosParaReais(parseParaCentavos(mTipoVal[8])),
                        jurosCentavos: jurosC,
                        atualizCentavos: atualizC,
                        multaCentavos: multaC,
                        encargosCentavos: jurosC + atualizC + multaC,
                        encargos: centavosParaReais(jurosC + atualizC + multaC),
                        totalCentavos: parseParaCentavos(mTipoVal[12]),
                        total: centavosParaReais(parseParaCentavos(mTipoVal[12]))
                    };
                    if (!tiposValorPorEstab.has(estabelecimentoAtual)) {
                        tiposValorPorEstab.set(estabelecimentoAtual, []);
                    }
                    tiposValorPorEstab.get(estabelecimentoAtual).push(itemTipo);
                    continue;
                }
            }

            if (secaoAtual === 'categorias' && estabelecimentoAtual) {
                const mCat = linha.match(regexCategoriaResumo);
                if (mCat) {
                    const jurosC = parseParaCentavos(mCat[9]);
                    const atualizC = parseParaCentavos(mCat[10]);
                    const multaC = parseParaCentavos(mCat[11]);
                    const itemCat = {
                        competencia: mCat[1],
                        categoria: mCat[2],
                        qtdTrabalhadores: Number(mCat[3]),
                        baseCentavos: parseParaCentavos(mCat[4]),
                        base: centavosParaReais(parseParaCentavos(mCat[4])),
                        fgtsMensalCentavos: parseParaCentavos(mCat[5]),
                        fgtsRescisorioCentavos: parseParaCentavos(mCat[6]),
                        indCompensatoriaCentavos: parseParaCentavos(mCat[7]),
                        fgtsProcessoCentavos: parseParaCentavos(mCat[8]),
                        encargosCentavos: jurosC + atualizC + multaC,
                        totalCentavos: parseParaCentavos(mCat[12]),
                        total: centavosParaReais(parseParaCentavos(mCat[12]))
                    };
                    if (!categoriasPorEstab.has(estabelecimentoAtual)) {
                        categoriasPorEstab.set(estabelecimentoAtual, []);
                    }
                    categoriasPorEstab.get(estabelecimentoAtual).push(itemCat);
                    continue;
                }
            }

            const mTotalFgts = linha.match(/^Total\s+FGTS\s+([0-9.,]+)\s+([0-9.,]+)(.*)$/i);
            if (mTotalFgts) {
                meta.totalBaseDeclaradaCentavos = parseParaCentavos(mTotalFgts[1]);
                meta.totalFgtsDeclaradoCentavos = parseParaCentavos(mTotalFgts[2]);
                const valoresExtras = (mTotalFgts[3] || '').match(/[0-9.,]+/g);
                if (valoresExtras && valoresExtras.length > 0) {
                    const totalComEnc = parseParaCentavos(valoresExtras[valoresExtras.length - 1]);
                    if (totalComEnc >= meta.totalFgtsDeclaradoCentavos) {
                        meta.totalFgtsComEncargosDeclaradoCentavos = totalComEnc;
                        meta.totalEncargosDeclaradoCentavos = totalComEnc - meta.totalFgtsDeclaradoCentavos;
                    }
                }
                continue;
            }

            if (secaoAtual !== 'trabalhadores') continue;

            const mTrab = linha.match(regexTrabalhador);
            if (mTrab) {
                const competencia = mTrab[1];
                const nome = reconstruirNomeQuebrado(linhas, idx, mTrab[3], regexTrabalhador);
                const matricula = mTrab[4].trim();
                const cpf = mTrab[5].trim();
                const cpfLimpo = normalizarCpf(cpf);
                const categoria = mTrab[6].trim();
                const vencimento = mTrab[7].trim();
                const tipoDeposito = mTrab[8].trim();
                const baseCentavos = parseParaCentavos(mTrab[9]);
                const fgtsCentavos = parseParaCentavos(mTrab[10]);
                const jurosCentavos = parseParaCentavos(mTrab[11]);
                const atualizCentavos = parseParaCentavos(mTrab[12]);
                const multaCentavos = parseParaCentavos(mTrab[13]);
                const encargosCentavos = jurosCentavos + atualizCentavos + multaCentavos;
                const totalLinhaCentavos = parseParaCentavos(mTrab[14]);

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
                    fgts: centavosParaReais(fgtsCentavos),
                    jurosCentavos,
                    atualizCentavos,
                    multaCentavos,
                    encargosCentavos,
                    encargos: centavosParaReais(encargosCentavos),
                    totalLinhaCentavos,
                    totalLinha: centavosParaReais(totalLinhaCentavos)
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
            est.tiposValor = tiposValorPorEstab.get(cnpj) || [];
            est.categorias = categoriasPorEstab.get(cnpj) || [];
        }

        const estabelecimentos = Array.from(estabelecimentosMap.values());
        const totalBaseCalculadaCentavos = trabalhadores.reduce((acc, t) => acc + t.baseCentavos, 0);
        const totalFgtsCalculadoCentavos = trabalhadores.reduce((acc, t) => acc + t.fgtsCentavos, 0);
        const totalEncargosCalculadoCentavos = trabalhadores.reduce((acc, t) => acc + (t.encargosCentavos || 0), 0);

        const totalBaseCentavos = meta.totalBaseDeclaradaCentavos || totalBaseCalculadaCentavos;
        const totalFgtsCentavos = meta.totalFgtsDeclaradoCentavos || totalFgtsCalculadoCentavos;
        const totalEncargosCentavos = meta.totalFgtsComEncargosDeclaradoCentavos
            ? meta.totalEncargosDeclaradoCentavos
            : totalEncargosCalculadoCentavos;
        const totalFgtsComEncargosCentavos = totalFgtsCentavos + totalEncargosCentavos;

        const consignadoImplicitoCentavos = meta.totalGuiaCentavos > totalFgtsComEncargosCentavos
            ? meta.totalGuiaCentavos - totalFgtsComEncargosCentavos
            : 0;

        return {
            meta: {
                ...meta,
                qtdTrabalhadoresCalculada: trabalhadores.length,
                totalGuia: centavosParaReais(meta.totalGuiaCentavos),
                totalEncargosCentavos,
                totalEncargos: centavosParaReais(totalEncargosCentavos),
                totalFgtsComEncargosCentavos,
                totalFgtsComEncargos: centavosParaReais(totalFgtsComEncargosCentavos),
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
            } else if (r.totalBaseCentavos !== g.baseCentavos || r.totalFgtsCentavos !== g.fgtsCentavos) {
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
        const cnpjsVisitados = new Set();

        for (const f of reFgts.filiais || []) {
            if (f.cnpj) cnpjsVisitados.add(f.cnpj);
            const est = estabMap.get(f.cnpj);
            const faltFilial = faltantesNoFgtsDigital.filter((x) => x.cnpj === f.cnpj || (!x.cnpj && x.filial === f.filial));
            const faltBaseFilial = faltFilial.reduce((acc, x) => acc + x.baseCentavos, 0);
            const faltFgtsFilial = faltFilial.reduce((acc, x) => acc + x.fgtsCentavos, 0);

            const sobraFilial = sobrandoNoFgtsDigital.filter((x) => x.estabelecimento === f.cnpj);
            const sobraFgtsFilial = sobraFilial.reduce((acc, x) => acc + x.fgtsCentavos, 0);

            const baseReAjustadaCentavos = f.baseAtivosCentavos - faltBaseFilial;
            const fgtsReAjustadoCentavos = f.fgtsAtivosCentavos - faltFgtsFilial;
            const fgtsDigitalCentavos = est ? est.fgtsCentavos : 0;
            const baseDigitalCentavos = est ? est.baseCentavos : 0;
            const difEstabCentavos = (fgtsReAjustadoCentavos + sobraFgtsFilial) - fgtsDigitalCentavos;

            porEstabelecimento.push({
                filial: f.filial,
                cnpj: f.cnpj,
                qtdAtivosRe: f.qtdAtivos,
                qtdDesligadosRe: f.qtdDesligados,
                qtdFaltantes: faltFilial.length,
                qtdSobras: sobraFilial.length,
                baseReAjustada: centavosParaReais(baseReAjustadaCentavos),
                baseDigital: centavosParaReais(baseDigitalCentavos),
                fgtsReAjustado: centavosParaReais(fgtsReAjustadoCentavos),
                fgtsDigital: centavosParaReais(fgtsDigitalCentavos),
                difArredondamentoCentavos: difEstabCentavos,
                difArredondamento: centavosParaReais(difEstabCentavos)
            });
        }

        // CNPJs presentes no FGTS Digital sem correspondente nas filiais do RE (ex.: sobras exclusivas)
        for (const [cnpj, est] of estabMap.entries()) {
            if (cnpjsVisitados.has(cnpj)) continue;
            const sobraExclusiva = sobrandoNoFgtsDigital.filter((x) => x.estabelecimento === cnpj);
            const sobraFgtsExclusiva = sobraExclusiva.reduce((acc, x) => acc + x.fgtsCentavos, 0);
            const difEstabCentavos = sobraFgtsExclusiva - (est.fgtsCentavos || 0);

            porEstabelecimento.push({
                filial: 'Só Guia',
                cnpj,
                qtdAtivosRe: 0,
                qtdDesligadosRe: 0,
                qtdFaltantes: 0,
                qtdSobras: sobraExclusiva.length,
                baseReAjustada: 0,
                baseDigital: centavosParaReais(est.baseCentavos || 0),
                fgtsReAjustado: 0,
                fgtsDigital: centavosParaReais(est.fgtsCentavos || 0),
                difArredondamentoCentavos: difEstabCentavos,
                difArredondamento: centavosParaReais(difEstabCentavos)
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

    /**
     * Parser para GFD - Guia do FGTS Digital (documento principal da guia).
     */
    function parseGfdGuiaFgts(paginasOuTexto) {
        const linhas = extrairLinhasDePaginasOuTexto(paginasOuTexto);
        const meta = {
            tipo: 'gfd_guia_fgts',
            empregador: '',
            nomeEmpregador: '',
            numeroGuia: '',
            tag: '',
            vencimento: '',
            competencia: '',
            dataGeracao: '',
            qtdTrabalhadores: 0,
            valorRecolherCentavos: 0
        };

        const fgts = {
            fgtsMensalCentavos: 0,
            fgtsRescisorioCentavos: 0,
            indenizacaoCompensatoriaCentavos: 0,
            encargosFgtsCentavos: 0,
            totalCentavos: 0,
            competencias: []
        };

        const consignado = {
            consignadoCentavos: 0,
            encargosConsignadoCentavos: 0,
            totalCentavos: 0,
            competencias: []
        };

        let secao = '';
        for (let i = 0; i < linhas.length; i++) {
            const linha = linhas[i];
            const prox = linhas[i + 1] || '';

            if (/Informa[cç][oõ]es\s+de\s+recolhimentos\s+do\s+FGTS/i.test(linha)) {
                secao = 'fgts';
                continue;
            }
            if (/Informa[cç][oõ]es\s+de\s+recolhimentos\s+do\s+Consignado/i.test(linha)) {
                secao = 'consignado';
                continue;
            }
            if (/^Observa[cç][oõ]es/i.test(linha)) {
                secao = '';
                continue;
            }

            if (!meta.numeroGuia) {
                const mId = linha.match(/\b(\d{10,}-\d)\b/);
                if (mId) meta.numeroGuia = mId[1];
            }

            if (!meta.empregador && /CPF\/CNPJ\s+do\s+Empregador/i.test(linha)) {
                const mEmpMesma = linha.match(/([0-9]{2}\.[0-9]{3}\.[0-9]{3}(?:\/[0-9]{4}-[0-9]{2})?|[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2})/);
                const mEmpProx = prox.match(/^([0-9]{2}\.[0-9]{3}\.[0-9]{3}(?:\/[0-9]{4}-[0-9]{2})?|[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2})/);
                if (mEmpMesma) meta.empregador = mEmpMesma[1];
                else if (mEmpProx) meta.empregador = mEmpProx[1];
            }
            if (!meta.empregador) {
                const mCnpjSolto = linha.match(/^([0-9]{2}\.[0-9]{3}\.[0-9]{3}(?:\/[0-9]{4}-[0-9]{2})?)\b/);
                if (mCnpjSolto) meta.empregador = mCnpjSolto[1];
            }

            if (!meta.nomeEmpregador && /Nome\/Raz[aã]o\s+Social\s+do\s+Empregador/i.test(linha)) {
                const ehNomeValido = (txt) => {
                    const limpo = String(txt || '').replace(/^[0-9./-]+\s+/, '').trim();
                    if (!limpo || limpo.length < 3) return '';
                    if (/^\d{2}\/\d{2}\/\d{4}$/.test(limpo)) return '';
                    if (/^[0-9.,/:-\s]+$/.test(limpo)) return '';
                    if (/^(N[uú]m\.|Identificador|Tag|Pagar|Valor|[àa]s\s+\d{2}:\d{2})/i.test(limpo)) return '';
                    return limpo;
                };

                const mMesma = linha.match(/Nome\/Raz[aã]o\s+Social\s+do\s+Empregador\s+(.+?)(?:\s+Pagar|\s+Identificador|$)/i);
                const candidatoMesma = mMesma ? ehNomeValido(mMesma[1]) : '';
                if (candidatoMesma) {
                    meta.nomeEmpregador = candidatoMesma;
                } else {
                    for (let j = i + 1; j <= Math.min(i + 4, linhas.length - 1); j++) {
                        const cand = linhas[j]
                            .replace(/^\s*[0-9]{2}\.[0-9]{3}\.[0-9]{3}(?:\/[0-9]{4}-[0-9]{2})?\s+/, '')
                            .replace(/\s+[àa]s\s+\d{2}:\d{2}:\d{2}.*$/i, '')
                            .replace(/\s+\d{2}\/\d{2}\/\d{4}\s*$/, '')
                            .trim();
                        const valido = ehNomeValido(cand);
                        if (valido) {
                            meta.nomeEmpregador = valido;
                            break;
                        }
                    }
                }
            }

            if (!meta.tag) {
                const mTag = linha.match(/\b(\d{8}\s+\d{2}\/\d{4}\s+[A-ZÀ-Ú0-9\s/-]+?)(?:\s+Valor\s+a\s+recolher|$)/i);
                if (mTag) {
                    meta.tag = mTag[1].trim();
                }
            }

            if (!meta.vencimento && /Pagar\s+este\s+documento\s+at[eé]/i.test(linha)) {
                const mV = linha.match(/(\d{2}\/\d{2}\/\d{4})/) || prox.match(/(\d{2}\/\d{2}\/\d{4})/);
                if (mV) meta.vencimento = mV[1];
            }
            if (!meta.vencimento && /^\d{2}\/\d{2}\/\d{4}$/.test(linha)) {
                meta.vencimento = linha;
            }

            if (!meta.valorRecolherCentavos && /Valor\s+a\s+recolher/i.test(linha)) {
                const mVal = linha.match(/([0-9]{1,3}(?:\.[0-9]{3})*,\d{2})/) || prox.match(/([0-9]{1,3}(?:\.[0-9]{3})*,\d{2})/);
                if (mVal) meta.valorRecolherCentavos = parseParaCentavos(mVal[1]);
            }

            const mTotalGuia = linha.match(/^Total\s+da\s+Guia:\s*([0-9.,]+)/i);
            if (mTotalGuia) {
                const v = parseParaCentavos(mTotalGuia[1]);
                if (!meta.valorRecolherCentavos) meta.valorRecolherCentavos = v;
            }

            const mDataGer = linha.match(/Data\s+de\s+gera[cç][aã]o\s+da\s+Guia:\s*([0-9/]+\s+[àa]s\s+[0-9:]+)/i);
            if (mDataGer) meta.dataGeracao = mDataGer[1].trim();

            // Linha de total FGTS na GFD: "Total FGTS: 70.214,85 0,00 0,00 0,00 70.214,85"
            const mTotFgts = linha.match(/^Total\s+FGTS:\s*([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)/i);
            if (mTotFgts) {
                fgts.fgtsMensalCentavos = parseParaCentavos(mTotFgts[1]);
                fgts.fgtsRescisorioCentavos = parseParaCentavos(mTotFgts[2]);
                fgts.indenizacaoCompensatoriaCentavos = parseParaCentavos(mTotFgts[3]);
                fgts.encargosFgtsCentavos = parseParaCentavos(mTotFgts[4]);
                fgts.totalCentavos = parseParaCentavos(mTotFgts[5]);
                continue;
            }

            // Linha de total Consignado na GFD: "Total Consignado: 46.183,24 0,00 46.183,24"
            const mTotConsig = linha.match(/^Total\s+Consignado:\s*([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)/i);
            if (mTotConsig) {
                consignado.consignadoCentavos = parseParaCentavos(mTotConsig[1]);
                consignado.encargosConsignadoCentavos = parseParaCentavos(mTotConsig[2]);
                consignado.totalCentavos = parseParaCentavos(mTotConsig[3]);
                continue;
            }

            // Linha por competência dentro de FGTS: "11/2026 180 70.214,85 0,00 0,00 0,00 70.214,85"
            const mCompFgts = linha.match(/^(\d{2}\/\d{4})\s+(\d+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)$/);
            if (mCompFgts && secao !== 'consignado') {
                const comp = mCompFgts[1];
                const qtd = Number(mCompFgts[2]);
                if (!meta.competencia) meta.competencia = comp;
                if (!meta.qtdTrabalhadores) meta.qtdTrabalhadores = qtd;
                fgts.competencias.push({
                    competencia: comp,
                    qtdTrabalhadores: qtd,
                    fgtsMensalCentavos: parseParaCentavos(mCompFgts[3]),
                    fgtsRescisorioCentavos: parseParaCentavos(mCompFgts[4]),
                    indenizacaoCompensatoriaCentavos: parseParaCentavos(mCompFgts[5]),
                    encargosFgtsCentavos: parseParaCentavos(mCompFgts[6]),
                    totalCentavos: parseParaCentavos(mCompFgts[7])
                });
                continue;
            }

            // Linha por competência dentro de Consignado: "11/2026 46.183,24 0,00 46.183,24"
            const mCompConsig = linha.match(/^(\d{2}\/\d{4})\s+([0-9.,]+)\s+([0-9.,]+)\s+([0-9.,]+)$/);
            if (mCompConsig && secao === 'consignado') {
                if (!meta.competencia) meta.competencia = mCompConsig[1];
                consignado.competencias.push({
                    competencia: mCompConsig[1],
                    consignadoCentavos: parseParaCentavos(mCompConsig[2]),
                    encargosConsignadoCentavos: parseParaCentavos(mCompConsig[3]),
                    totalCentavos: parseParaCentavos(mCompConsig[4])
                });
                continue;
            }
        }

        if (!fgts.totalCentavos && fgts.competencias.length > 0) {
            fgts.fgtsMensalCentavos = fgts.competencias.reduce((a, c) => a + c.fgtsMensalCentavos, 0);
            fgts.fgtsRescisorioCentavos = fgts.competencias.reduce((a, c) => a + c.fgtsRescisorioCentavos, 0);
            fgts.indenizacaoCompensatoriaCentavos = fgts.competencias.reduce((a, c) => a + c.indenizacaoCompensatoriaCentavos, 0);
            fgts.encargosFgtsCentavos = fgts.competencias.reduce((a, c) => a + c.encargosFgtsCentavos, 0);
            fgts.totalCentavos = fgts.competencias.reduce((a, c) => a + c.totalCentavos, 0);
        }
        if (!consignado.totalCentavos && consignado.competencias.length > 0) {
            consignado.consignadoCentavos = consignado.competencias.reduce((a, c) => a + c.consignadoCentavos, 0);
            consignado.encargosConsignadoCentavos = consignado.competencias.reduce((a, c) => a + c.encargosConsignadoCentavos, 0);
            consignado.totalCentavos = consignado.competencias.reduce((a, c) => a + c.totalCentavos, 0);
        }
        if (!meta.valorRecolherCentavos) {
            meta.valorRecolherCentavos = fgts.totalCentavos + consignado.totalCentavos;
        }

        return {
            meta: {
                ...meta,
                valorRecolher: centavosParaReais(meta.valorRecolherCentavos)
            },
            fgts: {
                ...fgts,
                fgtsMensal: centavosParaReais(fgts.fgtsMensalCentavos),
                fgtsRescisorio: centavosParaReais(fgts.fgtsRescisorioCentavos),
                indenizacaoCompensatoria: centavosParaReais(fgts.indenizacaoCompensatoriaCentavos),
                encargosFgts: centavosParaReais(fgts.encargosFgtsCentavos),
                total: centavosParaReais(fgts.totalCentavos)
            },
            consignado: {
                ...consignado,
                consignado: centavosParaReais(consignado.consignadoCentavos),
                encargosConsignado: centavosParaReais(consignado.encargosConsignadoCentavos),
                total: centavosParaReais(consignado.totalCentavos)
            },
            totalFgtsCentavos: fgts.totalCentavos,
            totalFgts: centavosParaReais(fgts.totalCentavos),
            totalConsignadoCentavos: consignado.totalCentavos,
            totalConsignado: centavosParaReais(consignado.totalCentavos),
            valorRecolherCentavos: meta.valorRecolherCentavos,
            valorRecolher: centavosParaReais(meta.valorRecolherCentavos)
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
        parseGfdGuiaFgts,
        parseReFgts,
        cruzarConsignadoFolhaVsGuia,
        cruzarReVsFgtsDigital,
        cruzarRelatoriosConsignadoFgts
    };
}));
