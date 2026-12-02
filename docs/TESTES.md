# Testes — 2 de dezembro de 2026

Os cálculos rodaram com `npm test` na pasta `meu-saldo`. Doze provas passaram.

| Prova | Resultado |
|---|---|
| Receitas previstas somam R$ 3.280,00 | passou |
| Despesas previstas somam R$ 2.530,00 | passou |
| Resultado teórico R$ 750,00 | passou |
| Previsão não vira lançamento nem saldo | passou |
| Receita, despesa, correção e exclusão | passou |
| Saldo acompanha o lançamento | passou |
| Estouro de gasolina e aluguel fixo sem alerta precoce | passou |
| Limite do dia reserva contas e meta, sem tratar receita futura como disponível | passou |
| Saldo, inclusive negativo, passa para o mês seguinte | passou |
| Vale-alimentação separado do dinheiro livre | passou |
| Parcela de cartão não duplica quando a fatura é paga | passou |
| Conta recorrente não paga duas vezes | passou |
| Pagamento de dívida não entra como consumo | passou |
| Backup inválido é recusado e a versão 1 preserva os lançamentos | passou |
| Compra que deixa o saldo negativo não é recomendada | passou |
| Último dia do mês divide por 1 | passou |

A tela foi aberta em http://127.0.0.1:5190.

No navegador deste computador: primeiro uso com o nome Ana, R$ 200,00 no dinheiro e R$ 50,00 no vale. O salário de R$ 400,00 entrou no saldo, que foi para R$ 600,00. Um gasto de R$ 20,00 em alimentação, depois do aviso de que passava do limite do dia, deixou o saldo em R$ 580,00. Com a rede desligada, a mesma tela abriu de novo e os números continuaram lá.

Android e iPhone: abrir este endereço no celular e usar “Adicionar à tela inicial”. O aviso de que os dados ficam no aparelho está na tela de segurança.
