export const PHONE = "+351962527006";
export const PHONE_DISPLAY = "962 527 006";
export const WHATSAPP_NUMBER = "351962527006";
export const EMAIL = "reservas@oficinavale.com";

export function whatsappLink(message: string) {
  const text = encodeURIComponent(message);
  // wa.me is WhatsApp's official universal link: it opens the installed
  // WhatsApp app on mobile and WhatsApp Web on desktop, without forcing a
  // download screen. Avoid api.whatsapp.com / web.whatsapp.com which push
  // users through the "download WhatsApp" interstitial.
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${text}`;
}

export function bookingWhatsappLink(data: {
  service: string;
  date: string;
  time: string;
  name: string;
  phone: string;
  email?: string;
  car: string;
  plate: string;
}) {
  const msg = `*Marcação Oficina Vale*
Serviço: ${data.service}
Data: ${data.date} às ${data.time}
Nome: ${data.name}
Telefone: ${data.phone}${data.email ? `\nEmail: ${data.email}` : ""}
Viatura: ${data.car}
Matrícula: ${data.plate}

A reserva vai ser confirmada pela oficina.`;
  return whatsappLink(msg);
}

export function vanRentalWhatsappLink(data: {
  tierLabel: string;
  vanLabel: string;
  date: string;
  startTime: string;
  hours: number;
  billing?: "hour" | "day";
  days?: number;
  returnDate?: string;
  returnTime?: string;
  extraKm: "none" | "200" | "300";
  price: number;
  deposit: number;
  name: string;
  phone: string;
}) {
  const kmLabel =
    data.extraKm === "300"
      ? "Sim, acima de 300 km (+30€)"
      : data.extraKm === "200"
      ? "Sim, acima de 200 km (+10€)"
      : "Não";
  const days = data.days ?? 1;
  const duration = data.billing === "day"
    ? `${days} ${days === 1 ? "dia" : "dias"}`
    : `${data.hours}h`;
  const returnLine = data.billing === "day" && data.returnDate && data.returnTime
    ? `Devolução: ${data.returnDate} às ${data.returnTime}
`
    : "";
  const msg = `*Aluguer de Viatura — Oficina Vale*
Tipo: ${data.tierLabel}
Viatura: ${data.vanLabel}
Data: ${data.date} a partir das ${data.startTime}
${returnLine}Duração: ${duration}
Quilómetros extra: ${kmLabel}
Valor estimado: ${data.price}€
Caução: ${data.deposit}€
Nome: ${data.name}
Telefone: ${data.phone}

Vou enviar os documentos: Cartão de Cidadão ou Passaporte, Carta de Condução e Comprovativo de Morada.

A reserva vai ser confirmada pela oficina.`;
  return whatsappLink(msg);
}
