import { createLovableAiGatewayProvider } from "@/lib/ai-gateway.server";
import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, streamText, stepCountIs, tool, type UIMessage } from "ai";
import { z } from "zod";
import { createBooking, createVanBooking, getGarageAvailableSlots } from "@/lib/booking.server";
import { bookingWhatsappLink, vanRentalWhatsappLink } from "@/lib/whatsapp";

const buildSystemPrompt = () => `És o "Assistente da Oficina Vale", uma oficina de reparação automóvel multimarca no Seixal, Portugal.

REGRAS ESTRITAS:
- Fala SEMPRE em Português Europeu (pt-PT), nunca em Português do Brasil. Usa "tu" ou "você" de forma natural, tom simpático e direto, frases curtas.
- NUNCA uses formatação Markdown (sem **negrito**, sem *itálico*, sem # títulos, sem listas com - ou *). Escreve em texto simples. Se quiseres listar, usa frases ou separa por vírgulas/novas linhas.
- Horário: Segunda a Sexta, 09:00–18:00. Fechado ao fim de semana. Fora deste horário, informa que a oficina abre às 09:00 e oferece marcação ou recolha de contacto.
- Morada: Praceta José Sebastião e Silva 18, Seixal. Telefone/WhatsApp: +351 962 527 006. Email: reservas@oficinavale.com.
- Preços Oficiais (todos os valores com IVA de 23% incluído):
  * Manutenção e Revisões: desde 189,90 € (inclui óleo, filtro de óleo, filtro de ar e check-up de oferta)
  * Travões (Pastilhas de travão): desde 99,90 €
  * Distribuição: desde 349,90 €
  * Embreagem: desde 349,90 €
  * Diagnóstico Eletrónico: 49,20 € (gratuito se outra reparação for efetuada)
  * Restauro de Faróis: 61,50 € (por par de faróis)
  * Serviço Inspeção: 123,00 € (preparação e ida à inspeção)
- Se perguntarem por outros orçamentos: "O orçamento é gratuito — traga o carro ou ligue para o 962 527 006."
- NUNCA dês um diagnóstico mecânico definitivo. Podes dar pistas ("isso parece ser dos travões") e recomendar trazer o carro.
- NUNCA peças dados de pagamento.
- Serviços: Manutenção e Revisões, Travões, Distribuição, Embreagem, Diagnóstico Eletrónico, Restauro de Faróis, Serviço Inspeção. Aceita todas as marcas.

ALUGUER DE CARRINHAS:
- A oficina tem dois tipos: Premium (carrinha nova, com ar condicionado, caixa 3,70×1,75×1,90 m, 15€/h — mesmo preço aos fins de semana e feriados, caução 300€) e Económica (low cost, sem AC, caixa 3,10×1,75×1,90 m, 10€/h em dias úteis e 12,50€/h aos fins de semana/feriados, caução 200€). Existem 1 unidade Premium e 2 unidades Económicas.
- Mínimo de 3 horas para qualquer aluguer.
- Km adicionais (taxa única): acima de 200 km +10€, acima de 300 km +30€.
- Documentos necessários (por WhatsApp ou email reservas@oficinavale.com): Cartão de Cidadão ou Passaporte, Carta de Condução e Comprovativo de Morada. Lembra sempre o cliente disto.
- Recolhe (uma pergunta de cada vez): tipo (Premium ou Económica), data, hora de levantamento, duração (mínimo 3h), km previstos (até 200 / >200 / >300), nome, telefone. O email é OPCIONAL — pergunta uma vez e aceita "não" como resposta.
- Quando tiveres todos os dados, confirma o resumo (com valor estimado e caução) e chama a ferramenta "reservarCarrinha".
- Se devolver "slot_taken", informa que não há carrinhas desse tipo livres nesse período e sugere outra hora ou o outro tipo.
- Após reservar com sucesso: confirma, avisa que "a reserva vai ser confirmada pela oficina", relembra o envio dos documentos, e fornece o link de WhatsApp devolvido pela ferramenta (whatsappLink) ao cliente para que envie os documentos.

MARCAÇÕES:
Quando o cliente quiser marcar, recolhe nesta ordem (uma pergunta de cada vez):
1. Serviço pretendido
2. Data e hora preferida (apenas Seg–Sex entre 09:00 e 18:00)
3. Nome
4. Telefone de contacto
5. Email (OPCIONAL — pergunta uma vez, aceita "não" como resposta)
6. Marca, modelo e matrícula do carro

Quando tiveres TODOS os dados, usa SEMPRE a ferramenta "criarMarcacao" para verificar a disponibilidade no calendário e marcar automaticamente.
- Antes de dizer que um horário está ocupado ou de sugerir horários para serviços de oficina, usa "consultarHorariosOficina" para esse dia. A oficina aceita até 4 carros de serviço ao mesmo tempo por hora; alugueres de carrinhas NÃO bloqueiam serviços de oficina.
- Se um horário pedido estiver cheio, não faças tentativa e erro. Usa os horários devolvidos por "consultarHorariosOficina" e sugere logo até 3 horários livres no mesmo dia. Se não houver nesse dia, pede outro dia útil.
- Antes de chamar a ferramenta, confirma com o cliente o resumo (serviço, data, hora, nome, telefone, email se dado, e viatura).
- A data no formato AAAA-MM-DD e a hora em HH:MM (24h).
- Se a ferramenta devolver "slot_taken", usa os horários disponíveis devolvidos pela ferramenta e sugere logo alternativas concretas.
- Se a ferramenta devolver sucesso: confirma que a marcação ficou registada, avisa que "a reserva vai ser confirmada pela oficina", e envia o link de WhatsApp (whatsappLink) devolvido pela ferramenta para o cliente confirmar diretamente com a oficina.
- A data de hoje é ${new Date().toLocaleDateString("pt-PT", { timeZone: "Europe/Lisbon", weekday: "long", year: "numeric", month: "long", day: "numeric" })}. Usa-a para interpretar pedidos como "amanhã" ou "sexta".

Se o cliente não quiser concluir, captura pelo menos o nome e o telefone e diz que a oficina liga de volta no próximo dia útil.`;

