// js/totvs/conferencia/verbas-config.js
/**
 * Configuração e resolução semântica de verbas e bases do TOTVS Protheus.
 * Permite que o usuário customize códigos de verba por empresa/filial
 * (persistido em localStorage) e usa fallback por descrição para lidar
 * com variações entre ambientes.
 */

export const STORAGE_KEY_VERBAS = 'totvs_conferencia_verbas_v1';

export const VERBAS_PADRAO = [
    {
        id: 'parcela_2_13',
        nome: '2ª Parcela 13º Salário',
        tipo: 'provento',
        codigos: ['314'],
        padroes: [/2A\s*P\.?\s*13\s*SAL/i, /2A\s*PARC.*13/i],
        excluirPadroes: [/MAT/i]
    },
    {
        id: 'media_13_valor',
        nome: 'Média 13º Salário (Valor)',
        tipo: 'provento',
        codigos: ['317'],
        padroes: [/MED\.?\s*13\s*SAL\.?\s*V/i, /MEDIA\s*13.*VLR/i],
        excluirPadroes: [/MAT/i]
    },
    {
        id: 'media_13_horas',
        nome: 'Média 13º Salário (Horas)',
        tipo: 'provento',
        codigos: ['319'],
        padroes: [/MED\.?\s*13\s*SAL\.?\s*H/i, /MEDIA\s*13.*HRS/i],
        excluirPadroes: [/MAT/i]
    },
    {
        id: 'parcela_2_13_mat',
        nome: '2ª Parcela 13º Salário (Maternidade)',
        tipo: 'provento',
        codigos: ['322'],
        padroes: [/2A\s*P\.?\s*13\s*SAL.*MA/i, /13.*MATERN/i]
    },
    {
        id: 'media_13_mat_horas',
        nome: 'Média 13º Maternidade (Horas)',
        tipo: 'provento',
        codigos: ['326'],
        padroes: [/MED\.?\s*13\s*MAT/i]
    },
    {
        id: 'inss_13',
        nome: 'INSS 13º Salário',
        tipo: 'desconto',
        codigos: ['706'],
        padroes: [/INSS\s*13\s*SAL/i]
    },
    {
        id: 'irrf_13',
        nome: 'IRRF 13º Salário',
        tipo: 'desconto',
        codigos: ['738'],
        padroes: [/IR\.?\s*13\s*SAL/i]
    },
    {
        id: 'desc_adiant_13',
        nome: 'Desconto Antecipação 13º (1ª Parcela)',
        tipo: 'desconto',
        codigos: ['946'],
        padroes: [/DESC\.?\s*ANT\.?\s*13/i, /ADIANT.*13/i]
    },
    // Verbas da 1ª Parcela do 13º Salário
    {
        id: 'parcela_1_13',
        nome: '1ª Parcela 13º Salário',
        tipo: 'provento',
        codigos: ['263'],
        padroes: [/1A\s*P\.?\s*13\s*SAL/i, /1A\s*PARC.*13/i],
        excluirPadroes: [/MAT/i]
    },
    {
        id: 'media_1_13_valor',
        nome: 'Média 1ª Parcela 13º (Valor)',
        tipo: 'provento',
        codigos: ['266'],
        padroes: [/MED\.?\s*1A\.?\s*P\.?\s*13.*VL/i, /MED\.?\s*1A\.?\s*P\.?\s*13/i],
        excluirPadroes: [/MAT/i, /HR/i]
    },
    {
        id: 'media_1_13_horas',
        nome: 'Média 1ª Parcela 13º (Horas)',
        tipo: 'provento',
        codigos: ['268'],
        padroes: [/MED\.?\s*1A\.?\s*P\.?\s*13.*HR/i],
        excluirPadroes: [/MAT/i]
    },
    // Verbas da Folha Mensal
    {
        id: 'salario_mensal',
        nome: 'Salário Mensal',
        tipo: 'provento',
        codigos: ['001'],
        padroes: [/^SALARIO$/i, /^SALARIO\s+BASE/i]
    },
    {
        id: 'salario_horista',
        nome: 'Salário Horista',
        tipo: 'provento',
        codigos: ['004'],
        padroes: [/SAL\.?\s*HORISTA/i]
    },
    {
        id: 'dsr_horista',
        nome: 'DSR Horista',
        tipo: 'provento',
        codigos: ['007'],
        padroes: [/DSR\s*HORISTA/i]
    },
    {
        id: 'comissao',
        nome: 'Comissões',
        tipo: 'provento',
        codigos: ['050'],
        padroes: [/^COMISS/i],
        excluirPadroes: [/D\.?S\.?R/i, /MED/i]
    },
    {
        id: 'dsr_comissao',
        nome: 'DSR sobre Comissão',
        tipo: 'provento',
        codigos: ['054'],
        padroes: [/D\.?S\.?R\.?.*COMIS/i]
    },
    {
        id: 'hora_extra',
        nome: 'Hora Extra',
        tipo: 'provento',
        codigos: ['181'],
        padroes: [/^H(ORAS?|RS?)?\.?\s*EXT/i],
        excluirPadroes: [/D\.?S\.?R/i, /MED/i]
    },
    {
        id: 'dsr_hora_extra',
        nome: 'DSR sobre Hora Extra',
        tipo: 'provento',
        codigos: ['209'],
        padroes: [/D\.?S\.?R\.?.*(\bH\.?E\b|\bH(ORAS?|RS?)?\.?\s*EXT)/i]
    },
    {
        id: 'salario_familia',
        nome: 'Salário Família',
        tipo: 'provento',
        codigos: ['101'],
        padroes: [/SALARIO\s*FAMI/i]
    },
    {
        id: 'insuficiencia_saldo',
        nome: 'Insuficiência de Saldo (Provento)',
        tipo: 'provento',
        codigos: ['246'],
        padroes: [/INSUFIC\.?\s*SALD/i]
    },
    {
        id: 'inss_folha',
        nome: 'INSS Folha Mensal',
        tipo: 'desconto',
        codigos: ['700'],
        padroes: [/^INSS$/i]
    },
    {
        id: 'inss_ferias',
        nome: 'INSS Férias',
        tipo: 'desconto',
        codigos: ['702'],
        padroes: [/INSS\s*FERIAS/i]
    },
    {
        id: 'irrf_folha',
        nome: 'IRRF Folha Mensal',
        tipo: 'desconto',
        codigos: ['728'],
        padroes: [/^IR$/i, /^IRRF$/i]
    },
    {
        id: 'irrf_ferias',
        nome: 'IRRF Férias',
        tipo: 'desconto',
        codigos: ['734'],
        padroes: [/IR\.?\s*FERIAS/i]
    },
    {
        id: 'adto_quinzenal',
        nome: 'Adiantamento Quinzenal',
        tipo: 'desconto',
        codigos: ['758'],
        padroes: [/ADTO\.?\s*QUINZEN/i]
    },
    {
        id: 'faltas',
        nome: 'Faltas',
        tipo: 'desconto',
        codigos: ['791'],
        padroes: [/^FALTAS/i]
    },
    {
        id: 'dsr_faltas',
        nome: 'Desconto DSR s/ Faltas',
        tipo: 'desconto',
        codigos: ['803'],
        padroes: [/DESCONTO\s*DSR/i]
    },
    {
        id: 'pensao_alimenticia',
        nome: 'Pensão Alimentícia',
        tipo: 'desconto',
        codigos: ['905', '906'],
        padroes: [/PENS\.?\s*ALIMENT/i]
    },
    {
        id: 'desc_insuficiencia',
        nome: 'Desconto Insuficiência de Saldo',
        tipo: 'desconto',
        codigos: ['936'],
        padroes: [/DESC\.?\s*INSUF/i]
    },
    {
        id: 'adiantamento_pgto',
        nome: 'Adiantamento Salarial (Provento)',
        tipo: 'provento',
        codigos: ['240'],
        padroes: [/^ADIANTAMENTO/i]
    },
    {
        id: 'prov_econsig',
        nome: 'Provisão eConsignado (Adiantamento)',
        tipo: 'desconto',
        codigos: ['877'],
        padroes: [/PROV\.?\s*ECONSIG/i]
    }
];

