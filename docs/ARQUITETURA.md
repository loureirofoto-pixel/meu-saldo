# Arquitetura

O Meu Saldo é um aplicativo à parte. Não usa o banco, a tela nem o endereço do Konfya, do Agrotrato, do financeiro do posto ou do AgroCapital.

O endereço público é https://loureirofoto-pixel.github.io/meu-saldo/ . O GitHub Pages entrega só os arquivos da tela, em HTTPS. O celular guarda o banco e não há servidor no meio. O Meu Saldo usa HTML, CSS e JavaScript, sem etapa de compilação.

```
tela (index.html, css, js)
  → regras em js/finance.js
    → IndexedDB neste aparelho
```

O LocalStorage guarda só tema, ambiente (real ou demonstração) e a data do último backup.

Dinheiro é inteiro em centavos. Cada registro tem identificador único. A versão do arquivo de backup é 1. Uma atualização da página não apaga o IndexedDB.

O Service Worker guarda os arquivos da tela para abrir sem internet. Ele não envia lançamento para lugar nenhum.

A demonstração usa o banco `meu-saldo-demo`. Os dados reais usam `meu-saldo`.
