# Ferramentas DP

O **Ferramentas DP** é uma plataforma desenvolvida para centralizar, automatizar e otimizar rotinas administrativas, fiscais e de Departamento Pessoal. O projeto foca em reatividade, conformidade com a legislação trabalhista e eficiência no manuseio de dados (planilhas e PDFs).

## 🚀 Sobre o Desenvolvimento
Este projeto é um exemplo de **desenvolvimento assistido por IA**. Todo o código, arquitetura de componentes, lógica de cálculo baseada na CLT e estilização foram desenvolvidos em colaboração direta com Inteligência Artificial, garantindo uma estrutura modular, escalável e de fácil manutenção.

## 🛠️ Tecnologias Utilizadas
- **Frontend:** HTML5, CSS3 (Modular e Responsivo), JavaScript (ES6+).
- **Processamento de Dados:** [SheetJS](https://sheetjs.com/) (para manipulação de planilhas).
- **Geração de PDF:** [pdfMake](http://pdfmake.org/) (para espelhos de ponto e relatórios).
- **Arquitetura:** Design System próprio focado em usabilidade profissional.

## 📂 Funcionalidades Principais
- **Sistemas (Domínio & TOTVS / Protheus):** Hub unificado de integrações e utilitários para sistemas de folha e ERP, reunindo as ferramentas do sistema Domínio (afastamentos, programação de férias, importação TXT e análise de XML), a **Conferência de Folha TOTVS** (arquitetura extensível para múltiplos relatórios `SIGA/GPER106` — **2ª Parcela do 13º Salário** com cruzamento opcional de médias `SIGA/GPER080`, **Folha Mensal** multi-filial e **Adiantamento Salarial** — com identificação automática de PDFs, detecção de encargos por filial, mapeamento configurável de verbas e auditoria via `calculos-folha.js`), a **Análise de Fechamento**, a **Análise de FGTS e Consignado — Sistema (TOTVS Protheus) × FGTS Digital** (separação visual por origem entre relatórios internos do Protheus — Folha Analítica GPER106 e Conferência de FGTS/RE — e Detalhe da Guia FGTS e Consignado do Portal FGTS Digital, listagens recolhidas por padrão, detecção automática de rotação de página PDF via `viewport.transform`, abatimento de desligados e encargos, e exportação completa em `.xlsx` e `.pdf`) e o **Rateio do FGTS por CNPJ**.
- **Gestão de Jornada:** Importação de planilhas, cálculo automático de horas extras, adicionais noturnos e apuração de folgas.
- **Simuladores de Cálculos:** Ferramentas para cálculos de Pró-labore, INSS, IRRF, Férias, Rescisão, Comparador Multicenários, Cota de Aprendiz e **Multa de Estabilidade Provisória** (`estabilidade-provisoria.html` — indenização substitutiva com comparativo entre Base Comercial de 30 dias e Dias Corridos, apuração mês a mês de avos, ajustes de CCT para reflexos/FGTS/médias, checklist do TRCT, alertas legais das Súmulas 348 e 396 do TST e exportação em PDF minimalista via `pdfMake`).
- **Auditoria:** Mapeamento de afastamentos e análise de passivos fiscais via PDF.

## 📱 Responsividade
O sistema é totalmente adaptável, oferecendo uma interface limpa em desktops (blocos lado a lado) e uma navegação otimizada em dispositivos móveis (listas verticais para melhor legibilidade).

## 📝 Licença
Este é um projeto de código aberto, focado em agilizar o dia a dia do profissional de Administração e Departamento Pessoal.

---
*Desenvolvido com o suporte de Inteligência Artificial.*