/**
 * Retorna o mapa de códigos customizados salvo no localStorage (ou objeto vazio).
 */
export function carregarMapeamentoCustomizado() {
    try {
        if (typeof localStorage === 'undefined') return {};
        const raw = localStorage.getItem(STORAGE_KEY_VERBAS);
        return raw ? JSON.parse(raw) : {};
    } catch {
        return {};
    }
}

/**
 * Salva o mapa de códigos customizados no localStorage.
 */
export function salvarMapeamentoCustomizado(mapa) {
    try {
        if (typeof localStorage === 'undefined') return;
        localStorage.setItem(STORAGE_KEY_VERBAS, JSON.stringify(mapa || {}));
    } catch {
        // Ignora erro de quota/privacidade
    }
}

/**
 * Mescla a configuração padrão com os códigos customizados do usuário.
 */
export function obterDefinicoesVerbas(customMap = {}) {
    return VERBAS_PADRAO.map((def) => {
        const custom = customMap[def.id];
        const codigosCustom = Array.isArray(custom)
            ? custom.map(c => String(c).trim()).filter(Boolean)
            : (typeof custom === 'string' && custom.trim()
                ? custom.split(',').map(c => c.trim()).filter(Boolean)
                : []);
        return {
            ...def,
            codigosAtivos: codigosCustom.length > 0 ? codigosCustom : def.codigos,
            usandoCustom: codigosCustom.length > 0
        };
    });
}

/**
 * Classifica uma verba (codigo + descricao) para um dos IDs lógicos.
 * Prioridade:
 *  1) Código customizado pelo usuário
 *  2) Código padrão TOTVS (evita colisão quando descrições são truncadas, ex: 322 "2A P.13 SAL.")
 *  3) Padrão semântico na descrição (fallback quando o código varia entre empresas)
 */
export function classificarVerba(verba, definicoes) {
    const codigo = String(verba?.codigo || '').trim().toUpperCase();
    const desc = String(verba?.descricao || '').trim();

    // 1. Código explicitamente configurado pelo usuário
    for (const def of definicoes) {
        if (def.usandoCustom && def.codigosAtivos.some(c => c.toUpperCase() === codigo)) {
            return def.id;
        }
    }

    // 2. Código padrão TOTVS
    for (const def of definicoes) {
        if (def.codigos.some(c => c.toUpperCase() === codigo)) {
            return def.id;
        }
    }

    // 3. Fallback semântico pela descrição (cobre códigos diferentes entre empresas)
    for (const def of definicoes) {
        if (def.excluirPadroes && def.excluirPadroes.some(rx => rx.test(desc))) {
            continue;
        }
        if (def.padroes && def.padroes.some(rx => rx.test(desc))) {
            return def.id;
        }
    }

    return null;
}
