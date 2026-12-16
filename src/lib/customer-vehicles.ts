export function normalizeVehicle(name: string, plate: string) {
  const cleanName = name.trim();
  const cleanPlate = plate.trim().toUpperCase();
  if (!cleanName || cleanName.length > 120) throw new Error("Indique o carro (máximo 120 caracteres).");
  if (cleanPlate.length > 30 || (cleanPlate && !/[A-Z0-9]/.test(cleanPlate))) throw new Error("Indique uma matrícula válida.");
  return { name: cleanName, plate: cleanPlate };
}