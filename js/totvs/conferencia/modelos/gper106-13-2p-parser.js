// js/totvs/conferencia/modelos/gper106-13-2p-parser.js
/**
 * Parser puro para o relatório TOTVS Protheus SIGA/GPER106 (2ª Parcela do 13º Salário - Analítico).
 * Recebe array de linhas (string[]) ou texto bruto e retorna estrutura normalizada
 * com metadados, colaboradores (suportando quebra de página), resumo e total da empresa.
 * Valores monetários são tratados em centavos inteiros e reais para evitar erros de ponto flutuante.
 */

export function parseValorBR(str) {
    if (str == null || str === '') return 0;
    if (typeof str === 'number') return Number.isFinite(str) ? str : 0;
    const limpo = String(str).trim().replace(/\./g, '').replace(',', '.');
    const num = Number(limpo);
    return Number.isFinite(num) ? num : 0;
}

export function paraCentavos(valor) {
    return Math.round((Number(valor) || 0) * 100);
}

export function deCentavos(centavos) {
    return (Number(centavos) || 0) / 100;
}

function ehCabecalhoPagina(linha) {
    return /^(Folha:|SIGA\/GPER106|Hora:|Grupo de Empresa:|Tipo de Contrato:|Periodo:|P\s+R\s+O\s+V\s+E\s+N\s+T\s+O\s+S|Cod\.\s+Descricao\s+Ref\.)/i.test(linha.trim());
}

function extrairMetadados(linhas, meta) {
    for (const raw of linhas) {
        const l = raw.trim();
        if (/^SIGA\/GPER106/i.test(l)) {
            const mRef = l.match(/Dt\.Ref:\s*(\d{2}\/\d{2}\/\d{4})/i);
            if (mRef && !meta.dtRef) meta.dtRef = mRef[1];
            const mPer = l.match(/Periodo\s*:\s*(\d{2}\/\d{2}\/\d{4})\s*A\s*(\d{2}\/\d{2}\/\d{4})/i);
            if (mPer && !meta.periodoTexto) meta.periodoTexto = `${mPer[1]} a ${mPer[2]}`;
        } else if (/^Hora:/i.test(l)) {
            const mEm = l.match(/Emiss[aã]o:\s*(\d{2}\/\d{2}\/\d{4})/i);
            if (mEm && !meta.emissao) meta.emissao = mEm[1];
        } else if (/^Grupo de Empresa:/i.test(l)) {
            const mGrp = l.match(/Grupo de Empresa:\s*(.+?)\s*\/\s*Filial:\s*(.+)$/i);
            if (mGrp && !meta.grupoEmpresa) {
                meta.grupoEmpresa = mGrp[1].trim();
                meta.filialNome = mGrp[2].trim();
            }
        } else if (/^Tipo de Contrato:/i.test(l)) {
            const mProc = l.match(/Processo:\s*(.+)$/i);
            if (mProc && !meta.processo) meta.processo = mProc[1].trim();
        } else if (/^Periodo:/i.test(l)) {
            const mComp = l.match(/Periodo:\s*(\d{6})/i);
            if (mComp && !meta.competencia) meta.competencia = mComp[1];
            const mPag = l.match(/Dt\.Pagto:\s*(\d{2}\/\d{2}\/\d{4})/i);
            if (mPag && !meta.dtPagto) meta.dtPagto = mPag[1];
        }
        if (meta.dtRef && meta.grupoEmpresa && meta.dtPagto) break;
    }
}

/**
 * Extrai pares (verbas `\d{3}` e bases `[A-Z]\d{2}`) de uma linha analítica do GPER106.
 */
