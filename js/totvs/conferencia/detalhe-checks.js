// Detalhe do colaborador: divergências em tabela (pago, devido, diferença), avisos
// sem valor em "Para conferir" e itens corretos recolhidos. Sem DOM, para ser testável.

const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const moeda = (v) => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const centavos = (v) => Math.round((Number(v) || 0) * 100);

// Nomes curtos só para a tela (os relatórios exportados mantêm o nome completo).
// A ordem importa: o primeiro prefixo que casar vence.
const ROTULOS = [
    ['Batimento', 'Totais e líquido'],
    ['Salário Base Mensalista', 'Salário base'],
    ['Salário Horista', 'Horas e DSR'],
    ['Salário Base na Competência', 'Salário no mês'],
    ['Salário Base Contratual', 'Salário do contrato'],
    ['Hora Extra', 'Hora extra'],
    ['DSR sobre Comissão', 'DSR da comissão'],
    ['DSR sobre Hora Extra', 'DSR da hora extra'],
    ['Desconto de Adiantamento', 'Adiantamento'],
    ['Cálculo do Adiantamento', 'Adiantamento'],
    ['Desconto Provisão eConsignado', 'eConsignado'],
    ['INSS 13º', 'INSS 13º'],
    ['INSS', 'INSS'],
    ['IRRF Férias', 'IRRF férias'],
    ['IRRF 13º', 'IRRF 13º'],
    ['IRRF', 'IRRF'],
    ['FGTS 13º', 'FGTS 13º'],
    ['FGTS Rescisório', 'FGTS rescisório'],
    ['FGTS', 'FGTS'],
    ['Encargos Patronais', 'Encargos patronais'],
    ['Insuficiência de Saldo', 'Saldo insuficiente'],
    ['Desconto de Insuficiência', 'Saldo do mês anterior'],
    ['Desconto de Faltas', 'Faltas e DSR'],
    ['Situação Especial', 'Demitido ou afastado'],
    ['Avos de 13º', 'Avos de 13º'],
    ['Cálculo Parcela Fixa', 'Parcela fixa'],
    ['Médias 13º', 'Médias do 13º'],
    ['Médias de Variáveis', 'Médias variáveis'],
    ['Desconto 1ª Parcela', 'Desconto da 1ª parcela'],
    ['Coerência', 'Coerência da 1ª parcela'],
    ['Elegibilidade', 'Direito (15 dias)'],
    ['Avos e Percentual', 'Avos e percentual'],
    ['Médias 1ª Parcela', 'Médias da 1ª parcela'],
    ['Isenção de INSS', 'INSS e IRRF isentos']
];

function rotular(regra) {
    const nome = String(regra ?? '');
    const curto = ROTULOS.find(([prefixo]) => nome.startsWith(prefixo))?.[1];
    if (!curto) return { nome, extra: '' };
    // Filial e percentuais saem do nome e vão para a linha menor.
    const filial = nome.match(/Filial (\S+)/)?.[0];
    const parametros = nome.match(/\((.*)\)/)?.[1];
    let extra = '';
    if (curto === 'Encargos patronais') {
        extra = [filial, ...(parametros ? parametros.split(' / ') : [])]
            .filter(Boolean).join(' · ').replace(/(\d)\.(\d)/g, '$1,$2');
    } else if (curto === 'IRRF' || curto === 'IRRF 13º' || curto.startsWith('FGTS') && !curto.includes('resc')) {
        extra = parametros || '';
    }
    return { nome: curto, extra };
}

// Regras que não comparam pagamento (avos, totais do relatório, base do cadastro):
// "Pago/Devido" seria rótulo errado, então vão com a mensagem para "Para conferir".
const SEM_PAGAMENTO = /^(Avos|Batimento|Salário Base Contratual)/;

// Só há o que comparar em valores quando é erro de pagamento e a diferença não é zero.
const temValores = (c) => c.status === 'erro' && centavos(c.diferenca) !== 0 && !SEM_PAGAMENTO.test(c.regra);

const porque = (c, titulo = 'Por quê?') =>
    `<details class="conf-porque"><summary>${titulo}</summary><div class="conf-div-sub">${esc(c.mensagem)}</div></details>`;

