# Meu Saldo

Controle financeiro pessoal. Os lançamentos ficam no aparelho de quem usa.

Slogan: Seu dinheiro, suas escolhas, seu futuro.

Este aplicativo não faz parte do Konfya, do Agrotrato, do financeiro do posto nem do AgroCapital. A pasta é `meu-saldo`.

## Endereço

https://loureirofoto-pixel.github.io/meu-saldo/

A página é só o aplicativo. O saldo, os lançamentos e o backup ficam no aparelho de quem abre.

## Como abrir

Na pasta `meu-saldo`:

```
npm test
npx --yes serve -p 5190 .
```

No computador, a cópia local abre em http://127.0.0.1:5190

No celular, abra o endereço de cima. Depois da primeira abertura, a tela funciona sem internet. No Android, use “Adicionar à tela inicial”. No iPhone, no Safari, use “Adicionar à Tela de Início”.

O AgroCapital também é uma página instalável, com o banco no aparelho e sem servidor obrigatório. O Meu Saldo segue essa ideia, em arquivos estáticos, sem o Vite e sem o banco do AgroCapital.
