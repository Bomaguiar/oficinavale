export const PHONE = "+351962527006";
export const PHONE_DISPLAY = "962 527 006";
export const WHATSAPP_NUMBER = "351962527006";
export const EMAIL = "reservas@oficinavale.com";

function isMobileUA() {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent,
  );
}

export function whatsappLink(message: string) {
  const text = encodeURIComponent(message);
  // On mobile, web.whatsapp.com shows a "use on computer" screen — use api.whatsapp.com
  // which deep-links straight into the WhatsApp app. On desktop, use web.whatsapp.com.
  if (isMobileUA()) {
    return `https://api.whatsapp.com/send?phone=${WHATSAPP_NUMBER}&text=${text}`;
  }
  return `https://web.whatsapp.com/send?phone=${WHATSAPP_NUMBER}&text=${text}&type=phone_number&app_absent=0`;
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
  const msg = `*Aluguer de Carrinha — Oficina Vale*
Tipo: ${data.tierLabel}
Carrinha: ${data.vanLabel}
Data: ${data.date} a partir das ${data.startTime}
Duração: ${data.hours}h
Quilómetros extra: ${kmLabel}
Valor estimado: ${data.price}€
Caução: ${data.deposit}€
Nome: ${data.name}
Telefone: ${data.phone}

Vou enviar os documentos: Cartão de Cidadão ou Passaporte, Carta de Condução e Comprovativo de Morada.

A reserva vai ser confirmada pela oficina.`;
  return whatsappLink(msg);
}
