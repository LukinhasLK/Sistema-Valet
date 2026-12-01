-- Google Calendar em tempo real (mão única Park Flash -> Google), uma agenda por unidade.
-- Escolha: colunas nas próprias tabelas em vez de uma tabela de fila. Há só dois tipos de item, o estado
-- do envio fica ao lado do dado e o reenvio é um SELECT simples nos itens com google_pendente = TRUE.
ALTER TABLE unidade ADD COLUMN google_calendar_id VARCHAR(255);

ALTER TABLE evento ADD COLUMN google_event_id VARCHAR(255);
ALTER TABLE evento ADD COLUMN google_calendar_publicado VARCHAR(255);
ALTER TABLE evento ADD COLUMN google_pendente BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE escala ADD COLUMN google_event_id VARCHAR(255);
ALTER TABLE escala ADD COLUMN google_calendar_publicado VARCHAR(255);
ALTER TABLE escala ADD COLUMN google_pendente BOOLEAN NOT NULL DEFAULT FALSE;
