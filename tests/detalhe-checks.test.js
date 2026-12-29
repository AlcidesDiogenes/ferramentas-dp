import { test } from 'node:test';
import assert from 'node:assert';
import { montarDetalheChecks } from '../js/totvs/conferencia/detalhe-checks.js';
import { auditarGper106PrimeiraParcela } from '../js/totvs/conferencia/modelos/gper106-13-1p-auditor.js';

const erro = (o) => ({ status: 'erro', mensagem: 'm', ...o });
const he = erro({ regra: 'Hora Extra (piso legal)', esperado: 77.91, encontrado: 70, diferenca: -7.91, detalhe: 'Abaixo do piso legal', provento: true });
const dsr = erro({ regra: 'DSR sobre Comissão', esperado: 242.31, encontrado: 210, diferenca: -32.31, detalhe: '1.260,00 × 5 ÷ 26', provento: true });
const ok = { regra: 'Salário Base Mensalista', status: 'ok', mensagem: 'Salário confere', esperado: 1, encontrado: 1, diferenca: 0 };
const txt = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('divergências viram linhas com pago, devido e diferença; total soma só provento a menor', () => {
    const inss = erro({ regra: 'INSS Folha (Progressivo / Teto / Faixas)', esperado: 100, encontrado: 90, diferenca: -10 });
    const t = txt(montarDetalheChecks([he, dsr, inss, ok]));
    assert.match(t, /Hora extra Abaixo do piso legal Por quê\? m 70,00 77,91 7,91 a menos/);
    assert.match(t, /DSR da comissão/);
    assert.match(t, /INSS Por quê\? m 90,00 100,00 10,00 a menos/);
    assert.match(t, /Total a complementar R\$ 40,22/);
});

test('pago a mais aparece como "a mais" e não entra no total', () => {
    const t = txt(montarDetalheChecks([erro({ regra: 'Salário Base Mensalista', esperado: 100, encontrado: 130, diferenca: 30, provento: true })]));
    assert.match(t, /30,00 a mais/);
    assert.doesNotMatch(t, /Total a complementar/);
});

test('alerta e erro sem diferença vão para "Para conferir", erros primeiro, sem tabela', () => {
    const h = montarDetalheChecks([
        { regra: 'Situação Especial (DEMITIDO)', status: 'alerta', mensagem: 'Colaborador demitido', diferenca: 0 },
        erro({ regra: 'Batimento Horizontal (Proventos - Descontos = Líquido)', mensagem: 'Proventos não batem', diferenca: 0 })
    ]);
    const t = txt(h);
    assert.match(t, /Para conferir Totais e líquido Erro Proventos não batem Demitido ou afastado Alerta Colaborador demitido/);
    assert.doesNotMatch(h, /<table|<details/);
});

test('corretos ficam recolhidos, com nomes curtos e parâmetros em linha menor', () => {
    const h = montarDetalheChecks([he, ok,
        { regra: 'Encargos Patronais Filial 01 (Emp 20% / Terc 5.8% / RAT 1.5%)', status: 'ok' }]);
    assert.match(h, /<details class="conf-ok">/);
    const t = txt(h);
    assert.match(t, /2 itens conferidos sem divergência/);
    assert.match(t, /Salário base Salário confere Encargos patronais Filial 01 · Emp 20% · Terc 5,8% · RAT 1,5%/);
    assert.doesNotMatch(h, /title=/);
});

test('tudo certo: resumo no singular, sem tabela', () => {
    const h = montarDetalheChecks([ok]);
    assert.doesNotMatch(h, /<table/);
    assert.match(txt(h), /Tudo certo: 1 item conferido/);
});

test('nome desconhecido é mantido; conta não quebra no meio dos termos', () => {
    const h = montarDetalheChecks([erro({ regra: 'Regra Nova', detalhe: '1.260,00 × 5 repousos ÷ 26 dias úteis', esperado: 2, encontrado: 1, diferenca: -1 })]);
    assert.match(h, /Regra Nova/);
    assert.match(h, /5\u00a0repousos/);
    assert.match(h, /26\u00a0dias\u00a0úteis/);
});

test('lista vazia não gera nada e texto do PDF é escapado', () => {
    assert.strictEqual(montarDetalheChecks([]), '');
    assert.doesNotMatch(montarDetalheChecks([erro({ regra: '<img src=x>', mensagem: '"><script>', esperado: 2, encontrado: 1, diferenca: -1 })]), /<img|<script/);
});

test('avos, totais e salário do cadastro não aparecem como pago/devido', () => {
    const h = montarDetalheChecks(['Avos de 13º Salário', 'Batimento Horizontal', 'Salário Base Contratual (Mensalista)']
        .map((regra) => erro({ regra, mensagem: 'conferir ' + regra, esperado: 12, encontrado: 11, diferenca: -1 })));
    assert.doesNotMatch(h, /<table/);
    assert.match(txt(h), /conferir Avos de 13º Salário/);
});

test('saída real da 1ª parcela do 13º tem nome e diferença em cada item', () => {
    const res = auditarGper106PrimeiraParcela({ colaboradores: [{ matricula: '900001', nome: 'PESSOA FICTICIA', salario: 2000, proventos: [], descontos: [], verbas: [], basesMap: {}, bases: {}, totaisInformados: { totalProventos: 0, totalDescontos: 0, liquido: 0 } }] });
    for (const c of res.colaboradores[0].checks) {
        assert.ok(c.regra, 'sem nome');
        assert.ok(Number.isFinite(c.diferenca), c.regra);
    }
});