function extrairItensLinhaAnalitica(linha) {
    const proventos = [];
    const descontos = [];
    const bases = [];

    // Remove pipes verticais usados como separadores visuais
    const texto = linha.replace(/\|/g, ' ').trim();
    if (!texto) return { proventos, descontos, bases };

    // Separa a parte de Bases (começa no primeiro código [A-Z]\d{2} seguido de espaço e descrição)
    const matchBaseInicio = texto.match(/(?:^|\s)([A-Z]\d{2}\s+.+)$/);
    let parteVerbas = texto;
    let parteBases = '';

    if (matchBaseInicio) {
        const idx = texto.indexOf(matchBaseInicio[1]);
        parteVerbas = texto.slice(0, idx).trim();
        parteBases = texto.slice(idx).trim();
    }

    // Parse de Bases: "B04 B.INSS ATE LIM 1.836,65"
    if (parteBases) {
        const rxBase = /([A-Z]\d{2})\s+(.+?)\s+(-?[\d.]+,\d{2})(?=\s+[A-Z]\d{2}\s|$)/g;
        let m;
        while ((m = rxBase.exec(parteBases)) !== null) {
            bases.push({
                codigo: m[1].trim(),
                descricao: m[2].trim(),
                valor: parseValorBR(m[3])
            });
        }
    }

    // Parse de Verbas (Proventos e Descontos): "314 2A P.13 SALA 9,00 1.327,18"
    if (parteVerbas) {
        const rxVerba = /(?:^|\s)(\d{3})\s+(.+?)\s+(\d+,\d{2})\s+(-?[\d.]+,\d{2})(?=\s+\d{3}\s|$)/g;
        const encontradas = [];
        let m;
        while ((m = rxVerba.exec(parteVerbas)) !== null) {
            encontradas.push({
                codigo: m[1].trim(),
                descricao: m[2].trim(),
                ref: parseValorBR(m[3]),
                valor: parseValorBR(m[4])
            });
        }

        if (encontradas.length >= 2) {
            // 1º bloco é Provento, 2º bloco é Desconto
            proventos.push(encontradas[0]);
            for (let i = 1; i < encontradas.length; i++) {
                descontos.push(encontradas[i]);
            }
        } else if (encontradas.length === 1) {
            const item = encontradas[0];
            // Verifica se a linha original tinha separador '|' antes do item ou se é código/descrição típica de desconto
            const pareceDesconto =
                Number(item.codigo) >= 700 ||
                /^(INSS|IR\b|IR\.|DESC|PENSAO|PENS\.|CONSIGNADO|ECONSIGNADO|FALTA|ATRASO|ADTO\.?\s*QUINZ|VALE|ASS|SIND|LIQUIDO\s+(FERI|RESC))/i.test(item.descricao);
            if (pareceDesconto) {
                descontos.push(item);
            } else {
                proventos.push(item);
            }
        }
    }

    return { proventos, descontos, bases };
}

function criarColaboradorVazio() {
    return {
        filial: '',
        matricula: '',
        nome: '',
        funcaoCodigo: '',
        funcaoDescricao: '',
        centroCustoCodigo: '',
        centroCustoDescricao: '',
        deptoCodigo: '',
        deptoDescricao: '',
        dataAdmissao: '',
        catFunc: '',
        salario: 0,
        hrsMensais: 0,
        depIR: 0,
        depSalFam: 0,
        percAdto: 0,
        sitFolha: 'NORMAL',
        sitPeriodo: '',
        proventos: [],
        descontos: [],
        bases: [],
        basesMap: {},
        totaisInformados: null
    };
}

/**
 * Faz o parse completo das linhas extraídas de um PDF SIGA/GPER106 (2ª Parcela 13º).
 * @param {string[]|string} entrada
 */
