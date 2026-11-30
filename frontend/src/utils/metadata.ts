export const capitalizeFirstLetter = (value = "") =>
    value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();

export const normalizeNFC = (value: string | string[] | null = "") => (value ?? "").toString().normalize("NFC");

export const cleanText = (value: string | string[] | null = "") => normalizeNFC(value).trim();
