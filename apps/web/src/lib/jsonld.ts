/**
 * JSON-LD seguro para <script type="application/ld+json">: escapa "<" (um título de produto vindo da loja
 * com "</script>" fecharia a tag e injetaria HTML) e os separadores de linha U+2028/U+2029.
 */
const BS = String.fromCharCode(92); // barra invertida
const LS = String.fromCharCode(0x2028);
const PS = String.fromCharCode(0x2029);

export const toJsonLd = (data: unknown) =>
  JSON.stringify(data)
    .split("<").join(`${BS}u003c`)
    .split(LS).join(`${BS}u2028`)
    .split(PS).join(`${BS}u2029`);
