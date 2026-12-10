// js/totvs/rateio-fgts-engine.js
/**
 * Motor puro (sem dependência de DOM) para Rateio de FGTS Digital por CNPJ (Estabelecimento).
 * Cruza:
 * - GFD (Guia do FGTS Digital)
 * - Detalhe da Guia Emitida — FGTS (que contém os estabelecimentos/CNPJs e tipos de valor)
 * - Detalhe da Guia Emitida — Consignado (que não contém CNPJ e é vinculado via CPF/Matrícula)
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.TotvsRateioFgtsEngine = factory();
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

    function centavosParaReais(centavos) {
        return Math.round(centavos || 0) / 100;
    }

    function criarEntradaEstabelecimento(cnpj) {
        return {
            cnpj,
            qtdTrabalhadoresFgts: 0,
            baseFgtsCentavos: 0,
            fgtsMensalCentavos: 0,
            fgtsRescisorioCentavos: 0,
            indCompensatoriaCentavos: 0,
            fgtsProcessoCentavos: 0,
            jurosCentavos: 0,
            atualizCentavos: 0,
            multaCentavos: 0,
            encargosFgtsCentavos: 0,
            totalFgtsSemEncargosCentavos: 0,
            totalFgtsCentavos: 0,
            qtdTrabalhadoresConsignado: 0,
            qtdContratosConsignado: 0,
            totalConsignadoCentavos: 0,
            totalRateadoCentavos: 0,
            percentualTotal: 0,
            tiposValor: [],
            categorias: [],
            trabalhadoresFgts: [],
            trabalhadoresConsignado: []
        };
    }

    function construirTiposValorPorTrabalhadores(trabalhadoresEstab) {
        const mapa = new Map();
        for (const t of trabalhadoresEstab) {
            const desc = t.tipoDeposito || 'Mensal';
            const chave = `${desc}::${t.categoria || ''}`;
            if (!mapa.has(chave)) {
                mapa.set(chave, {
                    competencia: t.competencia || '',
                    codigo: t.categoria === '103' ? '15' : '11',
                    tipoValor: t.categoria === '103' ? `${desc} (Cat. ${t.categoria})` : desc,
                    qtdTrabalhadores: 0,
                    baseCentavos: 0,
                    fgtsMensalCentavos: 0,
                    fgtsRescisorioCentavos: 0,
                    indCompensatoriaCentavos: 0,
                    fgtsProcessoCentavos: 0,
                    jurosCentavos: 0,
                    atualizCentavos: 0,
                    multaCentavos: 0,
                    encargosCentavos: 0,
                    totalCentavos: 0
                });
            }
            const item = mapa.get(chave);
            item.qtdTrabalhadores += 1;
            item.baseCentavos += t.baseCentavos || 0;
            item.fgtsMensalCentavos += t.fgtsCentavos || 0;
            item.jurosCentavos += t.jurosCentavos || 0;
            item.atualizCentavos += t.atualizCentavos || 0;
            item.multaCentavos += t.multaCentavos || 0;
            item.encargosCentavos += t.encargosCentavos || 0;
            item.totalCentavos += t.totalLinhaCentavos || ((t.fgtsCentavos || 0) + (t.encargosCentavos || 0));
        }
        return Array.from(mapa.values()).map((tv) => ({
            ...tv,
            base: centavosParaReais(tv.baseCentavos),
            fgtsMensal: centavosParaReais(tv.fgtsMensalCentavos),
            fgtsRescisorio: centavosParaReais(tv.fgtsRescisorioCentavos),
            indCompensatoria: centavosParaReais(tv.indCompensatoriaCentavos),
            fgtsProcesso: centavosParaReais(tv.fgtsProcessoCentavos),
            encargos: centavosParaReais(tv.encargosCentavos),
            total: centavosParaReais(tv.totalCentavos)
        }));
    }

    /**
     * Executa o rateio por CNPJ combinando GFD + Detalhe FGTS + Detalhe Consignado.
     * @param {Object} params
     * @param {Object|null} params.gfd Resultado de parseGfdGuiaFgts
     * @param {Object|null} params.fgtsDigital Resultado de parseFgtsDigitalFgts
     * @param {Object|null} params.fgtsConsignado Resultado de parseFgtsDigitalConsignado
     * @param {Object} [params.alocacoesManuais] Mapa { chaveTrabalhador: cnpj }
     */
    function calcularRateioFgtsPorCnpj({ gfd = null, fgtsDigital = null, fgtsConsignado = null, alocacoesManuais = {} } = {}) {
        if (!gfd && !fgtsDigital && !fgtsConsignado) {
            return null;
        }

        const alertas = [];
        const numerosGuia = [
            { origem: 'GFD', numero: gfd?.meta?.numeroGuia || '' },
            { origem: 'Detalhe FGTS', numero: fgtsDigital?.meta?.numeroGuia || '' },
            { origem: 'Detalhe Consignado', numero: fgtsConsignado?.meta?.numeroGuia || '' }
        ].filter((x) => Boolean(x.numero));

        const numerosDistintos = Array.from(new Set(numerosGuia.map((x) => x.numero)));
        if (numerosDistintos.length > 1) {
            alertas.push({
                tipo: 'guia_divergente',
                nivel: 'danger',
                mensagem: `Os arquivos enviados possuem Números de Guia diferentes (${numerosGuia.map((x) => `${x.origem}: ${x.numero}`).join(' • ')}). Confira se pertencem à mesma guia.`
            });
        }

        const estabsMap = new Map();

        function obterOuCriarEstab(cnpj) {
            if (!estabsMap.has(cnpj)) {
                estabsMap.set(cnpj, criarEntradaEstabelecimento(cnpj));
            }
            return estabsMap.get(cnpj);
        }

        // 1. Popula estabelecimentos e trabalhadores do FGTS
        const mapaCpfMatricula = new Map();
        const mapaCpfEstabs = new Map();

        if (fgtsDigital) {
            const estabsResumo = Array.isArray(fgtsDigital.estabelecimentos) ? fgtsDigital.estabelecimentos : [];
            for (const est of estabsResumo) {
                if (!est || !est.estabelecimento) continue;
                const entry = obterOuCriarEstab(est.estabelecimento);
                entry.qtdTrabalhadoresFgts = est.qtdTrabalhadores || 0;
                entry.baseFgtsCentavos = est.baseCentavos || 0;
                entry.fgtsMensalCentavos = est.fgtsMensalCentavos ?? est.fgtsCentavos ?? 0;
                entry.fgtsRescisorioCentavos = est.fgtsRescisorioCentavos || 0;
                entry.indCompensatoriaCentavos = est.indCompensatoriaCentavos || 0;
                entry.fgtsProcessoCentavos = est.fgtsProcessoCentavos || 0;
                entry.jurosCentavos = est.jurosCentavos || 0;
                entry.atualizCentavos = est.atualizCentavos || 0;
                entry.multaCentavos = est.multaCentavos || 0;
                entry.encargosFgtsCentavos = est.encargosCentavos || (entry.jurosCentavos + entry.atualizCentavos + entry.multaCentavos);
                entry.totalFgtsSemEncargosCentavos = est.fgtsCentavos || 0;
                entry.totalFgtsCentavos = est.totalCentavos ?? ((est.fgtsCentavos || 0) + entry.encargosFgtsCentavos);
                entry.tiposValor = Array.isArray(est.tiposValor) ? est.tiposValor : [];
                entry.categorias = Array.isArray(est.categorias) ? est.categorias : [];
            }

            const trabsFgts = Array.isArray(fgtsDigital.trabalhadores) ? fgtsDigital.trabalhadores : [];
            for (const t of trabsFgts) {
                const cnpj = t.estabelecimento || 'SEM_CNPJ';
                const entry = obterOuCriarEstab(cnpj);
                entry.trabalhadoresFgts.push(t);

                const cpfLimpo = t.cpfLimpo || normalizarCpf(t.cpf);
                const matNorm = normalizarTexto(t.matricula);
                if (cpfLimpo) {
                    if (!mapaCpfEstabs.has(cpfLimpo)) {
                        mapaCpfEstabs.set(cpfLimpo, new Set());
                    }
                    mapaCpfEstabs.get(cpfLimpo).add(cnpj);

                    if (matNorm) {
                        const chaveMat = `${cpfLimpo}::${matNorm}`;
                        if (!mapaCpfMatricula.has(chaveMat)) {
                            mapaCpfMatricula.set(chaveMat, new Set());
                        }
                        mapaCpfMatricula.get(chaveMat).add(cnpj);
                    }
                }
            }

            // Completa estabelecimentos caso o PDF não tenha trazido a tabela resumo completa
            for (const entry of estabsMap.values()) {
                if (entry.trabalhadoresFgts.length > 0) {
                    if (!entry.qtdTrabalhadoresFgts) {
                        entry.qtdTrabalhadoresFgts = entry.trabalhadoresFgts.length;
                    }
                    if (!entry.baseFgtsCentavos) {
                        entry.baseFgtsCentavos = entry.trabalhadoresFgts.reduce((acc, t) => acc + (t.baseCentavos || 0), 0);
                    }
                    if (!entry.totalFgtsSemEncargosCentavos) {
                        entry.totalFgtsSemEncargosCentavos = entry.trabalhadoresFgts.reduce((acc, t) => acc + (t.fgtsCentavos || 0), 0);
                    }
                    if (!entry.encargosFgtsCentavos) {
                        entry.encargosFgtsCentavos = entry.trabalhadoresFgts.reduce((acc, t) => acc + (t.encargosCentavos || 0), 0);
                    }
                    if (!entry.fgtsMensalCentavos && !entry.fgtsRescisorioCentavos && !entry.indCompensatoriaCentavos && !entry.fgtsProcessoCentavos) {
                        entry.fgtsMensalCentavos = entry.totalFgtsSemEncargosCentavos;
                    }
                    if (!entry.totalFgtsCentavos) {
                        entry.totalFgtsCentavos = entry.totalFgtsSemEncargosCentavos + entry.encargosFgtsCentavos;
                    }
                    if (!entry.tiposValor || entry.tiposValor.length === 0) {
                        entry.tiposValor = construirTiposValorPorTrabalhadores(entry.trabalhadoresFgts);
                    }
                }
            }
        }

        // 2. Aloca trabalhadores do Consignado aos CNPJs
        const pendenciasConsignado = [];
        let totalConsignadoAlocadoCentavos = 0;
        let totalConsignadoPendenteCentavos = 0;

        if (fgtsConsignado) {
            const trabsConsig = Array.isArray(fgtsConsignado.trabalhadores) ? fgtsConsignado.trabalhadores : [];
            for (const tc of trabsConsig) {
                const cpfLimpo = tc.cpfLimpo || normalizarCpf(tc.cpf);
                const matNorm = normalizarTexto(tc.matricula);
                const chaveUnica = cpfLimpo || `${normalizarTexto(tc.nome)}::${matNorm}`;

                let cnpjDestino = '';
                let origemVinculo = '';
                let motivoPendencia = '';
                let cnpjsCandidatos = [];

                const manual = alocacoesManuais && alocacoesManuais[chaveUnica] ? String(alocacoesManuais[chaveUnica]).trim() : '';
                if (manual) {
                    cnpjDestino = manual;
                    origemVinculo = 'manual';
                } else if (fgtsDigital) {
                    const porMat = cpfLimpo && matNorm ? mapaCpfMatricula.get(`${cpfLimpo}::${matNorm}`) : null;
                    if (porMat && porMat.size === 1) {
                        cnpjDestino = Array.from(porMat)[0];
                        origemVinculo = 'cpf_matricula';
                    } else {
                        const porCpf = cpfLimpo ? mapaCpfEstabs.get(cpfLimpo) : null;
                        if (porCpf && porCpf.size === 1) {
                            cnpjDestino = Array.from(porCpf)[0];
                            origemVinculo = 'cpf';
                        } else if (porCpf && porCpf.size > 1) {
                            motivoPendencia = 'multiplos_cnpjs';
                            cnpjsCandidatos = Array.from(porCpf).sort((a, b) => a.localeCompare(b, 'pt-BR'));
                        } else {
                            motivoPendencia = 'nao_encontrado_fgts';
                        }
                    }
                } else {
                    motivoPendencia = 'sem_detalhe_fgts';
                }

                if (cnpjDestino) {
                    const entry = obterOuCriarEstab(cnpjDestino);
                    entry.qtdTrabalhadoresConsignado += 1;
                    entry.qtdContratosConsignado += tc.qtdContratos || (tc.contratos ? tc.contratos.length : 1);
                    entry.totalConsignadoCentavos += tc.totalCentavos || 0;
                    entry.trabalhadoresConsignado.push({
                        ...tc,
                        chaveUnica,
                        cnpj: cnpjDestino,
                        origemVinculo
                    });
                    totalConsignadoAlocadoCentavos += tc.totalCentavos || 0;
                } else {
                    totalConsignadoPendenteCentavos += tc.totalCentavos || 0;
                    pendenciasConsignado.push({
                        chaveUnica,
                        nome: tc.nome,
                        cpf: tc.cpf,
                        cpfLimpo,
                        matricula: tc.matricula,
                        qtdContratos: tc.qtdContratos || 0,
                        contratos: tc.contratos || [],
                        totalCentavos: tc.totalCentavos || 0,
                        total: centavosParaReais(tc.totalCentavos || 0),
                        motivo: motivoPendencia,
                        cnpjsCandidatos
                    });
                }
            }
        }

        // 3. Finaliza totais por estabelecimento e totais gerais
        const estabelecimentosLista = Array.from(estabsMap.values()).sort((a, b) => a.cnpj.localeCompare(b.cnpj, 'pt-BR'));

        let totalBaseFgtsCentavos = 0;
        let totalFgtsMensalCentavos = 0;
        let totalFgtsRescisorioCentavos = 0;
        let totalIndCompensatoriaCentavos = 0;
        let totalFgtsProcessoCentavos = 0;
        let totalEncargosFgtsCentavos = 0;
        let totalFgtsRateadoCentavos = 0;
        let totalTrabalhadoresFgts = 0;
        let totalTrabalhadoresConsignadoAlocados = 0;
        let totalContratosConsignadoAlocados = 0;

        for (const est of estabelecimentosLista) {
            est.totalRateadoCentavos = est.totalFgtsCentavos + est.totalConsignadoCentavos;
            totalBaseFgtsCentavos += est.baseFgtsCentavos;
            totalFgtsMensalCentavos += est.fgtsMensalCentavos;
            totalFgtsRescisorioCentavos += est.fgtsRescisorioCentavos;
            totalIndCompensatoriaCentavos += est.indCompensatoriaCentavos;
            totalFgtsProcessoCentavos += est.fgtsProcessoCentavos;
            totalEncargosFgtsCentavos += est.encargosFgtsCentavos;
            totalFgtsRateadoCentavos += est.totalFgtsCentavos;
            totalTrabalhadoresFgts += est.qtdTrabalhadoresFgts;
            totalTrabalhadoresConsignadoAlocados += est.qtdTrabalhadoresConsignado;
            totalContratosConsignadoAlocados += est.qtdContratosConsignado;
        }

        const totalGeralRateadoCentavos = totalFgtsRateadoCentavos + totalConsignadoAlocadoCentavos;

        for (const est of estabelecimentosLista) {
            est.percentualTotal = totalGeralRateadoCentavos > 0
                ? Number(((est.totalRateadoCentavos / totalGeralRateadoCentavos) * 100).toFixed(2))
                : 0;
            est.baseFgts = centavosParaReais(est.baseFgtsCentavos);
            est.fgtsMensal = centavosParaReais(est.fgtsMensalCentavos);
            est.fgtsRescisorio = centavosParaReais(est.fgtsRescisorioCentavos);
            est.indCompensatoria = centavosParaReais(est.indCompensatoriaCentavos);
            est.fgtsProcesso = centavosParaReais(est.fgtsProcessoCentavos);
            est.encargosFgts = centavosParaReais(est.encargosFgtsCentavos);
            est.totalFgts = centavosParaReais(est.totalFgtsCentavos);
            est.totalConsignado = centavosParaReais(est.totalConsignadoCentavos);
            est.totalRateado = centavosParaReais(est.totalRateadoCentavos);
            est.trabalhadoresConsignado.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        }

        // 4. Conferência oficial (GFD > cabeçalhos dos detalhes)
        const totalFgtsReferenciaCentavos = gfd
            ? gfd.totalFgtsCentavos
            : (fgtsDigital ? (fgtsDigital.meta?.totalFgtsComEncargosCentavos || fgtsDigital.totalFgtsCentavos) : 0);

        const totalConsignadoReferenciaCentavos = gfd
            ? gfd.totalConsignadoCentavos
            : (fgtsConsignado ? fgtsConsignado.totalCentavos : (fgtsDigital?.meta?.consignadoImplicitoCentavos || 0));

        const totalGuiaReferenciaCentavos = gfd
            ? gfd.valorRecolherCentavos
            : (fgtsDigital?.meta?.totalGuiaCentavos || fgtsConsignado?.meta?.totalGuiaCentavos || (totalFgtsReferenciaCentavos + totalConsignadoReferenciaCentavos));

        const diferencaFgtsCentavos = fgtsDigital ? (totalFgtsRateadoCentavos - totalFgtsReferenciaCentavos) : 0;
        const diferencaConsignadoCentavos = fgtsConsignado ? (totalConsignadoAlocadoCentavos - totalConsignadoReferenciaCentavos) : 0;
        const diferencaGuiaCentavos = (fgtsDigital || fgtsConsignado)
            ? (totalGeralRateadoCentavos - totalGuiaReferenciaCentavos)
            : 0;

        let statusConferencia = 'parcial';
        if (pendenciasConsignado.length > 0) {
            statusConferencia = 'pendente_alocacao';
        } else if (fgtsDigital && fgtsConsignado) {
            const bateuGuia = totalGuiaReferenciaCentavos > 0 ? diferencaGuiaCentavos === 0 : true;
            statusConferencia = (diferencaFgtsCentavos === 0 && diferencaConsignadoCentavos === 0 && bateuGuia)
                ? 'conferido'
                : 'divergente';
        } else if (fgtsDigital && gfd) {
            statusConferencia = diferencaFgtsCentavos === 0 ? 'parcial_fgts_ok' : 'divergente';
        }

        if (fgtsConsignado && !fgtsDigital) {
            alertas.push({
                tipo: 'falta_detalhe_fgts',
                nivel: 'warning',
                mensagem: 'Importe também o PDF "Detalhe da Guia Emitida — FGTS" para vincular automaticamente os trabalhadores do Consignado aos respectivos CNPJs.'
            });
        }
        if (pendenciasConsignado.length > 0 && fgtsDigital) {
            alertas.push({
                tipo: 'pendencias_consignado',
                nivel: 'warning',
                mensagem: `${pendenciasConsignado.length} trabalhador(es) do Consignado precisam de definição de CNPJ antes de fechar 100% o rateio.`
            });
        }

        const escolherNomeEmpregador = (...candidatos) => {
            for (const c of candidatos) {
                const s = String(c || '').trim();
                if (!s) continue;
                if (/^\d{2}\/\d{2}\/\d{4}$/.test(s) || /^[0-9.,/:-\s]+$/.test(s)) continue;
                return s;
            }
            return '';
        };

        return {
            meta: {
                numeroGuia: numerosDistintos[0] || '',
                empregador: gfd?.meta?.empregador || fgtsDigital?.meta?.empregador || fgtsConsignado?.meta?.empregador || '',
                nomeEmpregador: escolherNomeEmpregador(
                    fgtsDigital?.meta?.nomeEmpregador,
                    fgtsConsignado?.meta?.nomeEmpregador,
                    gfd?.meta?.nomeEmpregador
                ),
                competencia: gfd?.meta?.competencia || fgtsDigital?.meta?.competencia || fgtsConsignado?.meta?.competencia || '',
                vencimento: gfd?.meta?.vencimento || fgtsDigital?.meta?.vencimento || fgtsConsignado?.meta?.vencimento || '',
                tag: gfd?.meta?.tag || '',
                temGfd: Boolean(gfd),
                temDetalheFgts: Boolean(fgtsDigital),
                temDetalheConsignado: Boolean(fgtsConsignado)
            },
            estabelecimentos: estabelecimentosLista,
            pendenciasConsignado,
            alertas,
            totais: {
                qtdEstabelecimentos: estabelecimentosLista.length,
                qtdTrabalhadoresFgts: totalTrabalhadoresFgts,
                qtdTrabalhadoresConsignadoAlocados: totalTrabalhadoresConsignadoAlocados,
                qtdTrabalhadoresConsignadoPendentes: pendenciasConsignado.length,
                qtdContratosConsignadoAlocados: totalContratosConsignadoAlocados,
                baseFgtsCentavos: totalBaseFgtsCentavos,
                baseFgts: centavosParaReais(totalBaseFgtsCentavos),
                fgtsMensalCentavos: totalFgtsMensalCentavos,
                fgtsMensal: centavosParaReais(totalFgtsMensalCentavos),
                fgtsRescisorioCentavos: totalFgtsRescisorioCentavos,
                fgtsRescisorio: centavosParaReais(totalFgtsRescisorioCentavos),
                indCompensatoriaCentavos: totalIndCompensatoriaCentavos,
                indCompensatoria: centavosParaReais(totalIndCompensatoriaCentavos),
                fgtsProcessoCentavos: totalFgtsProcessoCentavos,
                fgtsProcesso: centavosParaReais(totalFgtsProcessoCentavos),
                encargosFgtsCentavos: totalEncargosFgtsCentavos,
                encargosFgts: centavosParaReais(totalEncargosFgtsCentavos),
                fgtsRateadoCentavos: totalFgtsRateadoCentavos,
                fgtsRateado: centavosParaReais(totalFgtsRateadoCentavos),
                consignadoAlocadoCentavos: totalConsignadoAlocadoCentavos,
                consignadoAlocado: centavosParaReais(totalConsignadoAlocadoCentavos),
                consignadoPendenteCentavos: totalConsignadoPendenteCentavos,
                consignadoPendente: centavosParaReais(totalConsignadoPendenteCentavos),
                consignadoTotalRelatorioCentavos: totalConsignadoAlocadoCentavos + totalConsignadoPendenteCentavos,
                consignadoTotalRelatorio: centavosParaReais(totalConsignadoAlocadoCentavos + totalConsignadoPendenteCentavos),
                geralRateadoCentavos: totalGeralRateadoCentavos,
                geralRateado: centavosParaReais(totalGeralRateadoCentavos)
            },
            conferencia: {
                status: statusConferencia,
                fgtsReferenciaCentavos: totalFgtsReferenciaCentavos,
                fgtsReferencia: centavosParaReais(totalFgtsReferenciaCentavos),
                consignadoReferenciaCentavos: totalConsignadoReferenciaCentavos,
                consignadoReferencia: centavosParaReais(totalConsignadoReferenciaCentavos),
                guiaReferenciaCentavos: totalGuiaReferenciaCentavos,
                guiaReferencia: centavosParaReais(totalGuiaReferenciaCentavos),
                diferencaFgtsCentavos,
                diferencaFgts: centavosParaReais(diferencaFgtsCentavos),
                diferencaConsignadoCentavos: diferencaConsignadoCentavos,
                diferencaConsignado: centavosParaReais(diferencaConsignadoCentavos),
                diferencaGuiaCentavos,
                diferencaGuia: centavosParaReais(diferencaGuiaCentavos)
            }
        };
    }

    return {
        calcularRateioFgtsPorCnpj,
        centavosParaReais
    };
}));
