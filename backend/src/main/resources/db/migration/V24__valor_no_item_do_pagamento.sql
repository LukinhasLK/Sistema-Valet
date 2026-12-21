-- Guarda em cada item o valor da diária no momento do pagamento. Depois de um estorno o valor da diária pode ser
-- corrigido na ficha, e o histórico do pagamento estornado precisa continuar mostrando o valor original.
-- Fica aceitando nulo de propósito: a versão anterior do sistema (se for preciso voltar) não preenche a coluna.
ALTER TABLE pagamento_manobrista_item ADD COLUMN valor NUMERIC(12, 2);
UPDATE pagamento_manobrista_item SET valor = (SELECT d.valor FROM diaria_a_pagar d WHERE d.id = pagamento_manobrista_item.diaria_id);