export function parseGper106(entrada) {
    const linhas = Array.isArray(entrada)
        ? entrada
        : String(entrada || '').split(/\r?\n/);

    const meta = {
        modelo: 'SIGA/GPER106',
        dtRef: '',
        emissao: '',
        periodoTexto: '',
        grupoEmpresa: '',
        filialNome: '',
        processo: '',
        competencia: '',
        dtPagto: ''
    };
    extrairMetadados(linhas, meta);

    const colaboradores = [];
    const totalEmpresa = {
        refProventos: 0,
        totalProventos: 0,
        refDescontos: 0,
        totalDescontos: 0,
        liquido: 0,
        resumoProventos: [],
        resumoDescontos: [],
        resumoBases: [],
        situacoes: {
            afastado: 0,
            ferias: 0,
            transferido: 0,
            demitido: 0,
            normal: 0,
            todos: 0
        }
    };

    let atual = null;
    let aguardandoTotaisFunc = false;
    let emTotalEmpresa = false;
    let secaoTotalEmpresa = '';

    for (let i = 0; i < linhas.length; i++) {
        const linha = linhas[i].trim();
        if (!linha) continue;

        // Ignora cabeçalhos repetidos de página (exceto se estivermos dentro de Total Empresa)
        if (ehCabecalhoPagina(linha)) continue;

        // Fim / Total Empresa
        if (/^Total Empresa:/i.test(linha)) {
            if (atual) {
                colaboradores.push(atual);
                atual = null;
            }
            emTotalEmpresa = true;
            secaoTotalEmpresa = 'totais';
            continue;
        }

        if (emTotalEmpresa) {
            // Linha de totais da empresa: "757,00 93.351,77 110,00 58.456,01 LIQUIDO: 34.895,76"
            // Em empresas grandes, as referências podem vir truncadas ("15.197" ou "4.919,").
            const mTotEmp = linha.match(/^([\d.]+(?:,\d{0,2})?)\s+([\d.]+,\d{2})\s+([\d.]+(?:,\d{0,2})?)\s+([\d.]+,\d{2})\s+LIQUIDO:\s*(-?[\d.]+,\d{2})/i);
            if (mTotEmp && secaoTotalEmpresa === 'totais') {
                totalEmpresa.refProventos = parseValorBR(mTotEmp[1]);
                totalEmpresa.totalProventos = parseValorBR(mTotEmp[2]);
                totalEmpresa.refDescontos = parseValorBR(mTotEmp[3]);
                totalEmpresa.totalDescontos = parseValorBR(mTotEmp[4]);
                totalEmpresa.liquido = parseValorBR(mTotEmp[5]);
                continue;
            }

            if (/^Proventos\s+Valor\s+Descontos\s+Valor/i.test(linha)) {
                secaoTotalEmpresa = 'verbas';
                continue;
            }
            if (/^Bases$/i.test(linha)) {
                secaoTotalEmpresa = 'bases';
                continue;
            }
            if (/^AFASTADO:/i.test(linha)) {
                const mSit = linha.match(/AFASTADO:\s*(\d+)\s+FERIAS:\s*(\d+)\s+TRANSFERIDO:\s*(\d+)\s+DEMITIDO:\s*(\d+)\s+NORMAL:\s*(\d+)\s+TODOS:\s*(\d+)/i);
                if (mSit) {
                    totalEmpresa.situacoes = {
                        afastado: Number(mSit[1]),
                        ferias: Number(mSit[2]),
                        transferido: Number(mSit[3]),
                        demitido: Number(mSit[4]),
                        normal: Number(mSit[5]),
                        todos: Number(mSit[6])
                    };
                }
                continue;
            }

            if (secaoTotalEmpresa === 'verbas') {
                // Trata inclusive formato colado de OCR: "314 2A P.13 SALARI: 270,00314: 47.827,62706 INSS 13 SALARI: 0,00706: 8.433,62"
                const rxResumoVerba = /(\d{3})\s+([^:]+?):\s*([\d.]+,\d{2})\s*\1:\s*(-?[\d.]+,\d{2})/g;
                let mv;
                while ((mv = rxResumoVerba.exec(linha)) !== null) {
                    const item = {
                        codigo: mv[1],
                        descricao: mv[2].trim(),
                        ref: parseValorBR(mv[3]),
                        valor: parseValorBR(mv[4])
                    };
                    if (Number(item.codigo) >= 700) {
                        totalEmpresa.resumoDescontos.push(item);
                    } else {
                        totalEmpresa.resumoProventos.push(item);
                    }
                }
                continue;
            }

            if (secaoTotalEmpresa === 'bases') {
                const mBase = linha.match(/^([A-Z]\d{2})\s+([^:]+?):\s*(-?[\d.]+,\d{2})$/);
                if (mBase) {
                    totalEmpresa.resumoBases.push({
                        codigo: mBase[1],
                        descricao: mBase[2].trim(),
                        valor: parseValorBR(mBase[3])
                    });
                }
                continue;
            }
            continue;
        }

        // Início de um novo colaborador: "Filial RP Nome ADRIAN RODRIGUES SOUZA Matricula 002122"
        const mInicio = linha.match(/^Filial\s+(\S+)\s+Nome\s+(.+?)\s+Matricula\s+(\S+)$/i);
        if (mInicio) {
            if (atual) colaboradores.push(atual);
            atual = criarColaboradorVazio();
            atual.filial = mInicio[1].trim();
            atual.nome = mInicio[2].trim();
            atual.matricula = mInicio[3].trim();
            aguardandoTotaisFunc = false;
            continue;
        }

        if (!atual) continue;

        // Cabeçalho cadastral do colaborador
        const mFuncao = linha.match(/^Funcao\s+(\S+)\s+Descricao\s+(.+)$/i);
        if (mFuncao) {
            atual.funcaoCodigo = mFuncao[1].trim();
            atual.funcaoDescricao = mFuncao[2].trim();
            continue;
        }

        const mCC = linha.match(/^Centro Custo\s+(\S+)\s+Descricao\s+(.+)$/i);
        if (mCC) {
            atual.centroCustoCodigo = mCC[1].trim();
            atual.centroCustoDescricao = mCC[2].trim();
            continue;
        }

        const mDepto = linha.match(/^Depto\.\s+(\S+)\s+Descricao\s+(.+)$/i);
        if (mDepto) {
            atual.deptoCodigo = mDepto[1].trim();
            atual.deptoDescricao = mDepto[2].trim();
            continue;
        }

        const mAdmis = linha.match(/^Data Admis\.\s*(\d{2}\/\d{2}\/\d{4})\s+Cat\.\s*Func\.\s*(\S+)\s+Sal\.:\s*([\d.]+,\d{2})/i);
        if (mAdmis) {
            atual.dataAdmissao = mAdmis[1];
            atual.catFunc = mAdmis[2].trim();
            atual.salario = parseValorBR(mAdmis[3]);
            continue;
        }

        const mDep = linha.match(/^Dep\.\s*I\.R\.\s*(\d*)\s*Dep\.Sal\.Fam\.\s*(\d*)\s*Hrs\.\s*Mensais\s*([\d.]+,\d{2})/i);
        if (mDep) {
            atual.depIR = mDep[1] ? Number(mDep[1]) : 0;
            atual.depSalFam = mDep[2] ? Number(mDep[2]) : 0;
            atual.hrsMensais = parseValorBR(mDep[3]);
            continue;
        }

        const mAdto = linha.match(/^Perc\.Adto\.:\s*(\d+)/i);
        if (mAdto) {
            atual.percAdto = Number(mAdto[1]);
            continue;
        }

        const mSit = linha.match(/^Sit\.\s*Folha\s+(.+)$/i);
        if (mSit) {
            const sitRaw = mSit[1].trim();
            const mPer = sitRaw.match(/^([A-Z]+)\s*-\s*PERIODO:\s*(.+)$/i);
            if (mPer) {
                atual.sitFolha = mPer[1].toUpperCase();
                atual.sitPeriodo = mPer[2].trim();
            } else {
                atual.sitFolha = sitRaw.toUpperCase();
            }
            continue;
        }

        // Totais do colaborador
        if (/^Totais Funcion[aá]rio\s+/i.test(linha)) {
            aguardandoTotaisFunc = true;
            continue;
        }

        if (aguardandoTotaisFunc) {
            const mTot = linha.match(/^([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+LIQUIDO:\s*(-?[\d.]+,\d{2})/i);
            if (mTot) {
                atual.totaisInformados = {
                    refProventos: parseValorBR(mTot[1]),
                    totalProventos: parseValorBR(mTot[2]),
                    refDescontos: parseValorBR(mTot[3]),
                    totalDescontos: parseValorBR(mTot[4]),
                    liquido: parseValorBR(mTot[5])
                };
                aguardandoTotaisFunc = false;
                continue;
            }
        }

        // Ignora linha de resumo "Valor" antes de Total Empresa
        if (/^Valor$/i.test(linha)) continue;

        // Linhas analíticas (Proventos / Descontos / Bases)
        const { proventos, descontos, bases } = extrairItensLinhaAnalitica(linha);
        if (proventos.length) atual.proventos.push(...proventos);
        if (descontos.length) atual.descontos.push(...descontos);
        if (bases.length) {
            for (const b of bases) {
                atual.bases.push(b);
                atual.basesMap[b.codigo] = b.valor;
            }
        }
    }

    if (atual) {
        colaboradores.push(atual);
    }

    return {
        meta,
        colaboradores,
        totalEmpresa
    };
}
