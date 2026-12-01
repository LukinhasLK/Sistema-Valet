package com.parkflash.web.dto;

import com.parkflash.dominio.Turno;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

/** Correção da data (e, se enviado, do turno) de uma ficha lançada com a data errada. */
public record CorrecaoDataRequest(@NotNull LocalDate data, Turno turno,
                                  @NotBlank @Size(min = 10, max = 300) String motivo) {
}