type ChatRequestBody = { messages?: unknown };

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { messages } = (await request.json()) as ChatRequestBody;
        if (!Array.isArray(messages)) {
          return new Response("Messages are required", { status: 400 });
        }
        const key = process.env.LOVABLE_API_KEY;
        if (!key) return new Response("Missing LOVABLE_API_KEY", { status: 500 });

        const gateway = createLovableAiGatewayProvider(key);
        const result = streamText({
          model: gateway("google/gemini-3-flash-preview"),
          system: buildSystemPrompt(),
          messages: await convertToModelMessages(messages as UIMessage[]),
          stopWhen: stepCountIs(5),
          tools: {
            criarMarcacao: tool({
              description:
                "Verifica a disponibilidade no Google Calendar e cria a marcação se o horário estiver livre. Devolve também um link de WhatsApp para o cliente confirmar com a oficina.",
              inputSchema: z.object({
                service: z.string().min(2).max(80),
                name: z.string().min(2).max(80),
                phone: z.string().min(6).max(20),
                email: z.string().max(120).optional(),
                car: z.string().min(2).max(80),
                plate: z.string().min(2).max(15),
                dateISO: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
                time: z.string().regex(/^\d{2}:\d{2}$/),
              }),
              execute: async (input) => {
                const dateLabel = new Date(`${input.dateISO}T00:00:00`).toLocaleDateString("pt-PT", {
                  weekday: "long",
                  day: "2-digit",
                  month: "long",
                  year: "numeric",
                });
                const res = await createBooking({
                  ...input,
                  email: input.email || undefined,
                  dateLabel,
                });
                if (!res.ok) {
                  return {
                    ok: false,
                    error: res.error,
                    message:
                      res.error === "slot_taken"
                        ? "Esse horário já está ocupado. Pede outra hora ao cliente."
                        : "Não foi possível concluir a marcação por um problema técnico.",
                  };
                }
                const whatsappLink = bookingWhatsappLink({
                  service: input.service,
                  date: dateLabel,
                  time: input.time,
                  name: input.name,
                  phone: input.phone,
                  email: input.email || undefined,
                  car: input.car,
                  plate: input.plate.toUpperCase(),
                });
                return {
                  ok: true,
                  message: `Marcação criada na agenda para ${dateLabel} às ${input.time}. A reserva vai ser confirmada pela oficina. Envia este link de WhatsApp ao cliente: ${whatsappLink}`,
                  whatsappLink,
                };
              },
            }),
            reservarCarrinha: tool({
              description:
                "Verifica disponibilidade e cria uma reserva de carrinha (Premium ou Económica). Devolve link de WhatsApp para envio dos documentos.",
              inputSchema: z.object({
                tier: z.enum(["premium", "economica"]),
                name: z.string().min(2).max(80),
                phone: z.string().min(6).max(20),
                email: z.string().max(120).optional(),
                dateISO: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
                startTime: z.string().regex(/^\d{2}:\d{2}$/),
                hours: z.number().int().min(3).max(12),
                extraKm: z.enum(["none", "200", "300"]),
              }),
              execute: async (input) => {
                const dateLabel = new Date(`${input.dateISO}T00:00:00`).toLocaleDateString("pt-PT", {
                  weekday: "long",
                  day: "2-digit",
                  month: "long",
                  year: "numeric",
                });
                const res = await createVanBooking({
                  ...input,
                  email: input.email || undefined,
                  dateLabel,
                });
                if (!res.ok) {
                  return {
                    ok: false,
                    error: res.error,
                    message:
                      res.error === "slot_taken"
                        ? `Sem disponibilidade de ${input.tier === "premium" ? "Premium" : "Económica"} nesse período. Sugere outra hora ou o outro tipo.`
                        : "Não foi possível concluir a reserva.",
                  };
                }
                const tierLabel = input.tier === "premium" ? "Premium (Carrinha Nova)" : "Económica (Low cost)";
                const whatsappLink = vanRentalWhatsappLink({
                  tierLabel,
                  vanLabel: res.vanLabel,
                  date: dateLabel,
                  startTime: input.startTime,
                  hours: input.hours,
                  extraKm: input.extraKm,
                  price: res.price,
                  deposit: res.deposit,
                  name: input.name,
                  phone: input.phone,
                });
                return {
                  ok: true,
                  message: `Reserva ${tierLabel} (${res.vanLabel}) criada para ${dateLabel} às ${input.startTime} (${input.hours}h). Valor estimado: ${res.price}€, caução ${res.deposit}€. A reserva vai ser confirmada pela oficina. Envia este link de WhatsApp ao cliente para enviar os documentos: ${whatsappLink}`,
                  whatsappLink,
                };
              },
            }),
          },
        });

        return result.toUIMessageStreamResponse({
          originalMessages: messages as UIMessage[],
        });
      },
    },
  },
});
