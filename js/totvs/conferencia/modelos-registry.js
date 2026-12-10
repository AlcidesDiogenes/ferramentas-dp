// js/totvs/conferencia/modelos-registry.js
/**
 * Registro central de modelos de relatórios TOTVS suportados pela ferramenta.
 * Facilita a adição futura de novos modelos (Folha Mensal, Adiantamento, etc.)
 * mantendo a mesma interface de entrada, auditoria e exibição.
 */

export const MODELOS_RELATORIO = [
    {
        id: 'gper106-folha-mensal',
        nome: 'Folha de Pagamento Mensal',
        descricao: 'Conferência completa da folha mensal (salário contratual/horista, adiantamento quinzenal, INSS progressivo folha+férias, IRRF legal x simplificado com pensão e redução, FGTS 8%/2%, encargos por filial, insuficiência de saldo, faltas, férias e demitidos).',
        status: 'disponivel',
        aceitaComplementar: false
    },
    {
        id: 'gper106-adiantamento',
        nome: 'Adiantamento Salarial',
        descricao: 'Conferência de adiantamento salarial (aviso automático para colaboradores com menos de 15 dias trabalhados no mês, cálculo proporcional e integral, provisão eConsignado e batimento J62).',
        status: 'disponivel',
        aceitaComplementar: false
    },
    {
        id: 'gper106-13-1p',
        nome: '1ª Parcela / Adiantamento do 13º Salário',
        descricao: 'Conferência do adiantamento da 1ª parcela do 13º salário (avos até dezembro × % adiantamento, parcela fixa, médias proporcionais com cruzamento opcional SIGA/GPER080, isenção de INSS/IRRF e FGTS 8%/2%).',
        status: 'disponivel',
        aceitaComplementar: true
    },
    {
        id: 'gper106-13-2p',
        nome: '2ª Parcela do 13º Salário',
        descricao: 'Conferência completa da folha analítica de 2ª parcela do 13º (proventos, médias, adiantamento, INSS progressivo, IRRF legal x simplificado, FGTS 8%/2%, encargos e maternidade), com cruzamento opcional do demonstrativo de médias (SIGA/GPER080).',
        status: 'disponivel',
        aceitaComplementar: true,
        labelPrincipal: 'Folha Analítica 2ª Parcela 13º (SIGA/GPER106 — PDF)',
        labelComplementar: 'Demonstrativo de Médias 13º (SIGA/GPER080 — PDF opcional)'
    }
];

export function obterModeloPorId(id) {
    return MODELOS_RELATORIO.find(m => m.id === id) || MODELOS_RELATORIO[0];
}
