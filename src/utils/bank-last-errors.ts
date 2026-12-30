export const writeLastErrors = (messages: string[]): string | null =>
  messages.length === 0 ? null : JSON.stringify(messages);

export const readLastErrors = (raw: string | null): string[] => {
  if (raw == null || raw === '') {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')) {
      return parsed;
    }
  } catch {
    return [raw];
  }
  return [raw];
};
