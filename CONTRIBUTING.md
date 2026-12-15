# Contribuindo / Contributing

Obrigado pelo interesse no SanTTos Playout! Contribuicoes sao bem-vindas:
correcoes, testes, documentacao, traducoes e relatos de uso em bancada.

Thanks for your interest! Issues and pull requests are welcome in Portuguese
or English.

## Antes de comecar

1. Abra uma *issue* descrevendo o problema ou a proposta, principalmente para
   mudancas no motor de playout, NDI/OMT ou persistencia.
2. Faca um *fork* e crie um branch a partir de `main`.

## Ambiente de desenvolvimento

Requisitos: Windows x64, Node.js 24 e npm.

```powershell
npm ci
npm test
npm run dev
```

O NDI nativo exige o SDK oficial; veja o [README](README.md).

## Regras para pull requests

- `npm test` precisa passar. Inclua ou ajuste testes em `scripts/test-*.js`
  para o comportamento alterado.
- Mantenha cada PR focado em um assunto e descreva como foi testado
  (automatizado e, se aplicavel, em bancada com video real).
- Nao envie binarios, bancos de dados, logs ou dados de clientes.
- Mudancas que afetam o sinal no ar (playout, decodificacao, audio, saidas)
  devem explicar o risco e como reverter.

Ao contribuir, voce concorda que sua contribuicao sera licenciada sob a
[licenca MIT](LICENSE) do projeto e segue o
[Codigo de Conduta](CODE_OF_CONDUCT.md).
