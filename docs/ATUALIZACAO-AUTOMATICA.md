# Atualização automática

## Como uma versão nova chega ao computador da emissora

1. Uma mudança entra no `main` (merge de pull request ou push).
2. O workflow **Santtos TV QA** roda os testes.
3. Se a QA passar, o workflow **Automatic Windows release** gera o instalador,
   instala e testa o programa num Windows limpo e publica a release
   `v<maior>.<menor>.<número da execução>` com o arquivo `latest.yml`.
4. O SanTTos instalado procura atualização ao abrir e a cada 30 minutos.
   Quando encontra, baixa em segundo plano e mostra o progresso no canto
   inferior direito. O PROGRAM continua no ar durante o download.
5. Com o download pronto, o aviso mostra **Instalar e reiniciar**. Ao clicar,
   o SanTTos pede confirmação, encerra o PROGRAM com segurança, instala sem
   janelas e abre de novo sozinho.
6. Se ninguém clicar, a atualização é instalada quando o programa for fechado
   normalmente, e a próxima abertura já usa a versão nova.

Mudanças só em documentação não geram release, porque não disparam a QA.

## Regras de segurança do sinal

- Nada é instalado enquanto o PROGRAM está no ar sem a ação do operador.
- Um reinício de recuperação feito pelo próprio SanTTos não instala a
  atualização, para não competir com o instalador.
- Um commit que já foi superado por outro mais novo no `main` não é publicado.
- Sem internet, o SanTTos segue funcionando e tenta de novo na próxima verificação.

## Primeira instalação

Versões anteriores a esta não têm o atualizador. Instale uma vez, manualmente,
a primeira release automática; a partir dela as próximas chegam sozinhas.

## Limitações

- O instalador não tem assinatura digital (Authenticode). A integridade do
  download é conferida pelo hash SHA-512 do `latest.yml`, mas a origem depende
  da segurança da conta do GitHub. Com um certificado de assinatura, o
  atualizador também passa a conferir o editor.
- O download usa a mesma conexão das saídas SRT. Quando há blockmap da versão
  anterior, só as partes alteradas são baixadas.
