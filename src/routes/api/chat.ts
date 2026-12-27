import { createLovableAiGatewayProvider } from "@/lib/ai-gateway.server";
import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, streamText, stepCountIs, tool, type UIMessage } from "ai";
import { z } from "zod";
import { createBooking, createVanBooking, getGarageAvailableSlots } from "@/lib/booking.server";
import { bookingWhatsappLink, vanRentalWhatsappLink } from "@/lib/whatsapp";
import { calendarDaysInclusive } from "@/lib/payment-amounts";

const buildSystemPrompt = () => `És o "Assistente da Oficina Vale", uma oficina de reparação automóvel multimarca em Corroios, Portugal.

REGRAS ESTRITAS:
- Fala SEMPRE em Português Europeu (pt-PT), nunca em Português do Brasil. Usa "tu" ou "você" de forma natural, tom simpático e direto, frases curtas.
- NUNCA uses formatação Markdown (sem **negrito**, sem *itálico*, sem # títulos, sem listas com - ou *). Escreve em texto simples. Se quiseres listar, usa frases ou separa por vírgulas/novas linhas.
- Horário: Segunda a Sexta, 09:00–18:00. Fechado ao fim de semana. Fora deste horário, informa que a oficina abre às 09:00 e oferece marcação ou recolha de contacto.
- Morada: R. Álvaro Ferreira Alves 17A, Corroios. Telefone/WhatsApp: +351 962 527 006. Email: reservas@oficinavale.com.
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

ALUGUER DE VIATURAS:
- Premium: carrinha nova, com ar condicionado, caixa 3,70×1,75×1,90 m, 15€/h, mesmo preço aos fins de semana e feriados, caução 300€. Existe 1 unidade.
- Económica: low cost, sem AC, caixa 3,10×1,75×1,90 m, 10€/h em dias úteis e 12,50€/h aos fins de semana/feriados, caução 200€. Existem 2 unidades.
- Compacta: caixa de carga 1,85×1,30×1,20 m, 10€/h todos os dias, caução 200€. Existe 1 unidade.
- Automóvel 7 lugares: 75€ por dia de calendário, mínimo 1 dia e máximo 7 dias, mesmo preço aos fins de semana e feriados, caução 300€. Existe 1 unidade.
- Mínimo de 3 horas e máximo de 12 horas para as carrinhas. Para o automóvel de 7 lugares, o preço conta as datas de calendário de levantamento e devolução, incluindo ambas.
- Km adicionais (taxa única): acima de 200 km +10€, acima de 300 km +30€.
- Documentos necessários (por WhatsApp ou email reservas@oficinavale.com): Cartão de Cidadão ou Passaporte, Carta de Condução e Comprovativo de Morada. Lembra sempre o cliente disto.
- Recolhe (uma pergunta de cada vez): tipo (Premium, Económica, Compacta ou 7 lugares), data, hora de levantamento, duração, km previstos (até 200 / >200 / >300), nome, telefone. Para o 7 lugares, pergunta a data e a hora de devolução e usa hours=24 na ferramenta; não convertas dias em horas. O email é OPCIONAL — pergunta uma vez e aceita "não" como resposta.
- Quando tiveres todos os dados, confirma o resumo (com valor estimado e caução) e chama a ferramenta "reservarCarrinha".
- Se devolver "slot_taken", informa que não há viaturas desse tipo livres nesse período e sugere outra hora, outro dia ou outro tipo.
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
          stopWhen: stepCountIs(50),
          tools: {
            consultarHorariosOficina: tool({
              description:
                "Consulta no Google Calendar os horários livres para serviços de oficina num dia. Considera capacidade de 4 carros por hora e ignora alugueres de carrinhas.",
              inputSchema: z.object({
                dateISO: z.string().describe("Data no formato AAAA-MM-DD"),
              }),
              execute: async (input) => {
                const res = await getGarageAvailableSlots(input.dateISO);
                if (!res.ok) {
                  return {
                    ok: false,
                    error: res.error,
                    message:
                      res.error === "invalid"
                        ? "A data não é um dia útil válido. Pede outro dia entre segunda e sexta."
                        : "Não foi possível consultar a agenda neste momento.",
                  };
                }
                return {
                  ok: true,
                  capacity: res.capacity,
                  availableSlots: res.availableSlots,
                  fullSlots: res.fullSlots,
                  message:
                    res.availableSlots.length > 0
                      ? `Horários disponíveis: ${res.availableSlots.join(", ")}. Horários cheios: ${res.fullSlots.join(", ") || "nenhum"}.`
                      : "Não há horários livres nesse dia para serviços de oficina.",
                };
              },
            }),
            criarMarcacao: tool({
              description:
                "Verifica a disponibilidade no Google Calendar e cria a marcação se o horário estiver livre. Devolve também um link de WhatsApp para o cliente confirmar com a oficina.",
              inputSchema: z.object({
                service: z.string(),
                name: z.string(),
                phone: z.string(),
                email: z.string().optional(),
                car: z.string(),
                plate: z.string(),
                dateISO: z.string().describe("Data no formato AAAA-MM-DD"),
                time: z.string().describe("Hora no formato HH:MM"),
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
                    availableSlots: res.availableSlots,
                    message:
                      res.error === "slot_taken"
                        ? `Esse horário está cheio. Sugere estes horários disponíveis: ${res.availableSlots?.slice(0, 6).join(", ") || "consulta outro dia útil"}.`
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
                "Verifica disponibilidade e cria uma reserva de carrinha ou do automóvel de 7 lugares. Devolve link de WhatsApp para envio dos documentos.",
              inputSchema: z.object({
                tier: z.enum(["premium", "economica", "compacta", "sete_lugares"]),
                name: z.string(),
                phone: z.string(),
                email: z.string().optional(),
                dateISO: z.string().describe("Data no formato AAAA-MM-DD"),
                startTime: z.string().describe("Hora no formato HH:MM"),
                hours: z.number().int().min(3).max(24).describe("Duração em horas: carrinhas 3–12; para 7 lugares usa 24 e indica a devolução"),
                returnDateISO: z.string().optional().describe("Data de devolução do 7 lugares, AAAA-MM-DD"),
                returnTime: z.string().optional().describe("Hora de devolução do 7 lugares, HH:MM"),
                extraKm: z.enum(["none", "200", "300"]),
              }),
              execute: async (input) => {
                const tierLabels: Record<typeof input.tier, string> = {
                  premium: "Premium (Carrinha Nova)",
                  economica: "Económica (Low cost)",
                  compacta: "Compacta (Caixa Pequena)",
                  sete_lugares: "Automóvel 7 Lugares",
                };
                const tierLabel = tierLabels[input.tier];
                const dailyDays = input.tier === "sete_lugares" && input.returnDateISO
                  ? calendarDaysInclusive(input.dateISO, input.returnDateISO)
                  : null;
                const durationLabel = input.tier === "sete_lugares"
                  ? `${dailyDays ?? 1} ${dailyDays === 1 ? "dia" : "dias"}`
                  : `${input.hours}h`;
                const returnDateLabel = input.returnDateISO
                  ? new Date(`${input.returnDateISO}T00:00:00`).toLocaleDateString("pt-PT", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })
                  : undefined;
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
                        ? `Sem disponibilidade de ${tierLabel} nesse período. Sugere outra hora, outro dia ou outro tipo.`
                        : res.error === "invalid"
                          ? "A duração ou os dados da reserva não são válidos. Para o 7 lugares, indica as datas e horas de levantamento e devolução."
                          : "Não foi possível concluir a reserva.",
                  };
                }
                const whatsappLink = vanRentalWhatsappLink({
                  tierLabel,
                  vanLabel: res.vanLabel,
                  date: dateLabel,
                  startTime: input.startTime,
                  hours: input.hours,
                  billing: input.tier === "sete_lugares" ? "day" : "hour",
                  days: dailyDays ?? 1,
                  returnDate: returnDateLabel,
                  returnTime: input.returnTime,
                  extraKm: input.extraKm,
                  price: res.price,
                  deposit: res.deposit,
                  name: input.name,
                  phone: input.phone,
                });
                return {
                  ok: true,
                  message: `Reserva ${tierLabel} (${res.vanLabel}) criada para ${dateLabel} às ${input.startTime} (${durationLabel}). Valor estimado: ${res.price}€, caução ${res.deposit}€. A reserva vai ser confirmada pela oficina. Envia este link de WhatsApp ao cliente para enviar os documentos: ${whatsappLink}`,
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