const inseparavel = (s) => s.replace(/(\d) repousos/g, '$1\u00a0repousos').replace(/(\d) dias úteis/g, '$1\u00a0dias\u00a0úteis');

const celula = (rotulo, valor, classe = '') =>
    `<td role="cell" class="conf-div-num${classe}" data-rotulo="${rotulo}">${valor}</td>`;

function linha(c) {
    const { nome, extra } = rotular(c.regra);
    const sub = (c.detalhe ? `<div class="conf-div-sub">${esc(inseparavel(c.detalhe))}</div>` : '') + porque(c);
    const dif = centavos(c.diferenca);
    return `<tr role="row">
        <th role="rowheader" scope="row">${esc(nome)}${extra ? `<div class="conf-div-sub">${esc(extra)}</div>` : ''}${sub}</th>
        ${celula('Pago', moeda(c.encontrado))}
        ${celula('Devido', moeda(c.esperado))}
        ${celula('Diferença', `${moeda(Math.abs(dif) / 100)}\u00a0${dif < 0 ? 'a\u00a0menos' : 'a\u00a0mais'}`, ' conf-div-dif')}
    </tr>`;
}

function tabela(linhas) {
    // Total apenas do que falta pagar ao colaborador (verbas de provento).
    const falta = linhas
        .filter((c) => c.provento && centavos(c.diferenca) < 0)
        .reduce((soma, c) => soma - centavos(c.diferenca), 0);
    const coluna = (nome, classe = '') => `<th role="columnheader" scope="col"${classe}>${nome}</th>`;
    const num = ' class="conf-div-num"';
    return `<table class="conf-div-tabela" role="table">
        <caption class="conf-oculto">Divergências</caption>
        <thead role="rowgroup"><tr role="row">${coluna('Divergência')}${coluna('Pago', num)}${coluna('Devido', num)}${coluna('Diferença', num)}</tr></thead>
        <tbody role="rowgroup">${linhas.map(linha).join('')}</tbody>
        ${falta ? `<tfoot role="rowgroup"><tr role="row"><th role="rowheader" scope="row" colspan="3">Total a complementar</th><td role="cell" class="conf-div-num conf-div-dif">R$\u00a0${moeda(falta / 100)}</td></tr></tfoot>` : ''}
    </table>`;
}

function avisos(itens) {
    const ordenados = [...itens].sort((a, b) => (a.status === 'erro' ? 0 : 1) - (b.status === 'erro' ? 0 : 1));
    return `<section class="conf-aviso"><h4>Para conferir</h4><ul role="list">${ordenados.map((c) => {
        const erro = c.status === 'erro';
        return `<li><strong>${esc(rotular(c.regra).nome)}</strong> <span class="conf-badge conf-badge--${erro ? 'erro' : 'alerta'}">${erro ? 'Erro' : 'Alerta'}</span><p>${esc(c.mensagem)}</p></li>`;
    }).join('')}</ul></section>`;
}

function corretos(itens, semProblemas) {
    const n = itens.length;
    const palavra = n === 1 ? 'item conferido' : 'itens conferidos';
    const resumo = semProblemas ? `Tudo certo: ${n} ${palavra}` : `${n} ${palavra} sem divergência`;
    return `<details class="conf-ok"><summary><span aria-hidden="true">✓</span> ${resumo}</summary><ul role="list">${itens.map((c) => {
        const { nome, extra } = rotular(c.regra);
        const rotulo = `${esc(nome)}${extra ? ` <small>${esc(extra)}</small>` : ''}`;
        return `<li>${c.mensagem ? porque(c, rotulo) : rotulo}</li>`;
    }).join('')}</ul></details>`;
}

export function montarDetalheChecks(checks = []) {
    const problemas = checks.filter((c) => c.status !== 'ok');
    const comValor = problemas.filter(temValores);
    const semValor = problemas.filter((c) => !temValores(c));
    const certos = checks.filter((c) => c.status === 'ok');
    const html = (comValor.length ? tabela(comValor) : '')
        + (semValor.length ? avisos(semValor) : '')
        + (certos.length ? corretos(certos, !problemas.length) : '');
    return html ? `<div class="conf-div">${html}</div>` : '';
}
