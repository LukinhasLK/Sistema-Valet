package com.parkflash.google;

/** Os dois tipos de item publicados no Google: tabela, prefixo do ID estável e rota do link no sistema. */
public enum TipoItemAgenda {
    EVENTO("evento", "parkflashevento", "/app/eventos"),
    ESCALA("escala", "parkflashescala", "/app/escalas");

    public final String tabela;
    private final String prefixoId;
    public final String rota;

    TipoItemAgenda(String tabela, String prefixoId, String rota) {
        this.tabela = tabela;
        this.prefixoId = prefixoId;
        this.rota = rota;
    }

    /**
     * ID do evento no Google. O Google só aceita base32hex minúsculo (a-v e 0-9), de 5 a 1024 caracteres;
     * "parkflashevento" e "parkflashescala" só usam letras até "v", então "prefixo + id numérico" é válido.
     * É estável: o mesmo item sempre gera o mesmo ID, o que torna o reenvio idempotente.
     */
    public String idGoogle(long id) {
        return prefixoId + id;
    }
}
