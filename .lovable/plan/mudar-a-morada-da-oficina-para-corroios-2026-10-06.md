# Mudar a morada da oficina para Corroios

Nova morada confirmada no Google Maps: **R. Álvaro Ferreira Alves 17A, 2855-591 Corroios, Portugal**
Coordenadas: 38.6265367, -9.1515507 (ROOFTOP).

## O que muda

Substituir todas as ocorrências do endereço antigo ("Praceta José Sebastião e Silva 18, Seixal") pela nova morada, e as referências de zona ("no Seixal") por "em Corroios", conforme escolha do utilizador. Sites afetados:

### 1. src/routes/index.tsx
- Meta tags da rota: title, description, og:title, og:description (linha ~41-50) — "Seixal" → "Corroios".
- Secção CONTACTO (~linha 653): título grande "Praceta José Sebastião e Silva 18." → "R. Álvaro Ferreira Alves 17A, Corroios."
- Campo "Morada" (~linha 695): novo endereço.
- Botão "Como chegar" (~linha 702): link de direções do Google Maps para o novo endereço.
- Mapa embebido (~linha 714): iframe `maps?q=...&output=embed` passa a usar o novo endereço.

### 2. src/routes/__root.tsx
- JSON-LD (schema.org AutoRepair): `streetAddress` → "R. Álvaro Ferreira Alves 17A", `addressLocality` → "Corroios", adicionar `postalCode: "2855-591"`, `addressRegion: "Setúbal"`; `geo` → 38.6265367 / -9.1515507; `@id`/`url` permanecem.
- Meta tags da raiz (title, description, og/twitter) — "Seixal" → "Corroios".

### 3. src/routes/api/chat.ts
- Prompt do assistente (linhas 8 e 14): zona e morada novas.

### 4. src/routes/privacidade.tsx
- Linha 32: morada no texto legal.

## Verificação
- Pesquisar `Seixal|Praceta|Sebastião` em `src/` — não devem restar ocorrências com a morada antiga.
- Conferir no preview que o mapa da secção de contactos mostra o novo endereço e que o título/metadados dizem Corroios.
