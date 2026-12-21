-- Permissões configuráveis por perfil (editadas só pelo Proprietário). Uma linha por perfil configurável.
-- Proprietário sempre tem tudo e Sócio não é afetado: nenhum dos dois entra aqui.
-- dias_fichas_passadas: NULL = sem limite; 0 = só hoje; N = hoje e os N dias anteriores.
CREATE TABLE permissao_perfil (
    perfil VARCHAR(20) PRIMARY KEY CHECK (perfil IN ('GERENTE', 'OPERADOR')),
    dias_fichas_passadas INT CHECK (dias_fichas_passadas IS NULL OR (dias_fichas_passadas >= 0 AND dias_fichas_passadas <= 365)),
    ver_valores BOOLEAN NOT NULL,
    ver_painel_relatorios BOOLEAN NOT NULL,
    pagar_manobristas BOOLEAN NOT NULL,
    editar_fichas BOOLEAN NOT NULL
);

-- Valores iniciais = comportamento de antes da migração (nada muda no deploy).
INSERT INTO permissao_perfil (perfil, dias_fichas_passadas, ver_valores, ver_painel_relatorios, pagar_manobristas, editar_fichas) VALUES
    ('GERENTE', NULL, TRUE, TRUE, TRUE, TRUE),
    ('OPERADOR', NULL, TRUE, FALSE, FALSE, FALSE);
